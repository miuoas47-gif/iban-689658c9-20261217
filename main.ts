// Bulk IBAN checksum validator.
//
// One pass over the input bytes, line by line: the native Buffer.indexOf
// finds each LF, then the line is walked in phases (two letters, two check
// digits, then the rest), so the hot suffix loop carries no position tests
// for the header. Spaces are skipped and a-z is folded to A-Z as bytes
// arrive; no per-line strings are built. A line that breaks the pattern, or
// grows past 34 characters, is abandoned at once and the scan jumps to its
// LF. The mod-97 remainder is accumulated over the part after the first
// four characters (the rearranged IBAN starts there); the first four are
// folded in at the end as a fixed six-digit block (two letters worth two
// digits each, then the two check digits). The remainder is reduced only
// when it passes 8e11, so the next step (at most x10000 + 9999) stays
// inside the exact-integer range of a JavaScript number: no BigInt needed.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

let name = '';
for (const entry of readdirSync(inDir)) {
  if (entry.endsWith('.in')) {
    name = entry;
    break;
  }
}
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;

// Output is at most 11 bytes per line; start with room for roughly one
// output byte per input byte and grow only if empty lines demand it.
let out = Buffer.alloc(Math.max(65536, n));
let op = 0;

let i = 0;
while (i < n) {
  let end = buf.indexOf(10, i); // LF ending this line
  if (end < 0) end = n;

  let cc0 = 88; // 'X', until two leading letters confirm otherwise
  let cc1 = 88;
  let valid = false;

  // First non-space character: must be an ASCII letter. Folding with |32
  // maps A-Z onto a-z and leaves every other byte outside a-z, so one
  // range test covers both cases (and never admits '[', '{' or a
  // non-ASCII byte).
  while (i < end && buf[i] === 32) i++;
  let f = i < end ? buf[i] | 32 : 0;
  if (f >= 97 && f <= 122) {
    const first = f - 32;
    const v0 = f - 87; // 10-35
    i++;
    while (i < end && buf[i] === 32) i++;
    f = i < end ? buf[i] | 32 : 0;
    if (f >= 97 && f <= 122) {
      cc0 = first;
      cc1 = f - 32;
      const v1 = f - 87;
      i++;
      while (i < end && buf[i] === 32) i++;
      const d2 = i < end ? buf[i] - 48 : -1;
      if (d2 >= 0 && d2 <= 9) {
        i++;
        while (i < end && buf[i] === 32) i++;
        const d3 = i < end ? buf[i] - 48 : -1;
        if (d3 >= 0 && d3 <= 9) {
          i++;
          const head = v0 * 10000 + v1 * 100 + d2 * 10 + d3;
          let pos = 4;
          let rem = 0;
          let bad = false;
          while (i < end) {
            const b = buf[i];
            if (b >= 48 && b <= 57) {
              // Digit runs dominate: take four at once when they are
              // there (a group of four, or part of a compact run), else
              // two, else one.
              if (
                i + 3 < end &&
                buf[i + 1] >= 48 && buf[i + 1] <= 57 &&
                buf[i + 2] >= 48 && buf[i + 2] <= 57 &&
                buf[i + 3] >= 48 && buf[i + 3] <= 57
              ) {
                rem =
                  rem * 10000 +
                  (b - 48) * 1000 +
                  (buf[i + 1] - 48) * 100 +
                  (buf[i + 2] - 48) * 10 +
                  (buf[i + 3] - 48);
                i += 4;
                pos += 4;
              } else if (
                i + 1 < end &&
                buf[i + 1] >= 48 && buf[i + 1] <= 57
              ) {
                rem = rem * 100 + (b - 48) * 10 + (buf[i + 1] - 48);
                i += 2;
                pos += 2;
              } else {
                rem = rem * 10 + (b - 48);
                i++;
                pos++;
              }
            } else {
              i++;
              const g = b | 32;
              if (g >= 97 && g <= 122) {
                rem = rem * 100 + (g - 87);
                pos++;
              } else if (b === 32) {
                continue;
              } else {
                bad = true;
                break;
              }
            }
            if (pos > 34) {
              bad = true;
              break;
            }
            if (rem > 800000000000) rem %= 97;
          }
          valid =
            !bad && pos >= 15 && ((rem % 97) * 1000000 + head) % 97 === 1;
        }
      }
    }
  }

  if (op + 11 > out.length) {
    const bigger = Buffer.alloc(out.length * 2);
    out.copy(bigger);
    out = bigger;
  }
  out[op] = cc0;
  out[op + 1] = cc1;
  out[op + 2] = 32; // space
  if (valid) {
    out[op + 3] = 86; // V
    out[op + 4] = 65; // A
    out[op + 5] = 76; // L
    out[op + 6] = 73; // I
    out[op + 7] = 68; // D
    out[op + 8] = 10; // LF
    op += 9;
  } else {
    out[op + 3] = 73; // I
    out[op + 4] = 78; // N
    out[op + 5] = 86; // V
    out[op + 6] = 65; // A
    out[op + 7] = 76; // L
    out[op + 8] = 73; // I
    out[op + 9] = 68; // D
    out[op + 10] = 10; // LF
    op += 11;
  }
  i = end + 1;
}

const outPath = outDir + '/' + name.slice(0, -3) + '.out';
try {
  writeFileSync(outPath, out.subarray(0, op));
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outPath, out.subarray(0, op));
}
