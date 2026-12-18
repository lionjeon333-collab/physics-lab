export type FluidColorMode = 'vorticity' | 'speed';

type RGB = [number, number, number];

function buildLut(stops: [number, RGB][]): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let seg = 0;
    while (seg < stops.length - 2 && t > stops[seg + 1][0]) {
      seg++;
    }
    const [t0, c0] = stops[seg];
    const [t1, c1] = stops[seg + 1];
    const u = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
    lut[i * 3] = Math.round(c0[0] + (c1[0] - c0[0]) * u);
    lut[i * 3 + 1] = Math.round(c0[1] + (c1[1] - c0[1]) * u);
    lut[i * 3 + 2] = Math.round(c0[2] + (c1[2] - c0[2]) * u);
  }
  return lut;
}

// High-contrast diverging RdBu colormap tailored for dark engineering dashboard
// Negative vorticity (CW): deep blue -> electric cyan -> slate neutral -> amber -> crimson (CCW)
const RDBU_STOPS: [number, RGB][] = [
  [0.0, [8, 48, 107]],
  [0.18, [29, 111, 184]],
  [0.36, [79, 179, 232]],
  [0.47, [24, 38, 62]],
  [0.5, [15, 23, 42]],
  [0.53, [46, 28, 38]],
  [0.64, [239, 118, 60]],
  [0.82, [215, 48, 39]],
  [1.0, [127, 0, 29]],
];

// Perceptually uniform Viridis colormap for velocity magnitude
const VIRIDIS_STOPS: [number, RGB][] = [
  [0.0, [17, 12, 34]],
  [0.14, [68, 1, 84]],
  [0.28, [59, 82, 139]],
  [0.45, [33, 145, 140]],
  [0.65, [94, 201, 98]],
  [0.84, [189, 223, 38]],
  [1.0, [253, 231, 37]],
];

export const RDBU_LUT = buildLut(RDBU_STOPS);
export const VIRIDIS_LUT = buildLut(VIRIDIS_STOPS);

export const RDBU_GRADIENT_CSS =
  'linear-gradient(90deg, rgb(8,48,107) 0%, rgb(29,111,184) 18%, rgb(79,179,232) 36%, rgb(15,23,42) 50%, rgb(239,118,60) 64%, rgb(215,48,39) 82%, rgb(127,0,29) 100%)';

export const VIRIDIS_GRADIENT_CSS =
  'linear-gradient(90deg, rgb(17,12,34) 0%, rgb(68,1,84) 14%, rgb(59,82,139) 28%, rgb(33,145,140) 45%, rgb(94,201,98) 65%, rgb(189,223,38) 84%, rgb(253,231,37) 100%)';

/**
 * Renders the LBM scalar field directly into an offscreen ImageData buffer.
 * Solid cells inherit the mean value of adjacent fluid neighbors so the
 * high-resolution vector obstacle layer composited on top meets the flow
 * seamlessly without stair-stepped grey pixel halos.
 */
export function renderFieldToImageData(
  imageData: ImageData,
  nx: number,
  ny: number,
  mode: FluidColorMode,
  curl: Float32Array,
  speed: Float32Array,
  solid: Uint8Array,
  uLb: number
): { minLb: number; maxLb: number } {
  const data = imageData.data;
  const lut = mode === 'vorticity' ? RDBU_LUT : VIRIDIS_LUT;

  // Dynamic yet stable visualization ranges proportional to inlet speed
  const curlRange = Math.max(0.012, uLb * 0.28);
  const speedMax = Math.max(0.06, uLb * 1.9);

  if (mode === 'vorticity') {
    const invRange = 0.5 / curlRange;
    for (let y = 0; y < ny; y++) {
      const row = y * nx;
      for (let x = 0; x < nx; x++) {
        const idx = row + x;
        const p = idx * 4;
        let val = curl[idx];
        if (solid[idx]) {
          // Extrapolate from adjacent fluid cells to eliminate stair-step halo
          let sum = 0;
          let cnt = 0;
          if (x > 0 && !solid[idx - 1]) { sum += curl[idx - 1]; cnt++; }
          if (x < nx - 1 && !solid[idx + 1]) { sum += curl[idx + 1]; cnt++; }
          if (y > 0 && !solid[idx - nx]) { sum += curl[idx - nx]; cnt++; }
          if (y < ny - 1 && !solid[idx + nx]) { sum += curl[idx + nx]; cnt++; }
          val = cnt > 0 ? sum / cnt : 0;
        }
        const normalized = 0.5 + val * invRange;
        const clamped = normalized < 0 ? 0 : normalized > 1 ? 1 : normalized;
        const cIdx = ((clamped * 255) | 0) * 3;
        data[p] = lut[cIdx];
        data[p + 1] = lut[cIdx + 1];
        data[p + 2] = lut[cIdx + 2];
        data[p + 3] = 255;
      }
    }
    return { minLb: -curlRange, maxLb: curlRange };
  } else {
    const invMax = 1 / speedMax;
    for (let y = 0; y < ny; y++) {
      const row = y * nx;
      for (let x = 0; x < nx; x++) {
        const idx = row + x;
        const p = idx * 4;
        let val = speed[idx];
        if (solid[idx]) {
          let sum = 0;
          let cnt = 0;
          if (x > 0 && !solid[idx - 1]) { sum += speed[idx - 1]; cnt++; }
          if (x < nx - 1 && !solid[idx + 1]) { sum += speed[idx + 1]; cnt++; }
          if (y > 0 && !solid[idx - nx]) { sum += speed[idx - nx]; cnt++; }
          if (y < ny - 1 && !solid[idx + nx]) { sum += speed[idx + nx]; cnt++; }
          val = cnt > 0 ? sum / cnt : 0;
        }
        const t = val * invMax;
        const clamped = t < 0 ? 0 : t > 1 ? 1 : t;
        const cIdx = ((clamped * 255) | 0) * 3;
        data[p] = lut[cIdx];
        data[p + 1] = lut[cIdx + 1];
        data[p + 2] = lut[cIdx + 2];
        data[p + 3] = 255;
      }
    }
    return { minLb: 0, maxLb: speedMax };
  }
}
