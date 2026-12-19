import {
  R134A_SAT_TABLE,
  WATER_SAT_TABLE,
  type SatPoint,
} from './properties';
import type { CycleSolution, DiagramPoint } from './cycleSolvers';

export type ThermoDiagramMode = 'ts' | 'ph';

export interface RenderedNodeHit {
  id: string;
  label: string;
  px: number;
  py: number;
}

interface AxisBounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  yLog: boolean;
  xLabel: string;
  yLabel: string;
}

function getBounds(solution: CycleSolution, mode: ThermoDiagramMode): AxisBounds {
  const { cycleType, loopCurve } = solution;

  if (mode === 'ts') {
    if (cycleType === 'rankine') {
      let maxT = 650;
      for (const p of loopCurve) if (p.tC > maxT - 40) maxT = p.tC + 50;
      return {
        xMin: 0,
        xMax: 9.2,
        yMin: 0,
        yMax: Math.ceil(maxT / 50) * 50,
        yLog: false,
        xLabel: '비엔트로피 s [kJ/(kg·K)]',
        yLabel: '온도 T [°C]',
      };
    }
    if (cycleType === 'refrigeration') {
      let maxT = 115;
      for (const p of loopCurve) if (p.tC > maxT - 12) maxT = p.tC + 18;
      return {
        xMin: 0.72,
        xMax: 1.92,
        yMin: -45,
        yMax: Math.ceil(maxT / 10) * 10,
        yLog: false,
        xLabel: '비엔트로피 s [kJ/(kg·K)]',
        yLabel: '온도 T [°C]',
      };
    }
    // Brayton (Air, T in K)
    let sMin = Infinity;
    let sMax = -Infinity;
    let tMin = 220;
    let tMax = 1500;
    for (const p of loopCurve) {
      if (p.s < sMin) sMin = p.s;
      if (p.s > sMax) sMax = p.s;
      if (p.tK < tMin) tMin = p.tK;
      if (p.tK > tMax) tMax = p.tK;
    }
    const sPad = Math.max(0.18, (sMax - sMin) * 0.22);
    return {
      xMin: sMin - sPad,
      xMax: sMax + sPad,
      yMin: Math.max(200, Math.floor((tMin - 80) / 50) * 50),
      yMax: Math.ceil((tMax + 140) / 100) * 100,
      yLog: false,
      xLabel: '비엔트로피 Δs [kJ/(kg·K)]',
      yLabel: '절대온도 T [K]',
    };
  }

  // P-h diagram (log pressure vertical axis)
  if (cycleType === 'rankine') {
    return {
      xMin: 0,
      xMax: 4000,
      yMin: Math.log10(3),
      yMax: Math.log10(35000),
      yLog: true,
      xLabel: '비엔탈피 h [kJ/kg]',
      yLabel: '압력 P [kPa, log]',
    };
  }
  if (cycleType === 'refrigeration') {
    return {
      xMin: 140,
      xMax: 495,
      yMin: Math.log10(50),
      yMax: Math.log10(5000),
      yLog: true,
      xLabel: '비엔탈피 h [kJ/kg]',
      yLabel: '압력 P [kPa, log]',
    };
  }
  // Brayton P-h
  let hMin = Infinity;
  let hMax = -Infinity;
  let pMax = 2500;
  for (const p of loopCurve) {
    if (p.h < hMin) hMin = p.h;
    if (p.h > hMax) hMax = p.h;
    if (p.pKpa > pMax) pMax = p.pKpa;
  }
  const hPad = Math.max(120, (hMax - hMin) * 0.16);
  return {
    xMin: Math.max(0, hMin - hPad),
    xMax: hMax + hPad,
    yMin: Math.log10(60),
    yMax: Math.log10(pMax * 1.6),
    yLog: true,
    xLabel: '비엔탈피 h [kJ/kg]',
    yLabel: '압력 P [kPa, log]',
  };
}

function formatPressureTick(pKpa: number): string {
  if (pKpa >= 1000) return `${(pKpa / 1000).toFixed(pKpa >= 10000 ? 0 : 1)}M`;
  return `${Math.round(pKpa)}`;
}

/**
 * Renders an interactive engineering T-s or P-h thermodynamic cycle diagram with
 * saturation dome, ideal isentropic reference lines, animated fluid flow markers,
 * and state point nodes. Returns node pixel coordinates for hover hit-testing.
 */
