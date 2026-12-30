// Compact self-contained QR Code SVG generator (Byte mode, ECC Level L, Versions 1-4)
// Supports URLs up to 78 UTF-8 bytes with zero external dependencies.

const VERSION_SPECS = [
  null,
  { ver: 1, size: 21, dataBytes: 19, ecBytes: 7, align: [] },
  { ver: 2, size: 25, dataBytes: 34, ecBytes: 10, align: [6, 18] },
  { ver: 3, size: 29, dataBytes: 55, ecBytes: 15, align: [6, 22] },
  { ver: 4, size: 33, dataBytes: 80, ecBytes: 20, align: [6, 26] }
];

// GF(256) with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

function encodeBytes(text) {
  if (typeof TextEncoder !== "undefined") return Array.from(new TextEncoder().encode(text));
  const out = [];
  for (let i = 0; i < text.length; i++) out.push(text.charCodeAt(i) & 0xff);
  return out;
}

function buildCodewords(bytes, spec) {
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4); // byte mode
  pushBits(bytes.length, 8); // char count (versions 1-9 byte mode)
  for (const b of bytes) pushBits(b, 8);

  const maxBits = spec.dataBytes * 8;
  const term = Math.min(4, maxBits - bits.length);
  pushBits(0, term);
  while (bits.length % 8 !== 0) bits.push(0);

  const data = new Uint8Array(spec.dataBytes);
  for (let i = 0; i < bits.length / 8 && i < spec.dataBytes; i++) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i * 8 + j];
    data[i] = v;
  }
  const padBytes = [0xec, 0x11];
  let p = 0;
  for (let i = Math.ceil(bits.length / 8); i < spec.dataBytes; i++) {
    data[i] = padBytes[p++ & 1];
  }
  const ec = rsComputeEc(data, spec.ecBytes);
  const full = new Uint8Array(data.length + ec.length);
  full.set(data);
  full.set(ec, data.length);
  return full;
}

function makeMatrix(size) {
  return Array.from({ length: size }, () => new Array(size).fill(null));
}

function setFinder(mat, fixed, r0, c0) {
  for (let dr = -1; dr <= 7; dr++) {
    for (let dc = -1; dc <= 7; dc++) {
      const r = r0 + dr;
      const c = c0 + dc;
      if (r < 0 || c < 0 || r >= mat.length || c >= mat.length) continue;
      let dark = false;
      if (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) {
        dark =
          dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
          (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
      }
      mat[r][c] = dark ? 1 : 0;
      fixed[r][c] = true;
    }
  }
}

function setAlignment(mat, fixed, r0, c0) {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const r = r0 + dr;
      const c = c0 + dc;
      const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
      mat[r][c] = dark ? 1 : 0;
      fixed[r][c] = true;
    }
  }
}

function formatBits(maskId) {
  // ECC Level L = 01
  const data = (0b01 << 3) | maskId;
  let rem = data << 10;
  const poly = 0x537;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function placeFormat(mat, fixed, maskId) {
  const size = mat.length;
  const bits = formatBits(maskId);
  const bit = (i) => (bits >>> i) & 1;

  for (let i = 0; i <= 5; i++) { mat[8][i] = bit(i); fixed[8][i] = true; }
  mat[8][7] = bit(6); fixed[8][7] = true;
  mat[8][8] = bit(7); fixed[8][8] = true;
  mat[7][8] = bit(8); fixed[7][8] = true;
  for (let i = 9; i <= 14; i++) { mat[14 - i][8] = bit(i); fixed[14 - i][8] = true; }

  for (let i = 0; i <= 7; i++) { mat[size - 1 - i][8] = bit(i); fixed[size - 1 - i][8] = true; }
  for (let i = 8; i <= 14; i++) { mat[8][size - 15 + i] = bit(i); fixed[8][size - 15 + i] = true; }
}

function maskFn(maskId, r, c) {
  switch (maskId) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    default: return (r + c) % 2 === 0;
  }
}

export function buildQrMatrix(text) {
  const bytes = encodeBytes(String(text || ""));
  const spec = VERSION_SPECS.find((s) => s && bytes.length <= s.dataBytes - 2);
  if (!spec) return null;

  const size = spec.size;
  const mat = makeMatrix(size);
  const fixed = Array.from({ length: size }, () => new Array(size).fill(false));

  setFinder(mat, fixed, 0, 0);
  setFinder(mat, fixed, 0, size - 7);
  setFinder(mat, fixed, size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    mat[6][i] = i % 2 === 0 ? 1 : 0; fixed[6][i] = true;
    mat[i][6] = i % 2 === 0 ? 1 : 0; fixed[i][6] = true;
  }

  if (spec.align.length >= 2) {
    const pos = spec.align[1];
    setAlignment(mat, fixed, pos, pos);
  }

  // Dark module
  mat[size - 8][8] = 1;
  fixed[size - 8][8] = true;

  // Reserve format info cells
  placeFormat(mat, fixed, 0);

  const codewords = buildCodewords(bytes, spec);
  const bitStream = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) bitStream.push((cw >>> i) & 1);
  }

  // Place data bits in zig-zag columns
  let bitIdx = 0;
  let upward = true;
  for (let c = size - 1; c > 0; c -= 2) {
    if (c === 6) c -= 1;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let k = 0; k < 2; k++) {
        const cc = c - k;
        if (fixed[r][cc]) continue;
        const b = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
        mat[r][cc] = b;
      }
    }
    upward = !upward;
  }

  // Apply mask 0..3 and pick lowest simple penalty (alternating runs)
  let best = null;
  let bestScore = Infinity;
  for (let m = 0; m < 4; m++) {
    const cand = mat.map((row) => row.slice());
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!fixed[r][c] && maskFn(m, r, c)) {
          cand[r][c] ^= 1;
        }
      }
    }
    placeFormat(cand, fixed, m);
    let score = 0;
    for (let r = 0; r < size; r++) {
      let run = 1;
      for (let c = 1; c < size; c++) {
        if (cand[r][c] === cand[r][c - 1]) {
          run += 1;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else run = 1;
      }
    }
    for (let c = 0; c < size; c++) {
      let run = 1;
      for (let r = 1; r < size; r++) {
        if (cand[r][c] === cand[r - 1][c]) {
          run += 1;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else run = 1;
      }
    }
    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

export function createQrSvg(text, { size = 200, fg = "#223E5B", bg = "#FFFFFF", margin = 3 } = {}) {
  const mat = buildQrMatrix(text);
  if (!mat) return null;
  const n = mat.length;
  const vb = n + margin * 2;
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${vb} ${vb}`);
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `QR code for ${text}`);
  svg.setAttribute("class", "qr-svg");

  const bgRect = document.createElementNS(ns, "rect");
  bgRect.setAttribute("width", String(vb));
  bgRect.setAttribute("height", String(vb));
  bgRect.setAttribute("rx", "1");
  bgRect.setAttribute("fill", bg);
  svg.append(bgRect);

  let d = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c]) {
        d += `M${c + margin},${r + margin}h1v1h-1z`;
      }
    }
  }
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", d);
  path.setAttribute("fill", fg);
  svg.append(path);
  return svg;
}
