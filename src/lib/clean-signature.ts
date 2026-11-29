/**
 * Turns a photo or scan of a signature into clean ink on a transparent background (browser only).
 *
 * - Compares each pixel with the paper around it rather than a fixed brightness, so shadows,
 *   uneven light and off-white paper don't come through as grey patches.
 * - Drops small specks (dust, paper grain, JPEG noise) that would otherwise stretch the crop.
 * - Redraws the strokes in one ink colour with soft edges so they stay sharp when printed small.
 * Returns a canvas (not yet cropped), or null when no signature could be found.
 */
export function cleanSignature(img: HTMLImageElement, ink: string): HTMLCanvasElement | null {
  const MAX = 1400;
  const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff"; // transparent PNGs: treat empty areas as paper
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h);
  const d = px.data;
  const n = w * h;

  // brightness
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) lum[i] = 0.299 * d[i * 4]! + 0.587 * d[i * 4 + 1]! + 0.114 * d[i * 4 + 2]!;

  // local paper brightness: average over a wide window (summed-area table)
  const sat = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += lum[y * w + x]!;
      sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1]! + row;
    }
  }
  const r = Math.max(8, Math.round(Math.min(w, h) / 14));
  const paper = (x: number, y: number) => {
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(w, x + r + 1), y1 = Math.min(h, y + r + 1);
    const sum = sat[y1 * (w + 1) + x1]! - sat[y0 * (w + 1) + x1]! - sat[y1 * (w + 1) + x0]! + sat[y0 * (w + 1) + x0]!;
    return sum / ((x1 - x0) * (y1 - y0));
  };

  // how much darker than its surroundings each pixel is -> ink strength 0..1
  const LOW = 22, HIGH = 70;
  const alpha = new Float32Array(n);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const diff = paper(x, y) - lum[i]!;
      alpha[i] = Math.min(1, Math.max(0, (diff - LOW) / (HIGH - LOW)));
    }

  // keep only strokes: drop connected specks smaller than a sensible size
  const solid = (i: number) => alpha[i]! >= 0.5;
  const label = new Int32Array(n).fill(-1);
  const keep: boolean[] = [];
  const minArea = Math.max(25, Math.round(n * 0.00012));
  const stack: number[] = [];
  for (let s = 0; s < n; s++) {
    if (label[s] !== -1 || !solid(s)) continue;
    const id = keep.length;
    let area = 0;
    label[s] = id;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      area++;
      const x = i % w, y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (label[j] === -1 && solid(j)) { label[j] = id; stack.push(j); }
        }
    }
    keep.push(area >= minArea);
  }
  if (!keep.some(Boolean)) return null;

  // soft edge pixels survive only next to a kept stroke
  const kept = (i: number) => label[i]! >= 0 && keep[label[i]!]!;
  const [ir, ig, ib] = hexToRgb(ink);
  let inkPixels = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let a = 0;
      if (kept(i)) a = alpha[i]!;
      else if (alpha[i]! > 0) {
        for (let dy = -1; dy <= 1 && !a; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < w && ny < h && kept(ny * w + nx)) { a = alpha[i]!; break; }
          }
      }
      d[i * 4] = ir; d[i * 4 + 1] = ig; d[i * 4 + 2] = ib;
      d[i * 4 + 3] = Math.round(a * 255);
      if (a >= 0.5) inkPixels++;
    }
  // almost the whole picture is "ink": not a signature on paper (e.g. a dark photo)
  if (inkPixels > n * 0.35) return null;
  ctx.clearRect(0, 0, w, h);
  ctx.putImageData(px, 0, 0);
  return c;
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const v = m ? parseInt(m[1]!, 16) : 0x14213d;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