export function renderThermoDiagram(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  solution: CycleSolution,
  mode: ThermoDiagramMode,
  animPhase: number,
  hoveredNodeId: string | null
): RenderedNodeHit[] {
  ctx.clearRect(0, 0, width, height);

  // Background
  ctx.fillStyle = '#070d1a';
  ctx.fillRect(0, 0, width, height);

  const padL = 64;
  const padR = 26;
  const padT = 26;
  const padB = 46;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  if (plotW <= 20 || plotH <= 20) return [];

  const bounds = getBounds(solution, mode);

  const toPx = (pt: DiagramPoint): [number, number] => {
    const xv = mode === 'ts' ? pt.s : pt.h;
    const yv =
      mode === 'ts'
        ? solution.cycleType === 'brayton'
          ? pt.tK
          : pt.tC
        : Math.log10(Math.max(pt.pKpa, 1e-3));
    const px = padL + ((xv - bounds.xMin) / (bounds.xMax - bounds.xMin)) * plotW;
    const py = padT + (1 - (yv - bounds.yMin) / (bounds.yMax - bounds.yMin)) * plotH;
    return [px, py];
  };

  // Plot frame background
  ctx.fillStyle = '#0a1222';
  ctx.fillRect(padL, padT, plotW, plotH);

  // Gridlines & axis ticks
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.45)';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#94a3b8';
  ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';

  const xTicks = 6;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let i = 0; i <= xTicks; i++) {
    const f = i / xTicks;
    const xv = bounds.xMin + f * (bounds.xMax - bounds.xMin);
    const gx = padL + f * plotW;
    ctx.beginPath();
    ctx.moveTo(gx, padT);
    ctx.lineTo(gx, padT + plotH);
    ctx.stroke();
    const label =
      Math.abs(bounds.xMax - bounds.xMin) > 100 ? xv.toFixed(0) : xv.toFixed(2);
    ctx.fillText(label, gx, padT + plotH + 7);
  }

  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  if (bounds.yLog) {
    const logTicks = [10, 30, 100, 300, 1000, 3000, 10000, 22064];
    for (const pVal of logTicks) {
      const lp = Math.log10(pVal);
      if (lp < bounds.yMin - 0.01 || lp > bounds.yMax + 0.01) continue;
      const gy = padT + (1 - (lp - bounds.yMin) / (bounds.yMax - bounds.yMin)) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, gy);
      ctx.lineTo(padL + plotW, gy);
      ctx.stroke();
      ctx.fillText(formatPressureTick(pVal), padL - 8, gy);
    }
  } else {
    const yTicks = 5;
    for (let i = 0; i <= yTicks; i++) {
      const f = i / yTicks;
      const yv = bounds.yMin + f * (bounds.yMax - bounds.yMin);
      const gy = padT + (1 - f) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, gy);
      ctx.lineTo(padL + plotW, gy);
      ctx.stroke();
      ctx.fillText(yv.toFixed(0), padL - 8, gy);
    }
  }

  // Clip plot contents inside axes
  ctx.save();
  ctx.beginPath();
  ctx.rect(padL, padT, plotW, plotH);
  ctx.clip();

  // 1. Saturation Dome (Water for Rankine, R-134a for Refrigeration)
  const satTable: SatPoint[] | null =
    solution.cycleType === 'rankine'
      ? WATER_SAT_TABLE
      : solution.cycleType === 'refrigeration'
        ? R134A_SAT_TABLE
        : null;

  if (satTable) {
    const domePts: [number, number][] = [];
    // Saturated liquid branch (x = 0) up to critical point
    for (let i = 0; i < satTable.length; i++) {
      const sp = satTable[i];
      domePts.push(
        toPx({ s: sp.sf, tC: sp.tC, tK: sp.tC + 273.15, h: sp.hf, pKpa: sp.pKpa })
      );
    }
    // Saturated vapor branch (x = 1) down from critical point
    for (let i = satTable.length - 1; i >= 0; i--) {
      const sp = satTable[i];
      domePts.push(
        toPx({ s: sp.sg, tC: sp.tC, tK: sp.tC + 273.15, h: sp.hg, pKpa: sp.pKpa })
      );
    }

    ctx.beginPath();
    for (let i = 0; i < domePts.length; i++) {
      const [px, py] = domePts[i];
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.52)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Critical point marker
    const cp = satTable[satTable.length - 1];
    const [cpx, cpy] = toPx({
      s: cp.sf,
      tC: cp.tC,
      tK: cp.tC + 273.15,
      h: cp.hf,
      pKpa: cp.pKpa,
    });
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.arc(cpx, cpy, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(
      `임계점 (${cp.tC.toFixed(0)}°C, ${(cp.pKpa / 1000).toFixed(1)} MPa)`,
      cpx,
      cpy - 6
    );
  }

  // 2. Shaded Enclosed Cycle Area & Main Cycle Curve
  const curvePx = solution.loopCurve.map(toPx);
  if (curvePx.length > 2) {
    ctx.beginPath();
    for (let i = 0; i < curvePx.length; i++) {
      const [px, py] = curvePx[i];
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle =
      solution.cycleType === 'refrigeration'
        ? 'rgba(56, 189, 248, 0.14)'
        : 'rgba(34, 211, 238, 0.14)';
    ctx.fill();

    // Outer subtle glow + crisp stroke
    ctx.strokeStyle =
      solution.cycleType === 'refrigeration' ? '#38bdf8' : '#22d3ee';
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  // 3. Ideal Isentropic Reference Dashed Lines (2s, 4s)
  ctx.save();
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
  ctx.lineWidth = 1.5;
  for (const [pA, pB] of solution.idealReferenceSegments) {
    const [ax, ay] = toPx(pA);
    const [bx, by] = toPx(pB);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();

    ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
    ctx.beginPath();
    ctx.arc(bx, by, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 4. Animated Working-Fluid Flow Particles moving along the cycle loop (60 FPS)
  if (curvePx.length > 4) {
    // Compute cumulative arc length in pixels for uniform particle speed
    const cumLen = new Float32Array(curvePx.length);
    for (let i = 1; i < curvePx.length; i++) {
      cumLen[i] =
        cumLen[i - 1] +
        Math.hypot(
          curvePx[i][0] - curvePx[i - 1][0],
          curvePx[i][1] - curvePx[i - 1][1]
        );
    }
    const totalLen = cumLen[curvePx.length - 1];
    if (totalLen > 10) {
      const particleCount = 12;
      for (let p = 0; p < particleCount; p++) {
        const targetDist = ((animPhase + p / particleCount) % 1) * totalLen;
        let seg = 1;
        while (seg < curvePx.length - 1 && cumLen[seg] < targetDist) seg++;
        const segLen = Math.max(cumLen[seg] - cumLen[seg - 1], 1e-6);
        const u = (targetDist - cumLen[seg - 1]) / segLen;
        const px = curvePx[seg - 1][0] + (curvePx[seg][0] - curvePx[seg - 1][0]) * u;
        const py = curvePx[seg - 1][1] + (curvePx[seg][1] - curvePx[seg - 1][1]) * u;

        ctx.fillStyle = 'rgba(224, 247, 255, 0.92)';
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 5. Numbered State Point Nodes
  const hits: RenderedNodeHit[] = [];
  for (const node of solution.nodes) {
    const [px, py] = toPx({
      s: node.state.s,
      tC: node.state.tC,
      tK: node.state.tK,
      h: node.state.h,
      pKpa: node.state.pKpa,
    });
    const isHovered = hoveredNodeId === node.id;
    const isRegenNode = node.id.includes('x');
    const r = isHovered ? 12 : 10;

    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = isHovered
      ? '#f8fafc'
      : isRegenNode
        ? '#eab308'
        : '#0891b2';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = isHovered ? '#22d3ee' : '#e0f2fe';
    ctx.stroke();

    ctx.fillStyle = isHovered || isRegenNode ? '#0f172a' : '#f8fafc';
    ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(node.id, px, py + 0.5);

    hits.push({ id: node.id, label: node.label, px, py });
  }

  ctx.restore();

  // Plot Frame Border
  ctx.strokeStyle = 'rgba(71, 85, 105, 0.8)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(padL, padT, plotW, plotH);

  // Axis Titles
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '12px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(bounds.xLabel, padL + plotW * 0.5, height - 6);

  ctx.save();
  ctx.translate(16, padT + plotH * 0.5);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(bounds.yLabel, 0, 0);
  ctx.restore();

  // Diagram Legend (Top-Right inside plot)
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.8)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(padL + plotW - 186, padT + 10, 176, 46, 8);
  ctx.fill();
  ctx.stroke();

  ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(padL + plotW - 176, padT + 24);
  ctx.lineTo(padL + plotW - 154, padT + 24);
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText('실제 비가역 사이클', padL + plotW - 146, padT + 24);

  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.8)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(padL + plotW - 176, padT + 42);
  ctx.lineTo(padL + plotW - 154, padT + 42);
  ctx.stroke();
  ctx.fillStyle = '#fde68a';
  ctx.fillText('이상 등엔트로피 (s=c)', padL + plotW - 146, padT + 42);
  ctx.restore();

  return hits;
}
