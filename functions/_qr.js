/* BAYNZO storefront QR codes.
 *
 * A self-contained QR Code encoder (byte mode, error-correction level M,
 * versions 1-10). Merchants print the code and stick it on the shop counter,
 * so the output must be a real, scannable symbol: the symbol is generated here
 * instead of through a paid image service or a third-party API.
 *
 * Reference: ISO/IEC 18004 (QR Code Model 2). No dependencies, so it runs in a
 * Pages Function and in Node during tests.
 */

/* Version table for error-correction level M: [ec codewords per block, [[block count, data codewords], ...]] */
const VERSIONS = {
  1: [10, [[1, 16]]],
  2: [16, [[1, 28]]],
  3: [26, [[1, 44]]],
  4: [18, [[2, 32]]],
  5: [24, [[2, 43]]],
  6: [16, [[4, 27]]],
  7: [18, [[4, 31]]],
  8: [22, [[2, 38], [2, 39]]],
  9: [22, [[3, 36], [2, 37]]],
  10: [26, [[4, 43], [1, 44]]],
};

const ALIGNMENT = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};

const ECC_FORMAT_BITS = 0; // level M
const PAD_BYTES = [0xec, 0x11];

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(function buildGaloisTables() {
  let value = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = value;
    LOG[value] = i;
    value <<= 1;
    if (value & 0x100) value ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function rsDivisor(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 2);
  }
  return result;
}

function rsRemainder(data, divisor) {
  const result = new Array(divisor.length).fill(0);
  for (const byte of data) {
    const factor = byte ^ result.shift();
    result.push(0);
    for (let i = 0; i < divisor.length; i++) result[i] ^= gfMul(divisor[i], factor);
  }
  return result;
}

function dataCapacity(version) {
  return VERSIONS[version][1].reduce((total, [count, length]) => total + count * length, 0);
}

function countBits(version) {
  return version <= 9 ? 8 : 16;
}

/* Smallest version (1-10) whose data codewords hold this byte-mode payload. */
export function qrVersionFor(byteLength) {
  for (let version = 1; version <= 10; version++) {
    const needed = 4 + countBits(version) + byteLength * 8;
    if (needed <= dataCapacity(version) * 8) return version;
  }
  throw new RangeError("QR payload is too long for this encoder (max 213 bytes at level M)");
}

function encodeDataCodewords(bytes, version) {
  const capacityBits = dataCapacity(version) * 8;
  const bits = [];
  const push = (value, length) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, countBits(version));
  for (const byte of bytes) push(byte, 8);
  push(0, Math.min(4, capacityBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let value = 0;
    for (let j = 0; j < 8; j++) value = (value << 1) | bits[i + j];
    codewords.push(value);
  }
  for (let i = 0; codewords.length < dataCapacity(version); i++) codewords.push(PAD_BYTES[i % 2]);
  return codewords;
}

function interleaveWithEcc(dataCodewords, version) {
  const [ecLength, groups] = VERSIONS[version];
  const blocks = [];
  let offset = 0;
  for (const [count, length] of groups) {
    for (let i = 0; i < count; i++) {
      blocks.push(dataCodewords.slice(offset, offset + length));
      offset += length;
    }
  }
  const divisor = rsDivisor(ecLength);
  const eccBlocks = blocks.map((block) => rsRemainder(block, divisor));
  const result = [];
  const longest = Math.max(...blocks.map((block) => block.length));
  for (let i = 0; i < longest; i++) {
    for (const block of blocks) if (i < block.length) result.push(block[i]);
  }
  for (let i = 0; i < ecLength; i++) {
    for (const block of eccBlocks) result.push(block[i]);
  }
  return result;
}

function emptyGrid(size, fill) {
  return Array.from({ length: size }, () => new Array(size).fill(fill));
}

function setFunctionModule(modules, reserved, x, y, dark) {
  modules[y][x] = dark ? 1 : 0;
  reserved[y][x] = 1;
}

function drawFinder(modules, reserved, x, y) {
  for (let dy = -1; dy <= 7; dy++) {
    for (let dx = -1; dx <= 7; dx++) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= modules.length || yy >= modules.length) continue;
      const dist = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
      setFunctionModule(modules, reserved, xx, yy, dist !== 2 && dist !== 4);
    }
  }
}

function drawAlignment(modules, reserved, cx, cy) {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const dist = Math.max(Math.abs(dx), Math.abs(dy));
      setFunctionModule(modules, reserved, cx + dx, cy + dy, dist !== 1);
    }
  }
}

function drawFormatBits(modules, reserved, mask) {
  const size = modules.length;
  const data = (ECC_FORMAT_BITS << 3) | mask;
  let remainder = data;
  for (let i = 0; i < 10; i++) remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
  const bits = ((data << 10) | remainder) ^ 0x5412;
  const bit = (index) => ((bits >>> index) & 1) !== 0;
  // First copy around the top-left finder.
  for (let i = 0; i <= 5; i++) setFunctionModule(modules, reserved, 8, i, bit(i));
  setFunctionModule(modules, reserved, 8, 7, bit(6));
  setFunctionModule(modules, reserved, 8, 8, bit(7));
  setFunctionModule(modules, reserved, 7, 8, bit(8));
  for (let i = 9; i < 15; i++) setFunctionModule(modules, reserved, 14 - i, 8, bit(i));
  // Second copy split between the bottom-left and top-right finders.
  for (let i = 0; i < 8; i++) setFunctionModule(modules, reserved, size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) setFunctionModule(modules, reserved, 8, size - 15 + i, bit(i));
  setFunctionModule(modules, reserved, 8, size - 8, true); // always-dark module
}

