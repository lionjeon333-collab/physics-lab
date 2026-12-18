import { clamp } from '../../utils/format';

export const TAU_MIN = 0.528;
export const TAU_MAX = 2.0;
export const TUNNEL_HEIGHT_M = 0.2; // 0.20 m wind tunnel test section height

// D2Q9 weights
const W0 = 4 / 9;
const W1 = 1 / 9;
const W2 = 1 / 36;

export interface LbmParams {
  reynolds: number; // dimensionless Re (20..300)
  uInPhys: number; // physical inlet speed in m/s (0.2..3.0)
  charLengthLat: number; // characteristic obstacle length in lattice units
}

export interface LbmDiagnostics {
  step: number;
  simTimeSec: number;
  tau: number;
  tauRaw: number;
  tauClamped: boolean;
  uLb: number;
  machLb: number;
  effectiveRe: number;
  dxMeters: number;
  dtSeconds: number;
  charLengthMeters: number;
  maxSpeedPhys: number;
  maxVorticityPhys: number;
  meanDensity: number;
  isStable: boolean;
}

/**
 * Pure TypeScript D2Q9 BGK Lattice Boltzmann Method (LBM) 2D fluid solver.
 * Uses Structure-of-Arrays (SoA) Float32Arrays for zero-GC 60 FPS execution.
 *
 * Discrete velocities:
 *  0: ( 0,  0)
 *  1: (+1,  0)   2: ( 0, +1)   3: (-1,  0)   4: ( 0, -1)
 *  5: (+1, +1)   6: (-1, +1)   7: (-1, -1)   8: (+1, -1)
 */
export class LbmSolver {
  readonly nx: number;
  readonly ny: number;
  readonly size: number;

  // Ping-pong distribution buffers (SoA)
  private f0: Float32Array;
  private f1: Float32Array;
  private f2: Float32Array;
  private f3: Float32Array;
  private f4: Float32Array;
  private f5: Float32Array;
  private f6: Float32Array;
  private f7: Float32Array;
  private f8: Float32Array;

  private g0: Float32Array;
  private g1: Float32Array;
  private g2: Float32Array;
  private g3: Float32Array;
  private g4: Float32Array;
  private g5: Float32Array;
  private g6: Float32Array;
  private g7: Float32Array;
  private g8: Float32Array;

  // Macroscopic fields & obstacle mask
  readonly rho: Float32Array;
  readonly ux: Float32Array;
  readonly uy: Float32Array;
  readonly speed: Float32Array;
  readonly curl: Float32Array;
  readonly solid: Uint8Array;

  private params: LbmParams;
  private tau = 0.56;
  private tauRaw = 0.56;
  private tauClamped = false;
  private omega = 1 / 0.56;
  private uLb = 0.08;
  private effectiveRe = 120;
  private dxMeters: number;
  private dtSeconds = 1e-4;

  private stepCount = 0;
  private simTimeSec = 0;
  private isStable = true;
  private maxSpeedLb = 0;
  private maxCurlLb = 0;
  private meanDensity = 1.0;

  constructor(nx: number, ny: number, params: LbmParams) {
    this.nx = nx;
    this.ny = ny;
    this.size = nx * ny;
    this.dxMeters = TUNNEL_HEIGHT_M / ny;
    this.params = { ...params };

    this.f0 = new Float32Array(this.size);
    this.f1 = new Float32Array(this.size);
    this.f2 = new Float32Array(this.size);
    this.f3 = new Float32Array(this.size);
    this.f4 = new Float32Array(this.size);
    this.f5 = new Float32Array(this.size);
    this.f6 = new Float32Array(this.size);
    this.f7 = new Float32Array(this.size);
    this.f8 = new Float32Array(this.size);

    this.g0 = new Float32Array(this.size);
    this.g1 = new Float32Array(this.size);
    this.g2 = new Float32Array(this.size);
    this.g3 = new Float32Array(this.size);
    this.g4 = new Float32Array(this.size);
    this.g5 = new Float32Array(this.size);
    this.g6 = new Float32Array(this.size);
    this.g7 = new Float32Array(this.size);
    this.g8 = new Float32Array(this.size);

    this.rho = new Float32Array(this.size);
    this.ux = new Float32Array(this.size);
    this.uy = new Float32Array(this.size);
    this.speed = new Float32Array(this.size);
    this.curl = new Float32Array(this.size);
    this.solid = new Uint8Array(this.size);

    this.updateParams(params);
    this.resetFlow();
  }

