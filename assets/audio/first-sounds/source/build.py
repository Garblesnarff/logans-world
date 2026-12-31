"""Makes all game sounds: python build.py. It needs numpy and ffmpeg. The same takes give the same samples.

takes/ holds the recordings that takes.json names. Each recipe cuts them, puts layers together and sets the loudness.
A sound starts on its event: the first loud sample is some milliseconds after the start of the file, never more.
"""
import json
import re
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

import music

HERE = Path(__file__).parent
HZ = 44100


def read(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-ar", str(HZ), "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, "<f4").astype(float)


def highpass(x, hz=70):
    """Takes away the rumble below the voice. Small speakers cannot play it, and it eats headroom."""
    f = np.fft.rfftfreq(len(x), 1 / HZ)
    return np.fft.irfft(np.fft.rfft(x) * (f / hz) ** 4 / (1 + (f / hz) ** 4), len(x))


def loud(x, window=.05):
    """The loudest 50 ms, as RMS."""
    n = int(window * HZ)
    p = np.concatenate([[0], np.cumsum(np.concatenate([x, np.zeros(n)]) ** 2)])
    return np.sqrt((p[n:] - p[:-n]).max() / n)


def cut(name, a, b, snap=True, speed=1.0, out=.06, fade=.003, level=None):
    """A part of a take. snap: begin where the sound begins, not where the silence begins."""
    x = highpass(read(HERE / "takes" / (name + ".mp3")))[int(a * HZ):int(b * HZ)]
    if snap:
        x = x[max(0, int(np.argmax(np.abs(x) > .08 * np.abs(x).max())) - int(.003 * HZ)):]
    if speed != 1:
        t = np.arange(0, len(x) - 1, speed)
        x = np.interp(t, np.arange(len(x)), x)
    n, m = int(fade * HZ), int(min(out, len(x) / HZ / 2) * HZ)
    x = x.copy()
    x[:n] *= np.linspace(0, 1, n)
    x[-m:] *= np.cos(np.linspace(0, np.pi / 2, m)) ** 2
    return x / loud(x) * (level or 1)


def layer(*parts):
    """Puts (seconds, gain, samples) on top of each other."""
    out = np.zeros(max(int(at * HZ) + len(x) for at, _, x in parts))
    for at, g, x in parts:
        s = int(at * HZ)
        out[s:s + len(x)] += g * x
    return out


def tune(name):
    x = music.SOUNDS[name]()
    return x / loud(x)


def rise(x):
    """Starts small and gets big: everybody hears that something comes."""
    return x * np.linspace(.35, 1, len(x))


def dizzy():
    """Stars go round the head: a small whistle that wobbles and falls."""
    t = np.arange(int(.62 * HZ)) / HZ
    x = np.sin(2 * np.pi * np.cumsum(1150 * .5 ** (t / .62) * (1 + .09 * np.sin(2 * np.pi * 7 * t))) / HZ) * np.minimum(1, t / .03) * (1 - t / .62) ** .7
    return x / loud(x)


def bubble(hz, length, up=1.0):
    """One bubble of air in thick water: a round note that rises while it dies. This is what makes a sound wet."""
    t = np.arange(int(length * 4 * HZ)) / HZ
    x = np.sin(2 * np.pi * np.cumsum(hz * (1 + up * (1 - np.exp(-t / length)))) / HZ) * np.exp(-t / length)
    return x * np.minimum(1, t / .0015)


def gloop(seed, count, spread, low, high):
    """Many bubbles at almost one time, the big ones first: slime."""
    rng = np.random.default_rng(seed)
    at = np.sort(rng.exponential(spread, count))
    at -= at[0]
    hz = low * (high / low) ** np.clip(at / (spread * 3) + rng.uniform(-.2, .3, count), 0, 1)
    x = layer(*[(t, rng.uniform(.4, 1) * (low / f) ** .35, bubble(f, 14 / f + .008, rng.uniform(.5, 1.6))) for t, f in zip(at, hz)])
    return x / loud(x)


def drops():
    """Nine drops of the slime fall on the floor, each with its own size."""
    rng = np.random.default_rng(5)
    at = np.concatenate([[0], np.sort(rng.uniform(.05, .75, 8))])
    return layer(*[(t, rng.uniform(.4, 1), bubble(f, 12 / f + .01, 1.3)) for t, f in zip(at, rng.uniform(320, 1100, 9))])