function drawVersionBits(modules, reserved, version) {
  if (version < 7) return;
  const size = modules.length;
  let remainder = version;
  for (let i = 0; i < 12; i++) remainder = (remainder << 1) ^ ((remainder >>> 11) * 0x1f25);
  const bits = (version << 12) | remainder;
  for (let i = 0; i < 18; i++) {
    const dark = ((bits >>> i) & 1) !== 0;
    const a = size - 11 + (i % 3);
    const b = Math.floor(i / 3);
    setFunctionModule(modules, reserved, a, b, dark);
    setFunctionModule(modules, reserved, b, a, dark);
  }
}

function buildBaseMatrix(version) {
  const size = version * 4 + 17;
  const modules = emptyGrid(size, 0);
  const reserved = emptyGrid(size, 0);
  drawFinder(modules, reserved, 0, 0);
  drawFinder(modules, reserved, size - 7, 0);
  drawFinder(modules, reserved, 0, size - 7);
  for (let i = 8; i < size - 8; i++) {
    setFunctionModule(modules, reserved, i, 6, i % 2 === 0);
    setFunctionModule(modules, reserved, 6, i, i % 2 === 0);
  }
  const centers = ALIGNMENT[version];
  const last = centers.length - 1;
  for (let i = 0; i < centers.length; i++) {
    for (let j = 0; j < centers.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue;
      drawAlignment(modules, reserved, centers[i], centers[j]);
    }
  }
  drawFormatBits(modules, reserved, 0); // reserve the area; rewritten per mask
  drawVersionBits(modules, reserved, version);
  return { modules, reserved, size };
}

function placeCodewords(modules, reserved, codewords) {
  const size = modules.length;
  const totalBits = codewords.length * 8;
  let index = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vertical = 0; vertical < size; vertical++) {
      for (let offset = 0; offset < 2; offset++) {
        const x = right - offset;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vertical : vertical;
        if (reserved[y][x]) continue;
        if (index < totalBits) {
          const byte = codewords[index >>> 3];
          modules[y][x] = (byte >>> (7 - (index & 7))) & 1;
          index++;
        }
      }
    }
  }
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x, y) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function applyMask(modules, reserved, mask) {
  const size = modules.length;
  const masked = modules.map((row) => row.slice());
  const test = MASKS[mask];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!reserved[y][x] && test(x, y)) masked[y][x] ^= 1;
    }
  }
  return masked;
}

/* Penalty score from ISO/IEC 18004 section 8.8.2 (rules N1-N4). */
export function penaltyScore(modules) {
  const size = modules.length;
  let score = 0;
  const runScore = (line) => {
    let total = 0;
    let runLength = 1;
    for (let i = 1; i <= line.length; i++) {
      if (i < line.length && line[i] === line[i - 1]) runLength++;
      else {
        if (runLength >= 5) total += 3 + (runLength - 5);
        runLength = 1;
      }
    }
    return total;
  };
  for (let y = 0; y < size; y++) score += runScore(modules[y]);
  for (let x = 0; x < size; x++) score += runScore(modules.map((row) => row[x]));
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const value = modules[y][x];
      if (value === modules[y][x + 1] && value === modules[y + 1][x] && value === modules[y + 1][x + 1]) score += 3;
    }
  }
  const finderPattern = [1, 0, 1, 1, 1, 0, 1];
  const matchesFinder = (line, start) => {
    for (let i = 0; i < 7; i++) if (line[start + i] !== finderPattern[i]) return false;
    for (let i = 1; i <= 4; i++) {
      if (start - i >= 0 && line[start - i] !== 0) return false;
      if (start + 6 + i < line.length && line[start + 6 + i] !== 0) return false;
    }
    return true;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x + 7 <= size; x++) if (matchesFinder(modules[y], x)) score += 40;
  }
  for (let x = 0; x < size; x++) {
    const column = modules.map((row) => row[x]);
    for (let y = 0; y + 7 <= size; y++) if (matchesFinder(column, y)) score += 40;
  }
  let dark = 0;
  for (const row of modules) for (const cell of row) dark += cell;
  const total = size * size;
  const percent = (dark * 100) / total;
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;
  return score;
}

/* Build the QR symbol for a string. Returns { size, modules } where modules[y][x] is 1 for dark. */
export function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(String(text))];
  if (bytes.length === 0) throw new RangeError("QR payload must not be empty");
  const version = qrVersionFor(bytes.length);
  const codewords = interleaveWithEcc(encodeDataCodewords(bytes, version), version);
  const { modules, reserved, size } = buildBaseMatrix(version);
  placeCodewords(modules, reserved, codewords);
  let best = null;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = applyMask(modules, reserved, mask);
    drawFormatBits(candidate, emptyGrid(size, 0), mask);
    const score = penaltyScore(candidate);
    if (!best || score < best.score) best = { score, modules: candidate, mask };
  }
  return { size, modules: best.modules, version, mask: best.mask };
}
