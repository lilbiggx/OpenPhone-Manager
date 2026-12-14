// Lightweight, zero-dependency QR Code generator (Byte mode, ECC Level L, Versions 1-10)
// Produces a crisp boolean matrix for local SVG rendering with no external network requests.

const EXP_TABLE = new Uint8Array(512);
const LOG_TABLE = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP_TABLE[i] = x;
    EXP_TABLE[i + 255] = x;
    LOG_TABLE[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP_TABLE[LOG_TABLE[a] + LOG_TABLE[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = EXP_TABLE[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

interface VersionSpec {
  version: number;
  size: number;
  totalDataCodewords: number;
  ecPerBlock: number;
  blocks: Array<{count: number; dataCodewords: number}>;
  alignment: number[];
}

// Level L specs for versions 1 through 10 (up to 271 bytes)
const VERSION_SPECS: VersionSpec[] = [
  {version: 1, size: 21, totalDataCodewords: 19, ecPerBlock: 7, blocks: [{count: 1, dataCodewords: 19}], alignment: []},
  {version: 2, size: 25, totalDataCodewords: 34, ecPerBlock: 10, blocks: [{count: 1, dataCodewords: 34}], alignment: [6, 18]},
  {version: 3, size: 29, totalDataCodewords: 55, ecPerBlock: 15, blocks: [{count: 1, dataCodewords: 55}], alignment: [6, 22]},
  {version: 4, size: 33, totalDataCodewords: 80, ecPerBlock: 20, blocks: [{count: 1, dataCodewords: 80}], alignment: [6, 26]},
  {version: 5, size: 37, totalDataCodewords: 108, ecPerBlock: 26, blocks: [{count: 1, dataCodewords: 108}], alignment: [6, 30]},
  {version: 6, size: 41, totalDataCodewords: 136, ecPerBlock: 18, blocks: [{count: 2, dataCodewords: 68}], alignment: [6, 34]},
  {version: 7, size: 45, totalDataCodewords: 156, ecPerBlock: 20, blocks: [{count: 2, dataCodewords: 78}], alignment: [6, 22, 38]},
  {version: 8, size: 49, totalDataCodewords: 194, ecPerBlock: 24, blocks: [{count: 2, dataCodewords: 97}], alignment: [6, 24, 42]},
  {version: 9, size: 53, totalDataCodewords: 232, ecPerBlock: 30, blocks: [{count: 2, dataCodewords: 116}], alignment: [6, 26, 46]},
  {
    version: 10,
    size: 57,
    totalDataCodewords: 274,
    ecPerBlock: 18,
    blocks: [
      {count: 2, dataCodewords: 68},
      {count: 2, dataCodewords: 69},
    ],
    alignment: [6, 28, 50],
  },
];

function computeFormatBits(mask: number): number {
  // ECC Level L = 01
  const data = (0b01 << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if (rem & (1 << i)) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version: number): number {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if (rem & (1 << i)) rem ^= 0x1f25 << (i - 12);
  }
  return (version << 12) | rem;
}

export function generateQrMatrix(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);

  const spec = VERSION_SPECS.find((v) => {
    const countBits = v.version < 10 ? 8 : 16;
    const overheadBits = 4 + countBits;
    const maxBytes = Math.floor((v.totalDataCodewords * 8 - overheadBits) / 8);
    return bytes.length <= maxBytes;
  });

  if (!spec) return null;

  // Build bit buffer (Byte mode: 0100)
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  pushBits(0b0100, 4);
  pushBits(bytes.length, spec.version < 10 ? 8 : 16);
  for (let i = 0; i < bytes.length; i++) {
    pushBits(bytes[i], 8);
  }

  const totalDataBits = spec.totalDataCodewords * 8;
  const termLen = Math.min(4, totalDataBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (bits.length < totalDataBits) {
    pushBits(padBytes[padIdx % 2], 8);
    padIdx++;
  }

  const dataBytes = new Uint8Array(spec.totalDataCodewords);
  for (let i = 0; i < dataBytes.length; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    dataBytes[i] = b;
  }

  // Split into blocks & compute ECC
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (const grp of spec.blocks) {
    for (let c = 0; c < grp.count; c++) {
      const slice = dataBytes.subarray(offset, offset + grp.dataCodewords);
      offset += grp.dataCodewords;
      dataBlocks.push(slice);
      ecBlocks.push(rsEncode(slice, spec.ecPerBlock));
    }
  }

  // Interleave
  const finalBytes: number[] = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) finalBytes.push(blk[i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const ec of ecBlocks) {
      finalBytes.push(ec[i]);
    }
  }

  const size = spec.size;
  const grid: Array<Array<boolean>> = Array.from({length: size}, () => Array(size).fill(false));
  const isFunc: Array<Array<boolean>> = Array.from({length: size}, () => Array(size).fill(false));

  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    grid[r][c] = dark;
    isFunc[r][c] = true;
  };

  // Finder patterns + separators
  const drawFinder = (r0: number, c0: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(r, c, inOuter && (onBorder || inInner));
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const centers = spec.alignment;
  for (let i = 0; i < centers.length; i++) {
    for (let j = 0; j < centers.length; j++) {
      const cr = centers[i];
      const cc = centers[j];
      if (isFunc[cr][cc]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(cr + dr, cc + dc, dist === 0 || dist === 2);
        }
      }
    }
  }

  // Dark module
  setFunc(size - 8, 8, true);

  // Reserve format info
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      isFunc[8][i] = true;
      isFunc[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    isFunc[8][size - 1 - i] = true;
    isFunc[size - 1 - i][8] = true;
  }

  // Version info for >= 7
  if (spec.version >= 7) {
    const vBits = computeVersionBits(spec.version);
    for (let i = 0; i < 18; i++) {
      const bit = Boolean((vBits >>> i) & 1);
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setFunc(r, c, bit);
      setFunc(c, r, bit);
    }
  }

  // Place data bits with Mask 0 ((r + c) % 2 === 0)
  const maskId = 0;
  let bitIdx = 0;
  const totalBits = finalBytes.length * 8;
  let upward = true;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        if (isFunc[r][c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          dark = Boolean((finalBytes[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1);
          bitIdx++;
        }
        if ((r + c) % 2 === 0) dark = !dark;
        grid[r][c] = dark;
      }
    }
    upward = !upward;
  }

  // Write format bits
  const fmt = computeFormatBits(maskId);
  for (let i = 0; i <= 5; i++) setFunc(8, i, Boolean((fmt >>> (14 - i)) & 1));
  setFunc(8, 7, Boolean((fmt >>> 8) & 1));
  setFunc(8, 8, Boolean((fmt >>> 7) & 1));
  setFunc(7, 8, Boolean((fmt >>> 6) & 1));
  for (let i = 0; i <= 5; i++) setFunc(5 - i, 8, Boolean((fmt >>> (5 - i)) & 1));

  for (let i = 0; i < 7; i++) setFunc(size - 1 - i, 8, Boolean((fmt >>> (14 - i)) & 1));
  for (let i = 0; i < 8; i++) setFunc(8, size - 8 + i, Boolean((fmt >>> (7 - i)) & 1));

  return grid;
}