def swell():
    """The balloon: rubber noise that gets louder, and a squeak that climbs for 30 ticks."""
    x = cut("slime-swell", 0, .47, snap=False, out=.01)
    t = np.arange(int(.5 * HZ)) / HZ
    f = 260 * (3.4 ** (t / .5)) * (1 + .03 * np.sin(2 * np.pi * 23 * t))
    ph = 2 * np.pi * np.cumsum(f) / HZ
    s = (np.sin(ph) + .4 * np.sin(2 * ph) + .2 * np.sin(3 * ph)) * (t / .5) ** 1.2 * np.minimum(1, (.5 - t) / .012)
    return layer((0, .55, x), (0, 1.0, s))


def ring(hz, length=.9):
    """The gold and the steel ring after a hit: the uneven notes of a short metal bar."""
    t = np.arange(int(length * HZ)) / HZ
    x = sum(a * np.exp(-t * d) * np.sin(2 * np.pi * hz * m * t) for m, a, d in ((.5, .5, 9), (1, 1, 7), (1.006, .6, 7), (2.76, .5, 14), (5.4, .25, 26)))
    return x / loud(x) * np.minimum(1, t / .001) * np.clip((length - t) / .2, 0, 1)


def thump(hz, length):
    """The weight of stone: a low note that falls."""
    t = np.arange(int(length * 4 * HZ)) / HZ
    return np.sin(2 * np.pi * np.cumsum(hz * (1 + .8 * np.exp(-t / .02))) / HZ) * np.exp(-t / length) * np.minimum(1, t / .002)


def coin(note):
    """One small coin: short, soft and round, so that ten in a row do not tire the ear."""
    x = layer((0, 1, music.bell(music.f(note), .42, .35, .002)), (.045, .45, music.bell(music.f(note) * 1.5, .3, .2, .002)))
    return x / loud(x)


def dull(x, hz):
    """Takes the bright part away."""
    f = np.fft.rfftfreq(len(x), 1 / HZ)
    return np.fft.irfft(np.fft.rfft(x) / (1 + (f / hz) ** 4) ** .5, len(x))


LOOP, SPARE = 12.0, .25


def tone():
    """The quiet room: soft air and six drips. The signal has a period of exactly LOOP seconds, so the loop has no seam.
    The file is a little longer than one period: the kit loops from any place in it."""
    n = int(LOOP * HZ)
    rng = np.random.default_rng(122)
    f = np.fft.rfftfreq(n, 1 / HZ)
    shape = 1 / (1 + (f / 150) ** 2) * (f / 90) ** 2 / (1 + (f / 90) ** 2)
    air = np.fft.irfft(shape * np.exp(2j * np.pi * rng.random(len(f))), n)
    out = air / np.sqrt((air ** 2).mean()) * .12
    a, b = cut("room-drip-a", 6.2, 7.4, out=.5), cut("room-drip-b", 1.4, 2.5, out=.5)
    for at, g, x, speed in ((.9, .8, a, 1.0), (3.3, .5, b, 1.12), (4.1, .35, a, 1.3), (6.8, .75, b, .92), (8.9, .5, a, .84), (10.7, .4, b, 1.25)):
        x = np.interp(np.arange(0, len(x) - 1, speed), np.arange(len(x)), x)
        for wait, k in ((0, 1), (.13, .3), (.29, .16), (.47, .08)):  # the walls answer
            i = (int((at + wait) * HZ) + np.arange(len(x))) % n
            out[i] += g * k * x
    return np.concatenate([out, out[:int(SPARE * HZ)]])


