import type { LbmSolver } from './lbmSolver';

export type ObstacleShape = 'cylinder' | 'square' | 'airfoil' | 'custom';

export interface ObstacleConfig {
  shape: ObstacleShape;
  angleOfAttackDeg: number; // used for airfoil (-20..25 deg)
}

function getSharedGeometry(nx: number, ny: number) {
  return {
    cx: Math.round(nx * 0.24),
    // Slight 0.35-cell vertical offset breaks exact numerical symmetry to trigger natural vortex shedding
    cy: ny * 0.5 + 0.35,
    cylRadius: Math.max(4, ny * 0.085),
    sqHalf: Math.max(4, ny * 0.075),
    chord: Math.max(18, ny * 0.36),
    pivotX: nx * 0.27,
    pivotY: ny * 0.5,
  };
}

function naca0012HalfThickness(xc: number): number {
  return (
    5 *
    0.12 *
    (0.2969 * Math.sqrt(xc) -
      0.126 * xc -
      0.3516 * xc * xc +
      0.2843 * xc * xc * xc -
      0.1015 * xc * xc * xc * xc)
  );
}

/**
 * Populates the solver's solid mask with a standard aerodynamic obstacle and
 * returns the characteristic length L in lattice units (for Re = U*L/nu).
 */
export function applyObstacleShape(solver: LbmSolver, config: ObstacleConfig): number {
  const { nx, ny, solid } = solver;
  solid.fill(0);

  const g = getSharedGeometry(nx, ny);

  if (config.shape === 'cylinder') {
    const r2 = g.cylRadius * g.cylRadius;
    for (let y = 2; y < ny - 2; y++) {
      for (let x = 2; x < nx - 2; x++) {
        const dx = x - g.cx;
        const dy = y - g.cy;
        if (dx * dx + dy * dy <= r2) {
          solid[y * nx + x] = 1;
        }
      }
    }
    return 2 * g.cylRadius;
  }

  if (config.shape === 'square') {
    for (let y = 2; y < ny - 2; y++) {
      for (let x = 2; x < nx - 2; x++) {
        if (Math.abs(x - g.cx) <= g.sqHalf && Math.abs(y - g.cy) <= g.sqHalf) {
          solid[y * nx + x] = 1;
        }
      }
    }
    return 2 * g.sqHalf;
  }

  if (config.shape === 'airfoil') {
    // NACA 0012 symmetric airfoil rotated by angle of attack (positive = nose up, leading edge at left)
    const rad = (config.angleOfAttackDeg * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);

    for (let y = 2; y < ny - 2; y++) {
      for (let x = 2; x < nx - 2; x++) {
        const dx = x - g.pivotX;
        const dy = -(y - g.pivotY); // math-up y
        const xr = dx * cosA - dy * sinA;
        const yr = dx * sinA + dy * cosA;

        const xc = xr / g.chord + 0.25;
        if (xc >= 0 && xc <= 1) {
          const yt = naca0012HalfThickness(xc) * g.chord;
          if (Math.abs(yr) <= Math.max(yt, 0.55)) {
            solid[y * nx + x] = 1;
          }
        }
      }
    }
    return g.chord;
  }

  // 'custom': empty tunnel ready for user brush drawing
  return ny * 0.16;
}

/**
 * Draws a crisp, anti-aliased high-resolution vector obstacle onto the dedicated
 * display-resolution obstacle layer canvas so obstacles never appear pixelated.
 */
