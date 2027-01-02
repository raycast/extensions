import jsQR from "jsqr";

// Otsu's between-class variance picks both a color channel and a threshold.
// Ignore synthetic padding so a faint symbol won't be grouped with its paper.
function separateColors(pixels, width, height, pad, focus) {
  const hist = Array.from({ length: 3 }, () => new Uint32Array(256));
  // A large desktop background can dominate the histogram. Estimate contrast
  // near the cursor first, but apply it to the entire candidate region.
  const leftEdge = focus ? Math.max(pad, focus.x - 56) : pad;
  const rightEdge = focus ? Math.min(width - pad, focus.x + 56) : width - pad;
  const top = focus ? Math.max(pad, focus.y - 56) : pad;
  const bottom = focus ? Math.min(height - pad, focus.y + 56) : height - pad;
  for (let y = top; y < bottom; y++) {
    for (let x = leftEdge; x < rightEdge; x++) {
      const i = 4 * (y * width + x);
      hist[0][pixels[i]]++;
      hist[1][pixels[i + 1]]++;
      hist[2][pixels[i + 2]]++;
    }
  }
  const count = (rightEdge - leftEdge) * (bottom - top);
  let best = 0,
    channel = 0,
    threshold = 0;
  for (let c = 0; c < 3; c++) {
    const bins = hist[c];
    const sum = bins.reduce((n, freq, v) => n + freq * v, 0);
    let left = 0,
      weight = 0;
    for (let v = 0; v < 255; v++) {
      left += bins[v];
      weight += bins[v] * v;
      if (!left || left === count) continue;
      const score =
        (weight * count - left * sum) ** 2 / (left * (count - left));
      if (score > best) {
        best = score;
        channel = c;
        threshold = v;
      }
    }
  }
  if (!best) return false;
  for (let i = 0; i < pixels.length; i += 4) {
    const tone = pixels[i + channel] > threshold ? 255 : 0;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = tone;
  }
  return true;
}

function readSymbols(pixels, width, height, found) {
  for (let pass = 0; pass < 12; pass++) {
    const code = jsQR(pixels, width, height, {
      inversionAttempts: "attemptBoth",
    });
    if (!code) break;
    if (code.data) found.add(code.data);
    const l = code.location;
    const corners = [
      l.topLeftCorner,
      l.topRightCorner,
      l.bottomLeftCorner,
      l.bottomRightCorner,
    ];
    const xs = corners.map((p) => p.x),
      ys = corners.map((p) => p.y);
    const left = Math.max(0, Math.floor(Math.min(...xs)));
    const right = Math.min(width, Math.ceil(Math.max(...xs)));
    for (
      let j = Math.max(0, Math.floor(Math.min(...ys)));
      j < Math.min(height, Math.ceil(Math.max(...ys)));
      j++
    ) {
      pixels.fill(255, 4 * (j * width + left), 4 * (j * width + right));
    }
  }
}

function decode(buf) {
  const [W, H, mx, my] = [0, 4, 8, 12].map((i) => buf.readInt32LE(i));
  if (4 * W * H + 16 !== buf.length || W < 1 || H < 1)
    throw Error("Invalid RGBA frame");
  const found = new Set();
  function region(x, y, w, h, scale = 1) {
    const pad = 32;
    const width = Math.ceil(w * scale) + pad * 2;
    const height = Math.ceil(h * scale) + pad * 2;
    const pixels = new Uint8ClampedArray(width * height * 4).fill(255);
    for (let j = pad; j < height - pad; j++) {
      const row = 16 + 4 * ((y + Math.floor((j - pad) / scale)) * W + x);
      if (scale === 1) {
        pixels.set(buf.subarray(row, row + 4 * w), 4 * (j * width + pad));
        continue;
      }
      for (let i = pad; i < width - pad; i++) {
        const k = (j * width + i) * 4;
        const src = row + 4 * Math.floor((i - pad) / scale);
        pixels[k] = buf[src];
        pixels[k + 1] = buf[src + 1];
        pixels[k + 2] = buf[src + 2];
      }
    }
    const before = found.size;
    readSymbols(pixels, width, height, found);
    if (found.size === before && scale === 2 && mx >= x && my >= y) {
      const local = pixels.slice();
      const focus = { x: pad + (mx - x) * scale, y: pad + (my - y) * scale };
      if (separateColors(local, width, height, pad, focus))
        readSymbols(local, width, height, found);
    }
    if (found.size === before && separateColors(pixels, width, height, pad)) {
      readSymbols(pixels, width, height, found);
    }
  }
  if (mx >= 0 && my >= 0) {
    for (const r of [180, 460]) {
      const x = Math.max(0, mx - r),
        y = Math.max(0, my - r);
      region(
        x,
        y,
        Math.min(W, mx + r) - x,
        Math.min(H, my + r) - y,
        r === 180 ? 2 : 1,
      );
      if (found.size) return [...found];
    }
  }
  const side = Math.max(W, H);
  // A large code on a Retina display may span every native-resolution tile.
  // Reduce module size before binarization while keeping the entire code visible.
  if (side > 1000) {
    for (const target of [512, 800]) {
      region(0, 0, W, H, target / side);
      if (found.size) return [...found];
    }
  }
  region(0, 0, W, H, Math.min(1, 1800 / side));
  if (side < 700 && !found.size)
    region(0, 0, W, H, Math.min(6, Math.ceil(900 / side)));
  if (side > 700 && !found.size) {
    for (let y = 0; y < H; y += 740) {
      for (let x = 0; x < W; x += 740)
        region(x, y, Math.min(W - x, 960), Math.min(H - y, 960));
    }
  }
  return [...found];
}
export default decode;