# name: (dB of the loudest 50 ms, recipe). Big moments are loud, small ones stay behind the game.
RECIPES = {
    "tree-bonk": (-13, lambda: layer((0, 1, cut("tree-bonk", 0, .8, out=.25)), (.1, .15, dizzy()))),
    "tree-ahh": (-19, lambda: rise(cut("tree-inhale", .5, 1.35, snap=False, fade=.05, out=.02))),
    "tree-choo": (-10, lambda: layer((0, 1, cut("tree-sneeze", .955, 2.05, out=.2)), (.12, .22, cut("tree-leaves", 1.35, 3.3, snap=False, fade=.25, out=1.2)))),
    "tree-gasp": (-14, lambda: cut("tree-gasp", .15, 1.1, speed=1.3)),
    "tree-flag": (-18, lambda: layer((0, .9, cut("tree-flower", .1, .6, speed=.62, out=.1)), (.1, .5, cut("tree-leaves", 2.1, 2.6, snap=False, fade=.03, out=.3)))),
    "tree-chuckle": (-17, lambda: cut("tree-chuckle", .2, 1.62, out=.12)),
    "tree-bye": (-15, lambda: cut("tree-bye", .1, 1.35, out=.15)),
    "tree-drill": (-16, lambda: layer((0, 1, cut("tree-drill", 1.7, 3.2, snap=False, fade=.05, speed=2.1, out=.1)), (.53, .9, cut("tree-flower", .1, .5, speed=.5)))),
    "tree-flower": (-16, lambda: cut("tree-flower", .1, .7, out=.15)),
    "tree-burst": (-11, lambda: cut("tree-burst", 1.95, 3.1, out=.5)),
    "tree-land": (-11, lambda: cut("tree-land", .36, 1.7, out=.5)),
    "tree-tada": (-15, lambda: tune("tada")),
    "reward-land": (-13, lambda: layer((0, 1, tune("reward-land")), (0, .45, cut("reward-clang", 0, 1.6, out=.8)))),
    "reward-take": (-11, lambda: tune("reward-take")),
    "slime-peek": (-22, lambda: cut("slime-stone", 1.05, 1.62, snap=False, fade=.06, speed=.6, out=.15)),
    "slime-shut": (-19, lambda: cut("slime-stone", 2.0, 2.3, speed=.6, out=.1)),
    "slime-rattle": (-15, lambda: layer(*[(at, g, cut("slime-crumble", .35, .5, speed=.5, out=.08)) for at, g in ((0, 1), (.09, .7))])),
    "slime-out": (-13, lambda: layer((0, .9, cut("slime-out", 3.05, 3.5, out=.1)), (.03, .7, cut("slime-hop", .2, .75, speed=1.15)))),
    "slime-hop": (-16, lambda: cut("slime-hop", .2, .75, out=.1)),
    "slime-land": (-17, lambda: layer((0, 1, gloop(1, 9, .03, 170, 900)), (0, .3, cut("slime-splat", .1, .5, speed=.7)))),
    "slime-crumble": (-15, lambda: cut("slime-crumble", .35, 1.2, out=.4)),
    "slime-turn": (-21, lambda: cut("slime-turn", .1, .5)),
    "slime-bounce": (-14, lambda: cut("slime-bounce", .3, 1.0, speed=1.15, out=.25)),
    "slime-laugh": (-16, lambda: cut("slime-laugh", .2, 1.55, speed=1.12, out=.1)),
    "slime-eep": (-14, lambda: layer((0, 1, cut("slime-eep", .1, .5)), (0, .5, cut("slime-bounce", .3, .6, speed=1.6, out=.1)))),
    "slime-swell": (-15, swell),
    "slime-pop": (-10, lambda: layer((0, .8, cut("tree-flower", .1, .6, speed=.55, out=.1)), (.0, 1, gloop(4, 26, .07, 130, 1300)), (0, .4, cut("slime-pop", .1, .8, out=.4)))),
    "slime-drops": (-20, lambda: drops()),
    "slime-win": (-15, lambda: tune("win-small")),
    # The golden pickaxe. The loudest moment of the swing is 0.1 s after its start.
    "pick-swing": (-21, lambda: cut("pick-swing", .38, .85, snap=False, fade=.004, out=.25)),
    "pick-miss": (-24, lambda: dull(cut("pick-swing", .44, .95, snap=False, fade=.09, speed=.8, out=.35), 1100)),
    "pick-ore-1": (-17, lambda: layer((0, 1, cut("pick-ore-a", .2, .75, out=.3)), (0, .55, ring(music.f("E5") * 1.5)))),
    "pick-ore-2": (-17, lambda: layer((0, 1, cut("pick-ore-b", .08, .6, out=.3)), (0, .55, ring(music.f("G5") * 1.5)))),
    "pick-ore-3": (-17, lambda: layer((0, 1, cut("pick-ore-c", .55, 1.1, out=.3)), (0, .55, ring(music.f("D5") * 1.5)))),
    "pick-stone-1": (-14, lambda: dull(layer((0, 1, cut("pick-stone-a", .1, .5, out=.2)), (0, 1.1, thump(95, .05))), 1500)),
    "pick-stone-2": (-14, lambda: dull(layer((0, 1, cut("pick-stone-b", .35, .8, out=.2)), (0, 1.1, thump(82, .05))), 1500)),
    "pick-break": (-13, lambda: layer((0, 1, cut("pick-break", .38, 1.9, out=.9)), (0, .7, thump(120, .06)))),
    "gold-1": (-25, lambda: coin("E6")),
    "gold-2": (-25, lambda: coin("G6")),
    "gold-3": (-25, lambda: coin("A6")),
    "gold-4": (-25, lambda: coin("C7")),
    "gold-bonus": (-15, lambda: tune("gold-bonus")),
    # The first room.
    "room-crack": (-14, lambda: layer((0, 1, cut("room-fall", .3, 1.0, out=.35)), (0, .5, cut("slime-crumble", .35, .8, speed=.7, out=.2)))),
    "room-fall": (-11, lambda: layer((0, 1, cut("room-thud", .22, 1.3, out=.6)), (0, 1.2, thump(62, .09)), (.09, .5, cut("room-fall", .45, 1.2, out=.4)))),
    "room-boot-1": (-27, lambda: dull(cut("room-boots", 1.88, 2.25, out=.15), 3000)),
    "room-boot-2": (-27, lambda: dull(cut("room-boots", 4.33, 4.7, out=.15), 3000)),
    "room-boot-3": (-27, lambda: dull(cut("room-boots", 6.76, 7.13, out=.15), 3000)),
    "room-shoe-1": (-30, lambda: cut("room-shoes", .88, 1.2, out=.12)),
    "room-shoe-2": (-30, lambda: cut("room-shoes", 2.03, 2.35, out=.12)),
    "room-shoe-3": (-30, lambda: cut("room-shoes", 4.91, 5.23, out=.12)),
    "room-arrive": (-18, lambda: tune("arrive")),
    "room-tone": (-36, tone),
}


