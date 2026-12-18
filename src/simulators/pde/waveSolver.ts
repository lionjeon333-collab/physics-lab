import { clamp } from '../../utils/format';

export const WAVE_CFL_LIMIT = Math.SQRT1_2; // 1 / sqrt(2) ≈ 0.7071
export const WAVE_CFL_SAFE_MAX = 0.68;

export interface WaveSource {
  type: 'point' | 'line';
  x: number; // lattice x
  y0: number; // lattice y (or start y for line)
  y1?: number; // end y for line source
  amplitude: number; // m
  phaseOffsetRad?: number;
}

export interface WaveParams {
  waveSpeed: number; // c (m/s)
  dtRequested: number; // requested time step (s)
  damping: number; // bulk medium damping (1/s)
  absorbingBoundary: boolean; // sponge layer + Mur ABC
  sourceFrequencyHz: number; // continuous harmonic emitter frequency (Hz)
  sourceEnabled: boolean;
}

export interface WaveDiagnostics {
  step: number;
  simTimeSec: number;
  dxMeters: number;
  dtEffective: number;
  dtMaxSafe: number;
  cflValue: number; // c * dt / dx
  cflLimit: number; // 0.7071
  cflClamped: boolean;
  maxAmplitude: number;
  wavelengthMeters: number;
  isStable: boolean;
}

/**
 * 2D Scalar Wave Equation 2nd-Order Central Difference FDM Solver:
 *   d^2u/dt^2 = c^2 * (d^2u/dx^2 + d^2u/dy^2) - gamma * du/dt
 * Supports reflective walls, double-slit barriers, click pulses, continuous harmonic
 * sources, and absorbing sponge + Mur radiation boundaries.
 */
export class WaveSolver2D {
  readonly nx: number;
  readonly ny: number;
  readonly size: number;
  readonly dxMeters: number;

  private uPrev: Float32Array;
  uCurr: Float32Array;
  private uNext: Float32Array;
  readonly wall: Uint8Array;
  private sponge: Float32Array;

  sources: WaveSource[] = [];

  private params: WaveParams;
  private dtEffective = 0.004;
  private dtMaxSafe = 0.0068;
  private cflValue = 0.5;
  private cflClamped = false;

  private stepCount = 0;
  private simTimeSec = 0;
  private maxAmplitude = 0;
  private isStable = true;

  constructor(nx: number, ny: number, domainWidthMeters: number, params: WaveParams) {
    this.nx = nx;
    this.ny = ny;
    this.size = nx * ny;
    this.dxMeters = domainWidthMeters / nx;
    this.params = { ...params };

    this.uPrev = new Float32Array(this.size);
    this.uCurr = new Float32Array(this.size);
    this.uNext = new Float32Array(this.size);
    this.wall = new Uint8Array(this.size);
    this.sponge = new Float32Array(this.size);

    this.buildSpongeLayer(14);
    this.updateParams(params);
    this.resetWave();
  }