  updateParams(next: Partial<LbmParams>): void {
    this.params = { ...this.params, ...next };
    const re = clamp(this.params.reynolds, 5, 1000);
    const uPhys = clamp(this.params.uInPhys, 0.1, 10.0);
    const charL = Math.max(4, this.params.charLengthLat);

    // Map physical inlet speed into safe incompressible lattice speed [0.065, 0.115]
    const uLb = clamp(0.065 + ((uPhys - 0.2) / 2.8) * 0.05, 0.065, 0.115);
    const nuLbRaw = (uLb * charL) / re;
    const tauRaw = 3 * nuLbRaw + 0.5;
    const tau = clamp(tauRaw, TAU_MIN, TAU_MAX);

    this.uLb = uLb;
    this.tauRaw = tauRaw;
    this.tau = tau;
    this.tauClamped = Math.abs(tau - tauRaw) > 1e-6;
    this.omega = 1 / tau;

    const nuEff = (tau - 0.5) / 3;
    this.effectiveRe = (uLb * charL) / Math.max(nuEff, 1e-6);
    this.dtSeconds = this.dxMeters * (uLb / uPhys);
  }

  getParams(): LbmParams {
    return { ...this.params };
  }

  getSpeedScalePhys(): number {
    return this.params.uInPhys / this.uLb;
  }

  getVorticityScalePhys(): number {
    return 1 / Math.max(this.dtSeconds, 1e-9);
  }

  getLatticeVelocity(): number {
    return this.uLb;
  }

  private setCellEquilibrium(idx: number, rho: number, ux: number, uy: number): void {
    const u2 = 1.5 * (ux * ux + uy * uy);
    const eu1 = 3 * ux;
    const eu2 = 3 * uy;
    const eu5 = 3 * (ux + uy);
    const eu6 = 3 * (-ux + uy);

    const f0 = W0 * rho * (1 - u2);
    const f1 = W1 * rho * (1 + eu1 + 0.5 * eu1 * eu1 - u2);
    const f2 = W1 * rho * (1 + eu2 + 0.5 * eu2 * eu2 - u2);
    const f3 = W1 * rho * (1 - eu1 + 0.5 * eu1 * eu1 - u2);
    const f4 = W1 * rho * (1 - eu2 + 0.5 * eu2 * eu2 - u2);
    const f5 = W2 * rho * (1 + eu5 + 0.5 * eu5 * eu5 - u2);
    const f6 = W2 * rho * (1 + eu6 + 0.5 * eu6 * eu6 - u2);
    const f7 = W2 * rho * (1 - eu5 + 0.5 * eu5 * eu5 - u2);
    const f8 = W2 * rho * (1 - eu6 + 0.5 * eu6 * eu6 - u2);

    this.f0[idx] = f0;
    this.f1[idx] = f1;
    this.f2[idx] = f2;
    this.f3[idx] = f3;
    this.f4[idx] = f4;
    this.f5[idx] = f5;
    this.f6[idx] = f6;
    this.f7[idx] = f7;
    this.f8[idx] = f8;

    this.rho[idx] = rho;
    this.ux[idx] = ux;
    this.uy[idx] = uy;
    this.speed[idx] = Math.hypot(ux, uy);
  }

