import { clamp } from '../../utils/format';

export const HEAT_CFL_LIMIT = 0.25; // Explicit 2D FTCS limit: alpha * dt / dx^2 <= 0.25
export const HEAT_CFL_SAFE_MAX = 0.24;

export const HEAT_CELL_FREE = 0;
export const HEAT_CELL_HOT = 1;
export const HEAT_CELL_COLD = 2;
export const HEAT_CELL_INSULATOR = 3;

export type HeatCellType = 0 | 1 | 2 | 3;

export interface HeatParams {
  alpha: number; // thermal diffusivity (m^2/s), e.g., steel 1.2e-5 .. copper 1.11e-4
  dtRequested: number; // requested time step (s)
  tHot: number; // degC
  tCold: number; // degC
  tAmbient: number; // degC
}

export interface HeatDiagnostics {
  step: number;
  simTimeSec: number;
  dxMeters: number;
  dtEffective: number;
  dtMaxSafe: number;
  cflValue: number; // r = alpha * dt / dx^2
  cflLimit: number; // 0.25
  cflClamped: boolean;
  minTempC: number;
  maxTempC: number;
  meanTempC: number;
  isStable: boolean;
}

/**
 * 2D Heat Conduction Explicit FTCS FDM Solver:
 *   dT/dt = alpha * (d^2T/dx^2 + d^2T/dy^2)
 * Supports Dirichlet Hot/Cold sources and exact zero-flux adiabatic Insulator walls.
 */
export class HeatSolver2D {
  readonly nx: number;
  readonly ny: number;
  readonly size: number;
  readonly dxMeters: number;

  temp: Float32Array;
  private tempNext: Float32Array;
  readonly cellType: Uint8Array;

  private params: HeatParams;
  private dtEffective = 0.002;
  private dtMaxSafe = 0.004;
  private cflValue = 0.2;
  private cflClamped = false;

  private stepCount = 0;
  private simTimeSec = 0;
  private minTempC = 20;
  private maxTempC = 20;
  private meanTempC = 20;
  private isStable = true;

  constructor(nx: number, ny: number, domainWidthMeters: number, params: HeatParams) {
    this.nx = nx;
    this.ny = ny;
    this.size = nx * ny;
    this.dxMeters = domainWidthMeters / nx;
    this.params = { ...params };

    this.temp = new Float32Array(this.size);
    this.tempNext = new Float32Array(this.size);
    this.cellType = new Uint8Array(this.size);

    this.updateParams(params);
    this.resetField();
  }

  updateParams(next: Partial<HeatParams>): void {
    this.params = { ...this.params, ...next };
    const alpha = clamp(this.params.alpha, 1e-6, 5e-4);
    const dx2 = this.dxMeters * this.dxMeters;

    const dtMaxSafe = (HEAT_CFL_SAFE_MAX * dx2) / alpha;
    const dtReq = Math.max(1e-5, this.params.dtRequested);
    const dtEff = Math.min(dtReq, dtMaxSafe);

    this.dtMaxSafe = dtMaxSafe;
    this.dtEffective = dtEff;
    this.cflClamped = dtReq > dtMaxSafe + 1e-12;
    this.cflValue = (alpha * dtEff) / dx2;

    // Update fixed Dirichlet cells immediately to match new Hot/Cold temperatures
    for (let i = 0; i < this.size; i++) {
      if (this.cellType[i] === HEAT_CELL_HOT) this.temp[i] = this.params.tHot;
      else if (this.cellType[i] === HEAT_CELL_COLD) this.temp[i] = this.params.tCold;
    }
  }

  getParams(): HeatParams {
    return { ...this.params };
  }

  resetField(): void {
    const { tAmbient, tHot, tCold } = this.params;
    for (let i = 0; i < this.size; i++) {
      const ct = this.cellType[i];
      if (ct === HEAT_CELL_HOT) this.temp[i] = tHot;
      else if (ct === HEAT_CELL_COLD) this.temp[i] = tCold;
      else this.temp[i] = tAmbient;
      this.tempNext[i] = this.temp[i];
    }
    this.stepCount = 0;
    this.simTimeSec = 0;
    this.isStable = true;
    this.recomputeStats();
  }

  clearAllCells(): void {
    this.cellType.fill(HEAT_CELL_FREE);
    this.resetField();
  }

