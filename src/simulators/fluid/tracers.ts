import type { LbmSolver } from './lbmSolver';

export type OverlayMode = 'none' | 'tracers' | 'streamlines';

/**
 * Lightweight RK2-advected Lagrangian tracer particle system (Float32Array).
 */
export class TracerSystem {
  readonly count: number;
  private x: Float32Array;
  private y: Float32Array;
  private px: Float32Array;
  private py: Float32Array;
  private life: Float32Array;

  constructor(count = 460) {
    this.count = count;
    this.x = new Float32Array(count);
    this.y = new Float32Array(count);
    this.px = new Float32Array(count);
    this.py = new Float32Array(count);
    this.life = new Float32Array(count);
  }

  reset(nx: number, ny: number): void {
    for (let i = 0; i < this.count; i++) {
      const rx = Math.random() * (nx - 2) + 1;
      const ry = Math.random() * (ny - 4) + 2;
      this.x[i] = rx;
      this.y[i] = ry;
      this.px[i] = rx;
      this.py[i] = ry;
      this.life[i] = Math.random() * 140 + 40;
    }
  }

  private respawnAtInlet(i: number, ny: number): void {
    const rx = 1.5 + Math.random() * 4;
    const ry = 2 + Math.random() * (ny - 4);
    this.x[i] = rx;
    this.y[i] = ry;
    this.px[i] = rx;
    this.py[i] = ry;
    this.life[i] = 160 + Math.random() * 120;
  }

  update(solver: LbmSolver, advectDt = 4.5): void {
    const { nx, ny, solid } = solver;
    for (let i = 0; i < this.count; i++) {
      const x0 = this.x[i];
      const y0 = this.y[i];
      this.px[i] = x0;
      this.py[i] = y0;

      // RK2 midpoint integration
      const [vx1, vy1] = solver.sampleVelocity(x0, y0);
      const xm = x0 + 0.5 * advectDt * vx1;
      const ym = y0 + 0.5 * advectDt * vy1;
      const [vx2, vy2] = solver.sampleVelocity(xm, ym);

      const x1 = x0 + advectDt * vx2;
      const y1 = y0 + advectDt * vy2;

      this.life[i] -= 1;

      const ix = Math.round(x1);
      const iy = Math.round(y1);
      const outOfBounds = x1 >= nx - 2 || x1 <= 0.5 || y1 <= 1 || y1 >= ny - 2;
      const hitSolid = !outOfBounds && solid[iy * nx + ix] === 1;
      const stalled = vx2 * vx2 + vy2 * vy2 < 1e-7;

      if (outOfBounds || hitSolid || stalled || this.life[i] <= 0) {
        this.respawnAtInlet(i, ny);
      } else {
        this.x[i] = x1;
        this.y[i] = y1;
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D, scaleX: number, scaleY: number): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.72)';
    ctx.fillStyle = 'rgba(224, 242, 254, 0.9)';
    ctx.lineWidth = 1.35;
    ctx.lineCap = 'round';

    ctx.beginPath();
    for (let i = 0; i < this.count; i++) {
      const x0 = this.px[i] * scaleX;
      const y0 = this.py[i] * scaleY;
      const x1 = this.x[i] * scaleX;
      const y1 = this.y[i] * scaleY;
      if (Math.abs(x1 - x0) < 35 && Math.abs(y1 - y0) < 35) {
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
      }
    }
    ctx.stroke();

    for (let i = 0; i < this.count; i++) {
      ctx.fillRect(this.x[i] * scaleX - 0.9, this.y[i] * scaleY - 0.9, 1.8, 1.8);
    }
    ctx.restore();
  }
}

/**
 * Integrates and draws instantaneous streamlines seeded along the inlet.
 */
export function drawStreamlines(
  ctx: CanvasRenderingContext2D,
  solver: LbmSolver,
  scaleX: number,
  scaleY: number,
  lineCount = 17
): void {
  const { nx, ny, solid } = solver;
  const maxSteps = Math.round(nx * 1.45);
  const stepLen = 0.85; // lattice units per integration step

  ctx.save();
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.62)';
  ctx.lineWidth = 1.15;
  ctx.lineJoin = 'round';

  for (let s = 0; s < lineCount; s++) {
    let x = 2.0;
    let y = ((s + 0.5) / lineCount) * (ny - 4) + 2;

    ctx.beginPath();
    ctx.moveTo(x * scaleX, y * scaleY);

    for (let k = 0; k < maxSteps; k++) {
      const [vx1, vy1] = solver.sampleVelocity(x, y);
      const m1 = Math.hypot(vx1, vy1);
      if (m1 < 1e-5) break;

      const xm = x + 0.5 * stepLen * (vx1 / m1);
      const ym = y + 0.5 * stepLen * (vy1 / m1);
      const [vx2, vy2] = solver.sampleVelocity(xm, ym);
      const m2 = Math.hypot(vx2, vy2);
      if (m2 < 1e-5) break;

      x += stepLen * (vx2 / m2);
      y += stepLen * (vy2 / m2);

      if (x >= nx - 1.5 || x < 1 || y <= 1 || y >= ny - 1.5) break;
      if (solid[Math.round(y) * nx + Math.round(x)]) break;

      ctx.lineTo(x * scaleX, y * scaleY);
    }

    ctx.stroke();
  }

  ctx.restore();
}