  /**
   * Resets fluid field to uniform freestream flow (keeping current obstacle mask).
   */
  resetFlow(): void {
    const { nx, ny, uLb, solid } = this;
    for (let y = 0; y < ny; y++) {
      // Gentle physical freestream perturbation to naturally break exact numerical symmetry
      const yNorm = (y / ny - 0.5) * Math.PI * 2;
      for (let x = 0; x < nx; x++) {
        const idx = y * nx + x;
        if (solid[idx]) {
          this.setCellEquilibrium(idx, 1.0, 0, 0);
          this.curl[idx] = 0;
        } else {
          const wakePerturb =
            x > nx * 0.25 && x < nx * 0.42
              ? 0.025 * uLb * Math.sin(yNorm) * Math.exp(-Math.abs(y / ny - 0.5) * 5)
              : 0;
          this.setCellEquilibrium(idx, 1.0, uLb, wakePerturb);
          this.curl[idx] = 0;
        }
      }
    }
    this.stepCount = 0;
    this.simTimeSec = 0;
    this.isStable = true;
    this.maxSpeedLb = uLb;
    this.maxCurlLb = 0;
    this.meanDensity = 1.0;
  }

  /**
   * Safely sets a cell solid/fluid dynamically (e.g. via mouse brush).
   * Keeps domain boundaries (x=0, x=nx-1, y=0, y=ny-1) fluid so BCs stay valid.
   */
  setSolidCell(x: number, y: number, isSolid: boolean): void {
    if (x <= 1 || x >= this.nx - 2 || y <= 1 || y >= this.ny - 2) return;
    const idx = y * this.nx + x;
    const prev = this.solid[idx] === 1;
    if (prev === isSolid) return;

    if (isSolid) {
      this.solid[idx] = 1;
      this.setCellEquilibrium(idx, 1.0, 0, 0);
      this.curl[idx] = 0;
    } else {
      this.solid[idx] = 0;
      // Initialize newly exposed fluid cell from average of fluid neighbors
      let count = 0;
      let sumRho = 0;
      let sumUx = 0;
      let sumUy = 0;
      const neighbors = [idx - 1, idx + 1, idx - this.nx, idx + this.nx];
      for (let k = 0; k < 4; k++) {
        const nIdx = neighbors[k];
        if (!this.solid[nIdx]) {
          sumRho += this.rho[nIdx];
          sumUx += this.ux[nIdx];
          sumUy += this.uy[nIdx];
          count++;
        }
      }
      if (count > 0) {
        this.setCellEquilibrium(idx, sumRho / count, sumUx / count, sumUy / count);
      } else {
        this.setCellEquilibrium(idx, 1.0, this.uLb * 0.5, 0);
      }
    }
  }

  clearObstacles(): void {
    for (let y = 1; y < this.ny - 1; y++) {
      for (let x = 1; x < this.nx - 1; x++) {
        if (this.solid[y * this.nx + x]) {
          this.setSolidCell(x, y, false);
        }
      }
    }
  }

  /**
   * Advances the simulation by `substeps` LBM iterations.
   * Returns false if numerical instability (NaN/Inf) was detected.
   */
  step(substeps = 1): boolean {
    if (!this.isStable) return false;

    for (let s = 0; s < substeps; s++) {
      this.stepOnce();
      if (!this.isStable) return false;
    }

    this.computeCurlAndStats();
    return this.isStable;
  }