export function renderObstacleShapeToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  nx: number,
  ny: number,
  config: ObstacleConfig
): void {
  ctx.clearRect(0, 0, width, height);
  if (config.shape === 'custom') return;

  const scaleX = width / nx;
  const scaleY = height / ny;
  const g = getSharedGeometry(nx, ny);

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (config.shape === 'cylinder') {
    const px = (g.cx + 0.5) * scaleX;
    const py = (g.cy + 0.5) * scaleY;
    const pr = (g.cylRadius + 0.25) * scaleX;

    const grad = ctx.createRadialGradient(
      px - pr * 0.28,
      py - pr * 0.28,
      pr * 0.1,
      px,
      py,
      pr
    );
    grad.addColorStop(0, '#64748b');
    grad.addColorStop(0.55, '#334155');
    grad.addColorStop(1, '#1e293b');

    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();
  } else if (config.shape === 'square') {
    const px = (g.cx + 0.5) * scaleX;
    const py = (g.cy + 0.5) * scaleY;
    const halfPx = (g.sqHalf + 0.25) * scaleX;
    const halfPy = (g.sqHalf + 0.25) * scaleY;

    const grad = ctx.createLinearGradient(
      px - halfPx,
      py - halfPy,
      px + halfPx,
      py + halfPy
    );
    grad.addColorStop(0, '#64748b');
    grad.addColorStop(0.5, '#334155');
    grad.addColorStop(1, '#1e293b');

    ctx.beginPath();
    ctx.rect(px - halfPx, py - halfPy, halfPx * 2, halfPy * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();
  } else if (config.shape === 'airfoil') {
    const px = (g.pivotX + 0.5) * scaleX;
    const py = (g.pivotY + 0.5) * scaleY;
    const chordPx = g.chord * scaleX;
    const rad = (config.angleOfAttackDeg * Math.PI) / 180;

    // Cosine-clustered surface sampling for razor-sharp leading-edge curvature
    const samples = 90;
    ctx.translate(px, py);
    // Screen y points downward, so positive angle of attack (nose up) rotates counter-clockwise (+rad in canvas is CW -> use -rad? Wait:
    // leading edge is at -0.25*chord (left); rotating nose UP means left tip moves to smaller y (-y), which is CLOCKWISE (+rad)!)
    ctx.rotate(rad);

    const grad = ctx.createLinearGradient(0, -chordPx * 0.12, 0, chordPx * 0.12);
    grad.addColorStop(0, '#64748b');
    grad.addColorStop(0.55, '#334155');
    grad.addColorStop(1, '#1e293b');

    ctx.beginPath();
    // Upper surface: trailing edge (xc=1) -> leading edge (xc=0)
    for (let i = 0; i <= samples; i++) {
      const beta = (i / samples) * Math.PI;
      const xc = 0.5 * (1 + Math.cos(beta)); // 1 -> 0
      const yt = naca0012HalfThickness(xc) * chordPx;
      const lx = (xc - 0.25) * chordPx;
      const ly = -yt;
      if (i === 0) ctx.moveTo(lx, ly);
      else ctx.lineTo(lx, ly);
    }
    // Lower surface: leading edge (xc=0) -> trailing edge (xc=1)
    for (let i = 1; i <= samples; i++) {
      const beta = (i / samples) * Math.PI;
      const xc = 0.5 * (1 - Math.cos(beta)); // 0 -> 1
      const yt = naca0012HalfThickness(xc) * chordPx;
      const lx = (xc - 0.25) * chordPx;
      const ly = yt;
      ctx.lineTo(lx, ly);
    }
    ctx.closePath();

    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Paints or erases a smooth anti-aliased brush stroke onto the high-resolution
 * obstacle canvas matching the LBM lattice brush stroke.
 */
export function renderBrushStrokeToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  nx: number,
  ny: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  isSolid: boolean
): void {
  const scaleX = width / nx;
  const scaleY = height / ny;
  const px0 = x0 * scaleX;
  const py0 = y0 * scaleY;
  const px1 = x1 * scaleX;
  const py1 = y1 * scaleY;
  const diameterPx = Math.max(2, (radius + 0.25) * 2 * scaleX);

  ctx.save();
  // Clip inside domain boundary margin so brush never draws on inlet/outlet walls
  ctx.beginPath();
  ctx.rect(scaleX * 1.5, scaleY * 1.5, width - scaleX * 3, height - scaleY * 3);
  ctx.clip();

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (isSolid) {
    ctx.globalCompositeOperation = 'source-over';
    // Outer crisp rim + inner slate body
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = diameterPx + 2.5;
    ctx.beginPath();
    ctx.moveTo(px0, py0);
    ctx.lineTo(px1, py1);
    ctx.stroke();

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = Math.max(1, diameterPx - 1.5);
    ctx.beginPath();
    ctx.moveTo(px0, py0);
    ctx.lineTo(px1, py1);
    ctx.stroke();
  } else {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.lineWidth = diameterPx + 4;
    ctx.beginPath();
    ctx.moveTo(px0, py0);
    ctx.lineTo(px1, py1);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Paints or erases a smooth brush stroke segment in lattice coordinates.
 */
export function stampBrushStroke(
  solver: LbmSolver,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  isSolid: boolean
): void {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist * 1.5));
  const r2 = radius * radius;
  const rCeil = Math.ceil(radius);

  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const cx = x0 + (x1 - x0) * t;
    const cy = y0 + (y1 - y0) * t;
    const ix = Math.round(cx);
    const iy = Math.round(cy);

    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        if (dx * dx + dy * dy <= r2) {
          solver.setSolidCell(ix + dx, iy + dy, isSolid);
        }
      }
    }
  }
}
