// A 512 mm cube. An absent page means solid. One 32³ page is 1024
// uint32 words, stored as a single RGBA32UI row in the GPU atlas.
export class Stone {
  pages = new Uint16Array(4096);
  words = new Uint32Array(512 * 1024);
  used = 0;
  removed = 0;
  reset() {
    this.pages.fill(0);
    this.used = 0;
    this.removed = 0;
  }
  page(x, y, z) {
    return (x >> 5) + 16 * (y >> 5) + 256 * (z >> 5);
  }
  solid(x, y, z) {
    const p = this.pages[this.page(x, y, z)];
    return (
      !p ||
      !(this.words[(p - 1) * 1024 + (y & 31) + 32 * (z & 31)] & (1 << (x & 31)))
    );
  }
  cut(x, y, z, r) {
    if (
      ![x, y, z].every((n) => Number.isInteger(n) && n >= 0 && n < 512) ||
      !Number.isInteger(r) ||
      r < 0 ||
      r > 96
    )
      throw new RangeError("Expected local millimetres and a 0–96 mm radius");
    const dirty = new Set();
    // Check capacity first so an exhausted atlas never leaves a partial cut.
    let missing = 0;
    for (let k = Math.max(0, z - r) >> 5; k <= Math.min(511, z + r) >> 5; k++)
      for (let j = Math.max(0, y - r) >> 5; j <= Math.min(511, y + r) >> 5; j++)
        for (
          let i = Math.max(0, x - r) >> 5;
          i <= Math.min(511, x + r) >> 5;
          i++
        )
          if (!this.pages[i + 16 * j + 256 * k]) missing++;
    if (this.used + missing > 512)
      throw new RangeError("Page budget reached. Reset the stone.");
    for (let k = Math.max(0, z - r); k <= Math.min(511, z + r); k++)
      for (let j = Math.max(0, y - r); j <= Math.min(511, y + r); j++) {
        const dx = r * r - (k - z) ** 2 - (j - y) ** 2;
        if (dx < 0) continue;
        const width = Math.floor(Math.sqrt(dx)),
          end = Math.min(511, x + width);
        for (let i = Math.max(0, x - width); i <= end; i = (i | 31) + 1) {
          const key = this.page(i, j, k);
          if (!this.pages[key]) {
            const p = this.used++;
            this.words.fill(0, p * 1024, (p + 1) * 1024);
            this.pages[key] = p + 1;
          }
          const row = this.pages[key] - 1,
            index = row * 1024 + (j & 31) + 32 * (k & 31),
            // Cut the entire x span within this 32-cell word in one operation.
            mask =
              (-1 << (i & 31)) &
              (0xffffffff >>> (31 - (Math.min(end, i | 31) & 31)));
          let fresh = mask & ~this.words[index];
          if (!fresh) continue;
          this.words[index] |= mask;
          // Parallel population count of newly removed cells.
          fresh -= (fresh >>> 1) & 0x55555555;
          fresh = (fresh & 0x33333333) + ((fresh >>> 2) & 0x33333333);
          this.removed +=
            Math.imul((fresh + (fresh >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
          dirty.add(row);
        }
      }
    return dirty;
  }
}