  private stepOnce(): void {
    const { nx, ny, omega, uLb, solid } = this;
    const oneMinusOmega = 1 - omega;

    const f0 = this.f0;
    const f1 = this.f1;
    const f2 = this.f2;
    const f3 = this.f3;
    const f4 = this.f4;
    const f5 = this.f5;
    const f6 = this.f6;
    const f7 = this.f7;
    const f8 = this.f8;

    const g0 = this.g0;
    const g1 = this.g1;
    const g2 = this.g2;
    const g3 = this.g3;
    const g4 = this.g4;
    const g5 = this.g5;
    const g6 = this.g6;
    const g7 = this.g7;
    const g8 = this.g8;

    const rhoArr = this.rho;
    const uxArr = this.ux;
    const uyArr = this.uy;
    const speedArr = this.speed;

    // 1. Collision + Push Streaming with Half-Way Bounce-Back (obstacles) & Specular Free-Slip (top/bottom)
    for (let y = 0; y < ny; y++) {
      const row = y * nx;
      const yUp = y - 1;
      const yDown = y + 1;
      const rowUp = yUp * nx;
      const rowDown = yDown * nx;

      for (let x = 0; x < nx; x++) {
        const idx = row + x;
        if (solid[idx]) {
          rhoArr[idx] = 1.0;
          uxArr[idx] = 0;
          uyArr[idx] = 0;
          speedArr[idx] = 0;
          continue;
        }

        const c0 = f0[idx];
        const c1 = f1[idx];
        const c2 = f2[idx];
        const c3 = f3[idx];
        const c4 = f4[idx];
        const c5 = f5[idx];
        const c6 = f6[idx];
        const c7 = f7[idx];
        const c8 = f8[idx];

        const rho = c0 + c1 + c2 + c3 + c4 + c5 + c6 + c7 + c8;
        if (!(rho > 0.1 && rho < 5.0)) {
          this.isStable = false;
          return;
        }

        const invRho = 1 / rho;
        let ux = (c1 - c3 + c5 - c6 - c7 + c8) * invRho;
        let uy = (c2 - c4 + c5 + c6 - c7 - c8) * invRho;

        // Soft acoustic speed guard if user rapidly draws walls across flow
        const uSq = ux * ux + uy * uy;
        if (uSq > 0.1225) {
          // |u| > 0.35
          const scale = 0.35 / Math.sqrt(uSq);
          ux *= scale;
          uy *= scale;
        }

        rhoArr[idx] = rho;
        uxArr[idx] = ux;
        uyArr[idx] = uy;

        const u2 = 1.5 * (ux * ux + uy * uy);
        const eu1 = 3 * ux;
        const eu2 = 3 * uy;
        const eu5 = 3 * (ux + uy);
        const eu6 = 3 * (-ux + uy);

        // Post-collision populations (BGK)
        const p0 = oneMinusOmega * c0 + omega * (W0 * rho * (1 - u2));
        const p1 = oneMinusOmega * c1 + omega * (W1 * rho * (1 + eu1 + 0.5 * eu1 * eu1 - u2));
        const p2 = oneMinusOmega * c2 + omega * (W1 * rho * (1 + eu2 + 0.5 * eu2 * eu2 - u2));
        const p3 = oneMinusOmega * c3 + omega * (W1 * rho * (1 - eu1 + 0.5 * eu1 * eu1 - u2));
        const p4 = oneMinusOmega * c4 + omega * (W1 * rho * (1 - eu2 + 0.5 * eu2 * eu2 - u2));
        const p5 = oneMinusOmega * c5 + omega * (W2 * rho * (1 + eu5 + 0.5 * eu5 * eu5 - u2));
        const p6 = oneMinusOmega * c6 + omega * (W2 * rho * (1 + eu6 + 0.5 * eu6 * eu6 - u2));
        const p7 = oneMinusOmega * c7 + omega * (W2 * rho * (1 - eu5 + 0.5 * eu5 * eu5 - u2));
        const p8 = oneMinusOmega * c8 + omega * (W2 * rho * (1 - eu6 + 0.5 * eu6 * eu6 - u2));

        // Direction 0: stay
        g0[idx] = p0;

        // Direction 1: (+1, 0)
        if (x + 1 < nx) {
          const nIdx = idx + 1;
          if (solid[nIdx]) g3[idx] = p1;
          else g1[nIdx] = p1;
        }

        // Direction 3: (-1, 0)
        if (x - 1 >= 0) {
          const nIdx = idx - 1;
          if (solid[nIdx]) g1[idx] = p3;
          else g3[nIdx] = p3;
        }

        // Direction 2: (0, +1) -> bottom wall free-slip specular reflection
        if (yDown < ny) {
          const nIdx = rowDown + x;
          if (solid[nIdx]) g4[idx] = p2;
          else g2[nIdx] = p2;
        } else {
          g4[idx] = p2;
        }

        // Direction 4: (0, -1) -> top wall free-slip specular reflection
        if (yUp >= 0) {
          const nIdx = rowUp + x;
          if (solid[nIdx]) g2[idx] = p4;
          else g4[nIdx] = p4;
        } else {
          g2[idx] = p4;
        }

        // Direction 5: (+1, +1)
        if (x + 1 < nx) {
          if (yDown < ny) {
            const nIdx = rowDown + x + 1;
            if (solid[nIdx]) g7[idx] = p5;
            else g5[nIdx] = p5;
          } else {
            // Specular reflection off bottom wall: (+1,+1) -> (+1,-1) = dir 8
            g8[row + x + 1] = p5;
          }
        }

        // Direction 6: (-1, +1)
        if (x - 1 >= 0) {
          if (yDown < ny) {
            const nIdx = rowDown + x - 1;
            if (solid[nIdx]) g8[idx] = p6;
            else g6[nIdx] = p6;
          } else {
            // Specular reflection off bottom wall: (-1,+1) -> (-1,-1) = dir 7
            g7[row + x - 1] = p6;
          }
        }

        // Direction 7: (-1, -1)
        if (x - 1 >= 0) {
          if (yUp >= 0) {
            const nIdx = rowUp + x - 1;
            if (solid[nIdx]) g5[idx] = p7;
            else g7[nIdx] = p7;
          } else {
            // Specular reflection off top wall: (-1,-1) -> (-1,+1) = dir 6
            g6[row + x - 1] = p7;
          }
        }

        // Direction 8: (+1, -1)
        if (x + 1 < nx) {
          if (yUp >= 0) {
            const nIdx = rowUp + x + 1;
            if (solid[nIdx]) g6[idx] = p8;
            else g8[nIdx] = p8;
          } else {
            // Specular reflection off top wall: (+1,-1) -> (+1,+1) = dir 5
            g5[row + x + 1] = p8;
          }
        }
      }
    }

    // 2. Left Inlet (x = 0): Non-reflecting Equilibrium Velocity Inlet (rho = 1, ux = uLb, uy = 0)
    // Absorbs upstream startup acoustic waves and eliminates Zou-He checkerboard modes at low tau.
    for (let y = 0; y < ny; y++) {
      const idx = y * nx;
      if (solid[idx]) continue;
      this.setPostEquilibrium(idx, 1.0, uLb, 0);
    }

    // 3. Right Outlet (x = nx - 1): Open Zero-Gradient Outflow (convective exit)
    for (let y = 0; y < ny; y++) {
      const idx = y * nx + (nx - 1);
      const prev = idx - 1;
      g3[idx] = g3[prev];
      g6[idx] = g6[prev];
      g7[idx] = g7[prev];
    }

    // Swap ping-pong buffers
    this.f0 = g0;
    this.f1 = g1;
    this.f2 = g2;
    this.f3 = g3;
    this.f4 = g4;
    this.f5 = g5;
    this.f6 = g6;
    this.f7 = g7;
    this.f8 = g8;

    this.g0 = f0;
    this.g1 = f1;
    this.g2 = f2;
    this.g3 = f3;
    this.g4 = f4;
    this.g5 = f5;
    this.g6 = f6;
    this.g7 = f7;
    this.g8 = f8;

    this.stepCount++;
    this.simTimeSec += this.dtSeconds;
  }

