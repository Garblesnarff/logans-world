"""The musical sounds, made from sine waves: python music.py OUT. The same numbers give the same files.

All notes are of C major, so that they fit together when two events come at once.
"""
import sys
import wave
from pathlib import Path

import numpy as np

HZ = 44100
NOTE = {n: 440 * 2 ** ((k - 9) / 12) for k, n in enumerate("C . D . E F . G . A . B".split()) if n != "."}
f = lambda name: NOTE[name[0]] * 2.0 ** (int(name[1]) - 4)
rng = np.random.default_rng(7)


def end(t):
    """The last fifth goes to zero, so that no note stops with a click."""
    return np.clip((t[-1] - t) / (.2 * t[-1]), 0, 1)


def bell(freq, length, bright=1.0, soft=.003):
    """A small bell: partials that are a little out of tune, the high ones die first."""
    t = np.arange(int(length * HZ)) / HZ
    out = sum(a * np.exp(-t * d / length) * np.sin(2 * np.pi * freq * m * t + p) for m, a, d, p in ((1, 1, 4.2, 0), (1.004, .5, 4.2, 1), (2.0, .55 * bright, 6, 0), (2.76, .3 * bright, 9, .5), (5.4, .16 * bright, 16, 0), (8.9, .06 * bright, 30, 0)) if freq * m < 16000)
    return out * np.minimum(1, t / soft) * end(t)


def pluck(freq, length):
    """A round marimba note: warm, for the start of a figure."""
    t = np.arange(int(length * HZ)) / HZ
    return (np.sin(2 * np.pi * freq * t) * np.exp(-t * 7) + .35 * np.sin(2 * np.pi * freq * 4 * t) * np.exp(-t * 28) + .12 * np.sin(2 * np.pi * freq * 9.8 * t) * np.exp(-t * 60)) * np.minimum(1, t / .002) * end(t)


def horn(freq, length):
    """A soft toy horn: some harmonics that open and close, with a little vibrato."""
    t = np.arange(int(length * HZ)) / HZ
    env = np.minimum(1, t / .025) * np.clip((length - t) / (length * .55), 0, 1) ** 1.4
    ph = 2 * np.pi * freq * t + .12 * np.sin(2 * np.pi * 5.5 * t) * np.minimum(1, t / .25)
    return sum(np.sin(k * ph) / k ** (1.3 + .9 * (1 - env)) for k in range(1, 9)) * env


def dust(length, at, count, low=4000, high=9000):
    """Tiny sparks: many very short high bells."""
    out = np.zeros(int((length + .3) * HZ))
    for _ in range(count):
        s, b = int(rng.uniform(at, length) * HZ), bell(rng.choice([f(n) for n in ("C7", "E7", "G7", "C8", "D8", "E8")]), rng.uniform(.12, .3), .3)
        out[s:s + len(b)] += b[: len(out) - s] * rng.uniform(.2, 1)
    return out


def mix(length, *parts):
    out = np.zeros(int(length * HZ))
    for at, gain, x in parts:
        s = int(at * HZ)
        x = x[: len(out) - s]
        out[s:s + len(x)] += gain * x
    out[-int(.03 * HZ):] *= np.linspace(1, 0, int(.03 * HZ))
    return out


def room(x, wet=.18):
    """A small bright room, so that the notes do not sound like a telephone."""
    out = np.concatenate([x, np.zeros(int(.25 * HZ))])
    dry = out.copy()
    for ms, g in ((23, .5), (37, .42), (53, .34), (71, .27), (97, .2), (131, .14), (173, .09)):
        d = int(ms * HZ / 1000)
        out[d:] += wet * g * 2 * dry[:-d]
    return out


T = 1 / 60
SOUNDS = {
    # The pickaxe is on the grass: one deep warm note and a small rising figure that asks "do you want me?"
    "reward-land": lambda: room(mix(1.9, (0, .8, pluck(f("C4"), .7)), (0, .7, bell(f("C5"), 1.5, .7)), (.09, .6, bell(f("G5"), 1.4)), (.18, .6, bell(f("E6"), 1.6)), (.20, .16, dust(1.2, .05, 26)))),
    # Taking it: a run that climbs for 26 ticks, then the burst on tick 26 with the full chord.
    "reward-take": lambda: room(mix(2.4, *[(i * 26 * T / 6, .42 + .05 * i, pluck(f(n), .5) + .3 * bell(f(n) * 2, .5)) for i, n in enumerate(("G4", "C5", "D5", "E5", "G5", "A5"))],
                                    *[(26 * T, g, horn(f(n), 1.25)) for n, g in (("C4", .3), ("G4", .26), ("C5", .28), ("E5", .24))], *[(26 * T + k * .035, .5, bell(f(n), 1.7)) for k, n in enumerate(("C6", "E6", "G6", "C7"))], (26 * T, .22, dust(1.5, 0, 60)))),
    # The slime is beaten: three quick notes, smaller than the reward.
    "win-small": lambda: room(mix(1.2, (0, .6, pluck(f("G4"), .5) + .15 * bell(f("G5"), .5)), (.09, .6, pluck(f("C5"), .5) + .15 * bell(f("C6"), .5)), (.18, .75, pluck(f("E5"), .9) + .25 * bell(f("E6"), .9)), (.18, .22, horn(f("C5"), .6)), (.2, .14, dust(.7, 0, 22)))),
    # The tree is back: ta-daa.
    "tada": lambda: room(mix(1.5, (0, .34, horn(f("G4"), .16)), (0, .2, horn(f("D5"), .16)), (.17, .32, horn(f("C4"), .95)), (.17, .32, horn(f("G4"), .95)), (.17, .3, horn(f("E5"), .95)), (.17, .4, bell(f("C6"), 1.1)), (.2, .1, dust(.7, 0, 16)))),
    # A cube of ore broke: more gold. The coins go up to C7, and this figure goes on from there.
    "gold-bonus": lambda: room(mix(1.1, *[(k * .07, .5, bell(f(n), .8, .6) + .35 * pluck(f(n) / 2, .8)) for k, n in enumerate(("C6", "E6", "G6", "C7"))], (.21, .25, horn(f("C5"), .55)), (.21, .2, horn(f("E5"), .55)))),
    # The foot of the stairs: a quiet, wide question. It does not end on C, because the room is still to come.
    "arrive": lambda: room(mix(2.2, (0, .8, pluck(f("C4"), .9)), (0, .3, bell(f("C5"), 1.6, .4, .01)), (.2, .5, bell(f("G5"), 1.7, .4, .01)), (.4, .5, bell(f("D6"), 1.7, .4, .01)), (.4, .16, horn(f("G4"), 1.5))), .3),
}


if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    for name, make in SOUNDS.items():
        x = make()
        x = x / np.abs(x).max() * .8
        with wave.open(str(out / (name + ".wav")), "wb") as w:
            w.setnchannels(1), w.setsampwidth(2), w.setframerate(HZ)
            w.writeframes((x * 32767).astype("<i2").tobytes())
        print(name, round(len(x) / HZ, 2), "s")
