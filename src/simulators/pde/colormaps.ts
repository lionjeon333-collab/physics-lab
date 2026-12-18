import {
  HEAT_CELL_COLD,
  HEAT_CELL_HOT,
  HEAT_CELL_INSULATOR,
} from './heatSolver';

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

// Perceptually uniform Inferno thermal colormap (Cold blue-indigo -> purple -> crimson -> orange -> bright yellow)
const THERMAL_STOPS: [number, RGB][] = [
  [0.0, [10, 20, 66]],
  [0.18, [45, 22, 118]],
  [0.36, [120, 28, 109]],
  [0.54, [188, 55, 84]],
  [0.72, [237, 105, 37]],
  [0.88, [251, 180, 26]],
  [1.0, [252, 255, 164]],
];

// High-contrast Wave interference colormap (Negative trough: deep royal blue/indigo -> Midnight -> Positive crest: electric cyan/white)
const WAVE_STOPS: [number, RGB][] = [
  [0.0, [244, 63, 94]],
  [0.2, [159, 18, 57]],
  [0.42, [30, 27, 75]],
  [0.5, [9, 15, 29]],
  [0.58, [12, 54, 84]],
  [0.8, [14, 165, 233]],
  [1.0, [224, 247, 255]],
];

export const THERMAL_LUT = buildLut(THERMAL_STOPS);
export const WAVE_LUT = buildLut(WAVE_STOPS);

export const THERMAL_GRADIENT_CSS =
  'linear-gradient(90deg, rgb(10,20,66) 0%, rgb(45,22,118) 18%, rgb(120,28,109) 36%, rgb(188,55,84) 54%, rgb(237,105,37) 72%, rgb(251,180,26) 88%, rgb(252,255,164) 100%)';

export const WAVE_GRADIENT_CSS =
  'linear-gradient(90deg, rgb(244,63,94) 0%, rgb(159,18,57) 20%, rgb(30,27,75) 42%, rgb(9,15,29) 50%, rgb(12,54,84) 58%, rgb(14,165,233) 80%, rgb(224,247,255) 100%)';

export function renderHeatFieldToImageData(
  imageData: ImageData,
  nx: number,
  ny: number,
  temp: Float32Array,
  cellType: Uint8Array,
  tMin: number,
  tMax: number
): void {
  const data = imageData.data;
  const invSpan = 1 / Math.max(tMax - tMin, 1e-3);

  for (let y = 0; y < ny; y++) {
    const row = y * nx;
    for (let x = 0; x < nx; x++) {
      const idx = row + x;
      const p = idx * 4;
      const ct = cellType[idx];

      if (ct === HEAT_CELL_INSULATOR) {
        // Subtle diagonal hatch pattern on dark ceramic insulator walls
        const hatch = ((x + y) & 3) === 0;
        const isEdge =
          (x > 0 && cellType[idx - 1] !== HEAT_CELL_INSULATOR) ||
          (x < nx - 1 && cellType[idx + 1] !== HEAT_CELL_INSULATOR) ||
          (y > 0 && cellType[idx - nx] !== HEAT_CELL_INSULATOR) ||
          (y < ny - 1 && cellType[idx + nx] !== HEAT_CELL_INSULATOR);
        data[p] = isEdge ? 148 : hatch ? 71 : 51;
        data[p + 1] = isEdge ? 163 : hatch ? 85 : 65;
        data[p + 2] = isEdge ? 184 : hatch ? 105 : 85;
        data[p + 3] = 255;
        continue;
      }

      const norm = (temp[idx] - tMin) * invSpan;
      const clamped = norm < 0 ? 0 : norm > 1 ? 1 : norm;
      const cIdx = ((clamped * 255) | 0) * 3;
      let r = THERMAL_LUT[cIdx];
      let g = THERMAL_LUT[cIdx + 1];
      let b = THERMAL_LUT[cIdx + 2];

      // Subtle rim indicator for pinned Hot/Cold Dirichlet sources
      if (ct === HEAT_CELL_HOT) {
        const isBorder =
          (x > 0 && cellType[idx - 1] !== HEAT_CELL_HOT) ||
          (x < nx - 1 && cellType[idx + 1] !== HEAT_CELL_HOT) ||
          (y > 0 && cellType[idx - nx] !== HEAT_CELL_HOT) ||
          (y < ny - 1 && cellType[idx + nx] !== HEAT_CELL_HOT);
        if (isBorder) {
          r = 255;
          g = 255;
          b = 255;
        }
      } else if (ct === HEAT_CELL_COLD) {
        const isBorder =
          (x > 0 && cellType[idx - 1] !== HEAT_CELL_COLD) ||
          (x < nx - 1 && cellType[idx + 1] !== HEAT_CELL_COLD) ||
          (y > 0 && cellType[idx - nx] !== HEAT_CELL_COLD) ||
          (y < ny - 1 && cellType[idx + nx] !== HEAT_CELL_COLD);
        if (isBorder) {
          r = 125;
          g = 211;
          b = 252;
        }
      }

      data[p] = r;
      data[p + 1] = g;
      data[p + 2] = b;
      data[p + 3] = 255;
    }
  }
}

export function renderWaveFieldToImageData(
  imageData: ImageData,
  nx: number,
  ny: number,
  uCurr: Float32Array,
  wall: Uint8Array,
  ampScale = 0.75
): void {
  const data = imageData.data;
  const invRange = 0.5 / Math.max(ampScale, 1e-3);

  for (let y = 0; y < ny; y++) {
    const row = y * nx;
    for (let x = 0; x < nx; x++) {
      const idx = row + x;
      const p = idx * 4;

      if (wall[idx]) {
        const isEdge =
          (x > 0 && !wall[idx - 1]) ||
          (x < nx - 1 && !wall[idx + 1]) ||
          (y > 0 && !wall[idx - nx]) ||
          (y < ny - 1 && !wall[idx + nx]);
        data[p] = isEdge ? 203 : 71;
        data[p + 1] = isEdge ? 213 : 85;
        data[p + 2] = isEdge ? 225 : 105;
        data[p + 3] = 255;
        continue;
      }

      const norm = 0.5 + uCurr[idx] * invRange;
      const clamped = norm < 0 ? 0 : norm > 1 ? 1 : norm;
      const cIdx = ((clamped * 255) | 0) * 3;
      data[p] = WAVE_LUT[cIdx];
      data[p + 1] = WAVE_LUT[cIdx + 1];
      data[p + 2] = WAVE_LUT[cIdx + 2];
      data[p + 3] = 255;
    }
  }
}