  private setPostEquilibrium(idx: number, rho: number, ux: number, uy: number): void {
    const u2 = 1.5 * (ux * ux + uy * uy);
    const eu1 = 3 * ux;
    const eu2 = 3 * uy;
    const eu5 = 3 * (ux + uy);
    const eu6 = 3 * (-ux + uy);

    this.g0[idx] = W0 * rho * (1 - u2);
    this.g1[idx] = W1 * rho * (1 + eu1 + 0.5 * eu1 * eu1 - u2);
    this.g2[idx] = W1 * rho * (1 + eu2 + 0.5 * eu2 * eu2 - u2);
    this.g3[idx] = W1 * rho * (1 - eu1 + 0.5 * eu1 * eu1 - u2);
    this.g4[idx] = W1 * rho * (1 - eu2 + 0.5 * eu2 * eu2 - u2);
    this.g5[idx] = W2 * rho * (1 + eu5 + 0.5 * eu5 * eu5 - u2);
    this.g6[idx] = W2 * rho * (1 + eu6 + 0.5 * eu6 * eu6 - u2);
    this.g7[idx] = W2 * rho * (1 - eu5 + 0.5 * eu5 * eu5 - u2);
    this.g8[idx] = W2 * rho * (1 - eu6 + 0.5 * eu6 * eu6 - u2);
  }