NEW = ("pick-", "gold-", "room-")  # noise and short bells: 64 kbit/s is enough
MUSIC = ("tree-tada", "reward-land", "reward-take", "slime-win", "gold-bonus", "room-arrive")


def finish(x, db):
    """Sets the loudness. A soft limit keeps every peak below -1 dB."""
    x = x / loud(x) * 10 ** (db / 20)
    top, knee = .84, .55
    a = np.abs(x)
    return np.where(a > knee, np.sign(x) * (knee + (top - knee) * np.tanh((a - knee) / (top - knee))), x)


def first(x):
    """Seconds to the first sample that is not silence (2 per cent of the peak)."""
    return float(np.argmax(np.abs(x) > .02 * np.abs(x).max())) / HZ


def main():
    out, facts = HERE.parent / "sounds", {}
    for name, (db, recipe) in RECIPES.items():
        x = finish(recipe(), db)
        with tempfile.TemporaryDirectory() as tmp:
            with wave.open(tmp + "/x.wav", "wb") as w:
                w.setnchannels(1), w.setsampwidth(2), w.setframerate(HZ)
                w.writeframes((x * 32767).round().astype("<i2").tobytes())
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp + "/x.wav", "-c:a", "libmp3lame", "-b:a", "48k" if name == "room-tone" else "64k" if name.startswith(NEW) else "96k", "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", str(out / (name + ".mp3"))], check=True)
        y = read(out / (name + ".mp3"))
        facts[name] = {"seconds": round(len(x) / HZ, 3), "attack": round(first(x), 4), "level": db, **({"loop": LOOP} if name == "room-tone" else {})}
        print(f"{name:14} {len(x) / HZ:5.2f} s  attack {first(x) * 1000:5.1f} ms  peak {np.abs(y).max():.2f}  {(out / (name + '.mp3')).stat().st_size / 1024:5.1f} KB")
    p = HERE.parent / "sounds.json"
    data = json.loads(p.read_text())
    data["sounds"] = {n: {**data["sounds"].get(n, {}), **f} for n, f in facts.items()}
    for n, s in data["sounds"].items():
        s["group"] = "music" if n in MUSIC else "voice" if n in ("tree-ahh", "tree-choo", "tree-gasp", "tree-chuckle", "tree-bye", "slime-laugh", "slime-eep") else "effect"
    text = json.dumps(data, indent=1)
    p.write_text(re.sub(r"\[\s+(\d+),\s+(\"[^\"]+\"|\[[^\]]+\])\s+\]", lambda m: f"[{m[1]}, {re.sub(chr(10) + ' *', ' ', m[2]).replace('[ ', '[').replace(' ]', ']')}]", text) + "\n")


if __name__ == "__main__":
    main()