  setCell(x: number, y: number, type: HeatCellType): void {
    if (x < 0 || x >= this.nx || y < 0 || y >= this.ny) return;
    const idx = y * this.nx + x;
    this.cellType[idx] = type;
    if (type === HEAT_CELL_HOT) this.temp[idx] = this.params.tHot;
    else if (type === HEAT_CELL_COLD) this.temp[idx] = this.params.tCold;
    else if (type === HEAT_CELL_FREE && !Number.isFinite(this.temp[idx])) {
      this.temp[idx] = this.params.tAmbient;
    }
  }

  paintBrush(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    radius: number,
    type: HeatCellType
  ): void {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(dist * 1.5));
    const r2 = radius * radius;
    const rCeil = Math.ceil(radius);

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = Math.round(x0 + (x1 - x0) * t);
      const cy = Math.round(y0 + (y1 - y0) * t);
      for (let dy = -rCeil; dy <= rCeil; dy++) {
        for (let dx = -rCeil; dx <= rCeil; dx++) {
          if (dx * dx + dy * dy <= r2) {
            this.setCell(cx + dx, cy + dy, type);
          }
        }
      }
    }
  }

  step(substeps = 1): boolean {
    if (!this.isStable) return false;
    const { nx, ny, cellType } = this;
    const r = this.cflValue;
    const { tHot, tCold } = this.params;

    for (let s = 0; s < substeps; s++) {
      const curr = this.temp;
      const next = this.tempNext;

      for (let y = 0; y < ny; y++) {
        const row = y * nx;
        const hasUp = y > 0;
        const hasDown = y < ny - 1;

        for (let x = 0; x < nx; x++) {
          const idx = row + x;
          const ct = cellType[idx];

          if (ct === HEAT_CELL_HOT) {
            next[idx] = tHot;
            continue;
          }
          if (ct === HEAT_CELL_COLD) {
            next[idx] = tCold;
            continue;
          }
          if (ct === HEAT_CELL_INSULATOR) {
            next[idx] = curr[idx];
            continue;
          }

          const tc = curr[idx];
          // Adiabatic Neumann zero-flux across domain borders & insulator walls
          const tL =
            x > 0 && cellType[idx - 1] !== HEAT_CELL_INSULATOR ? curr[idx - 1] : tc;
          const tR =
            x < nx - 1 && cellType[idx + 1] !== HEAT_CELL_INSULATOR ? curr[idx + 1] : tc;
          const tU =
            hasUp && cellType[idx - nx] !== HEAT_CELL_INSULATOR ? curr[idx - nx] : tc;
          const tD =
            hasDown && cellType[idx + nx] !== HEAT_CELL_INSULATOR ? curr[idx + nx] : tc;

          const laplacian = tL + tR + tU + tD - 4 * tc;
          next[idx] = tc + r * laplacian;
        }
      }

      // Swap ping-pong buffers
      this.temp = next;
      this.tempNext = curr;
      this.stepCount++;
      this.simTimeSec += this.dtEffective;
    }

    this.recomputeStats();
    return this.isStable;
  }

  private recomputeStats(): void {
    const { size, temp, cellType } = this;
    let minT = Infinity;
    let maxT = -Infinity;
    let sum = 0;
    let count = 0;

    for (let i = 0; i < size; i++) {
      if (cellType[i] === HEAT_CELL_INSULATOR) continue;
      const v = temp[i];
      if (!Number.isFinite(v)) {
        this.isStable = false;
        return;
      }
      if (v < minT) minT = v;
      if (v > maxT) maxT = v;
      sum += v;
      count++;
    }

    this.minTempC = count > 0 ? minT : this.params.tAmbient;
    this.maxTempC = count > 0 ? maxT : this.params.tAmbient;
    this.meanTempC = count > 0 ? sum / count : this.params.tAmbient;
  }

  getDiagnostics(): HeatDiagnostics {
    return {
      step: this.stepCount,
      simTimeSec: this.simTimeSec,
      dxMeters: this.dxMeters,
      dtEffective: this.dtEffective,
      dtMaxSafe: this.dtMaxSafe,
      cflValue: this.cflValue,
      cflLimit: HEAT_CFL_LIMIT,
      cflClamped: this.cflClamped,
      minTempC: this.minTempC,
      maxTempC: this.maxTempC,
      meanTempC: this.meanTempC,
      isStable: this.isStable,
    };
  }
}