  private computeCurlAndStats(): void {
    const { nx, ny, ux, uy, rho, speed, curl, solid } = this;
    let maxSpeed = 0;
    let maxCurl = 0;
    let rhoSum = 0;
    let fluidCount = 0;

    for (let y = 0; y < ny; y++) {
      const row = y * nx;
      for (let x = 0; x < nx; x++) {
        const idx = row + x;
        if (solid[idx]) {
          speed[idx] = 0;
          curl[idx] = 0;
          continue;
        }

        const sp = Math.hypot(ux[idx], uy[idx]);
        speed[idx] = sp;
        if (sp > maxSpeed) maxSpeed = sp;
        rhoSum += rho[idx];
        fluidCount++;

        if (x > 0 && x < nx - 1 && y > 0 && y < ny - 1) {
          const duydx = 0.5 * (uy[idx + 1] - uy[idx - 1]);
          const duxdy = 0.5 * (ux[idx + nx] - ux[idx - nx]);
          const w = duydx - duxdy;
          curl[idx] = w;
          const absW = Math.abs(w);
          if (absW > maxCurl) maxCurl = absW;
        } else {
          curl[idx] = 0;
        }
      }
    }

    this.maxSpeedLb = maxSpeed;
    this.maxCurlLb = maxCurl;
    this.meanDensity = fluidCount > 0 ? rhoSum / fluidCount : 1.0;

    if (!Number.isFinite(maxSpeed) || !Number.isFinite(maxCurl) || !Number.isFinite(this.meanDensity)) {
      this.isStable = false;
    }
  }

  /**
   * Bilinear velocity sampling in lattice coordinates (used by tracers & streamlines).
   */
  sampleVelocity(x: number, y: number): [number, number] {
    const { nx, ny, ux, uy, solid } = this;
    if (x < 0 || x >= nx - 1 || y < 0 || y >= ny - 1) return [0, 0];

    const x0 = x | 0;
    const y0 = y | 0;
    const fx = x - x0;
    const fy = y - y0;

    const i00 = y0 * nx + x0;
    const i10 = i00 + 1;
    const i01 = i00 + nx;
    const i11 = i01 + 1;

    if (solid[i00] && solid[i10] && solid[i01] && solid[i11]) {
      return [0, 0];
    }

    const w00 = (1 - fx) * (1 - fy);
    const w10 = fx * (1 - fy);
    const w01 = (1 - fx) * fy;
    const w11 = fx * fy;

    const vx = w00 * ux[i00] + w10 * ux[i10] + w01 * ux[i01] + w11 * ux[i11];
    const vy = w00 * uy[i00] + w10 * uy[i10] + w01 * uy[i01] + w11 * uy[i11];
    return [vx, vy];
  }

  getDiagnostics(): LbmDiagnostics {
    const speedScale = this.getSpeedScalePhys();
    const vortScale = this.getVorticityScalePhys();
    return {
      step: this.stepCount,
      simTimeSec: this.simTimeSec,
      tau: this.tau,
      tauRaw: this.tauRaw,
      tauClamped: this.tauClamped,
      uLb: this.uLb,
      machLb: this.uLb * Math.SQRT2 * 1.22474487139, // u / (1/sqrt(3)) = sqrt(3)*u
      effectiveRe: this.effectiveRe,
      dxMeters: this.dxMeters,
      dtSeconds: this.dtSeconds,
      charLengthMeters: this.params.charLengthLat * this.dxMeters,
      maxSpeedPhys: this.maxSpeedLb * speedScale,
      maxVorticityPhys: this.maxCurlLb * vortScale,
      meanDensity: this.meanDensity,
      isStable: this.isStable,
    };
  }
}