  private buildSpongeLayer(margin: number): void {
    const { nx, ny, sponge } = this;
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const dLeft = x;
        const dRight = nx - 1 - x;
        const dTop = y;
        const dBottom = ny - 1 - y;
        const dMin = Math.min(dLeft, dRight, dTop, dBottom);
        if (dMin < margin) {
          const norm = (margin - dMin) / margin;
          // Smooth cubic sponge absorption coefficient [0..0.16]
          sponge[y * nx + x] = 0.16 * norm * norm * norm;
        } else {
          sponge[y * nx + x] = 0;
        }
      }
    }
  }

  updateParams(next: Partial<WaveParams>): void {
    this.params = { ...this.params, ...next };
    const c = clamp(this.params.waveSpeed, 0.1, 5.0);
    const dtMaxSafe = (WAVE_CFL_SAFE_MAX * this.dxMeters) / c;
    const dtReq = Math.max(1e-5, this.params.dtRequested);
    const dtEff = Math.min(dtReq, dtMaxSafe);

    this.dtMaxSafe = dtMaxSafe;
    this.dtEffective = dtEff;
    this.cflClamped = dtReq > dtMaxSafe + 1e-12;
    this.cflValue = (c * dtEff) / this.dxMeters;
  }

  getParams(): WaveParams {
    return { ...this.params };
  }

  resetWave(): void {
    this.uPrev.fill(0);
    this.uCurr.fill(0);
    this.uNext.fill(0);
    this.stepCount = 0;
    this.simTimeSec = 0;
    this.maxAmplitude = 0;
    this.isStable = true;
  }

  clearWalls(): void {
    this.wall.fill(0);
  }

  setWallCell(x: number, y: number, isWall: boolean): void {
    if (x <= 0 || x >= this.nx - 1 || y <= 0 || y >= this.ny - 1) return;
    const idx = y * this.nx + x;
    this.wall[idx] = isWall ? 1 : 0;
    if (isWall) {
      this.uPrev[idx] = 0;
      this.uCurr[idx] = 0;
      this.uNext[idx] = 0;
    }
  }

  paintWallBrush(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    radius: number,
    isWall: boolean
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
            this.setWallCell(cx + dx, cy + dy, isWall);
          }
        }
      }
    }
  }

  /**
   * Stamps a vertical slit barrier wall at lattice x with 1 or 2 slits.
   */
  stampSlitBarrier(
    barrierX: number,
    slitCount: 1 | 2,
    slitWidth = 7,
    slitSeparation = 26,
    thickness = 3
  ): void {
    const { nx, ny } = this;
    const bx = clamp(Math.round(barrierX), 8, nx - 8);
    const cy = Math.round(ny * 0.5);
    const halfW = slitWidth * 0.5;
    const halfSep = slitSeparation * 0.5;

    for (let y = 1; y < ny - 1; y++) {
      const inSlit =
        slitCount === 1
          ? Math.abs(y - cy) <= halfW
          : Math.abs(y - (cy - halfSep)) <= halfW ||
            Math.abs(y - (cy + halfSep)) <= halfW;

      for (let dx = -Math.floor(thickness / 2); dx <= Math.floor(thickness / 2); dx++) {
        this.setWallCell(bx + dx, y, !inSlit);
      }
    }
  }

  /**
   * Injects a smooth Gaussian displacement pulse (e.g., on mouse click/drag).
   */
  injectPulse(cx: number, cy: number, amplitude = 1.2, sigma = 2.8): void {
    const { nx, ny, wall, uCurr, uPrev } = this;
    const r = Math.ceil(sigma * 3);
    const inv2Sig2 = 1 / (2 * sigma * sigma);

    const ix = Math.round(cx);
    const iy = Math.round(cy);

    for (let dy = -r; dy <= r; dy++) {
      const y = iy + dy;
      if (y <= 1 || y >= ny - 2) continue;
      for (let dx = -r; dx <= r; dx++) {
        const x = ix + dx;
        if (x <= 1 || x >= nx - 2) continue;
        const idx = y * nx + x;
        if (wall[idx]) continue;
        const g = amplitude * Math.exp(-(dx * dx + dy * dy) * inv2Sig2);
        uCurr[idx] = clamp(uCurr[idx] + g, -2.5, 2.5);
        uPrev[idx] = clamp(uPrev[idx] + g * 0.85, -2.5, 2.5);
      }
    }
  }

  step(substeps = 1): boolean {
    if (!this.isStable) return false;
    const { nx, ny, wall, sponge } = this;
    const cfl = this.cflValue;
    const cfl2 = cfl * cfl;
    const murCoeff = (cfl - 1) / (cfl + 1);
    const bulkDamp = clamp(this.params.damping * this.dtEffective, 0, 0.25);
    const useAbsorb = this.params.absorbingBoundary;
    const omegaSrc = 2 * Math.PI * this.params.sourceFrequencyHz;

    for (let s = 0; s < substeps; s++) {
      const prev = this.uPrev;
      const curr = this.uCurr;
      const next = this.uNext;

      // Interior 2nd-order central difference update
      for (let y = 1; y < ny - 1; y++) {
        const row = y * nx;
        for (let x = 1; x < nx - 1; x++) {
          const idx = row + x;
          if (wall[idx]) {
            next[idx] = 0;
            continue;
          }

          const uc = curr[idx];
          const up = prev[idx];
          const lap =
            curr[idx - 1] + curr[idx + 1] + curr[idx - nx] + curr[idx + nx] - 4 * uc;

          const damp = useAbsorb ? bulkDamp + sponge[idx] : bulkDamp;
          // Implicit velocity damping: (uNext - uPrev)/(2*dt)
          const invDen = 1 / (1 + 0.5 * damp);
          next[idx] =
            invDen * (2 * uc - up * (1 - 0.5 * damp) + cfl2 * lap);
        }
      }

      // Outer domain boundaries: 1st-order Mur Absorbing BC or Fixed Reflective Wall (u=0)
      if (useAbsorb) {
        for (let x = 1; x < nx - 1; x++) {
          // Top edge y=0
          next[x] = curr[nx + x] + murCoeff * (next[nx + x] - curr[x]);
          // Bottom edge y=ny-1
          const b = (ny - 1) * nx + x;
          const bIn = (ny - 2) * nx + x;
          next[b] = curr[bIn] + murCoeff * (next[bIn] - curr[b]);
        }
        for (let y = 1; y < ny - 1; y++) {
          // Left edge x=0
          const l = y * nx;
          next[l] = curr[l + 1] + murCoeff * (next[l + 1] - curr[l]);
          // Right edge x=nx-1
          const r = y * nx + (nx - 1);
          next[r] = curr[r - 1] + murCoeff * (next[r - 1] - curr[r]);
        }
        next[0] = 0;
        next[nx - 1] = 0;
        next[(ny - 1) * nx] = 0;
        next[ny * nx - 1] = 0;
      } else {
        for (let x = 0; x < nx; x++) {
          next[x] = 0;
          next[(ny - 1) * nx + x] = 0;
        }
        for (let y = 0; y < ny; y++) {
          next[y * nx] = 0;
          next[y * nx + (nx - 1)] = 0;
        }
      }

      this.stepCount++;
      this.simTimeSec += this.dtEffective;

      // Apply transparent soft harmonic sources (avoids Fabry-Perot reflection buildup between emitter & slit walls)
      if (this.params.sourceEnabled && this.sources.length > 0) {
        const ramp = Math.min(1, this.simTimeSec / 0.15);
        for (const src of this.sources) {
          const val =
            ramp *
            src.amplitude *
            Math.sin(omegaSrc * this.simTimeSec + (src.phaseOffsetRad ?? 0));
          const sx = clamp(Math.round(src.x), 2, nx - 3);
          if (src.type === 'point') {
            const sy = clamp(Math.round(src.y0), 2, ny - 3);
            const idx = sy * nx + sx;
            if (!wall[idx]) next[idx] += 0.85 * val;
          } else {
            const yStart = clamp(Math.round(src.y0), 2, ny - 3);
            const yEnd = clamp(Math.round(src.y1 ?? src.y0), 2, ny - 3);
            for (let y = yStart; y <= yEnd; y++) {
              const idx = y * nx + sx;
              if (!wall[idx]) {
                // Smooth edge taper to avoid hard line-end diffraction artifacts
                const edgeDist = Math.min(y - yStart, yEnd - y);
                const taper = Math.min(1, edgeDist / 8);
                next[idx] += 0.16 * val * taper;
              }
            }
          }
        }
      }

      // Rotate buffers: prev <- curr <- next
      this.uPrev = curr;
      this.uCurr = next;
      this.uNext = prev;
    }

    // Check max amplitude & stability
    let maxA = 0;
    const curr = this.uCurr;
    for (let i = 0; i < this.size; i++) {
      const a = Math.abs(curr[i]);
      if (!Number.isFinite(a) || a > 50) {
        this.isStable = false;
        return false;
      }
      if (a > maxA) maxA = a;
    }
    this.maxAmplitude = maxA;
    return true;
  }

  getDiagnostics(): WaveDiagnostics {
    const wavelength =
      this.params.sourceFrequencyHz > 0
        ? this.params.waveSpeed / this.params.sourceFrequencyHz
        : 0;
    return {
      step: this.stepCount,
      simTimeSec: this.simTimeSec,
      dxMeters: this.dxMeters,
      dtEffective: this.dtEffective,
      dtMaxSafe: this.dtMaxSafe,
      cflValue: this.cflValue,
      cflLimit: WAVE_CFL_LIMIT,
      cflClamped: this.cflClamped,
      maxAmplitude: this.maxAmplitude,
      wavelengthMeters: wavelength,
      isStable: this.isStable,
    };
  }
}
