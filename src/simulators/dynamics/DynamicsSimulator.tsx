import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Copy, GitBranch, MoveHorizontal, Sparkles } from 'lucide-react';
import { ControlPanel } from '../../components/layout/ControlPanel';
import { SliderControl } from '../../components/common/SliderControl';
import {
  TWIN_ANGLE_OFFSET_RAD,
  computeDoublePendulumEnergies,
  getDoublePendulumPositions,
  stepDoublePendulumRK4,
  wrapAngleRad,
  type DoublePendulumParams,
  type DoublePendulumState,
} from './doublePendulumSolver';
import {
  computeOscillatorMetrics,
  stepOscillatorRK4,
  type OscillatorParams,
  type OscillatorState,
} from './oscillatorSolver';
import {
  OSCILLATOR_PRESETS,
  OSCILLATOR_THEORY,
  PENDULUM_PRESETS,
  PENDULUM_THEORY,
  type DynamicsMode,
  type OscillatorPreset,
  type PendulumPreset,
} from './presets';
import { EnergyHistory, PhaseSpaceHistory } from './realtimeCharts';
import { clamp, formatNumber } from '../../utils/format';

interface DynamicsSimulatorProps {
  onFpsUpdate: (fps: number) => void;
  onStatusChange: (badge: { label: string; tone: 'ok' | 'warn' | 'error' }) => void;
}

interface TrailPoint {
  x: number;
  y: number;
}

interface TelemetrySnapshot {
  timeSec: number;
  kinetic: number;
  potential: number;
  total: number;
  // Pendulum specific
  theta1Deg: number;
  theta2Deg: number;
  twinDivergenceRad: number;
  energyDriftPct: number;
  // Oscillator specific
  xMeters: number;
  vMetersPerSec: number;
  omegaN: number;
  zeta: number;
  regimeLabel: string;
}

const DEFAULT_PENDULUM_PRESET = PENDULUM_PRESETS[0];
const DEFAULT_OSCILLATOR_PRESET = OSCILLATOR_PRESETS[0];
const RK4_DT = 0.002; // 2 ms per RK4 substep
const SUBSTEPS_PER_FRAME = 8; // 16 ms/frame -> 1.0x real-time at 60 FPS
const MAX_TRAIL_POINTS = 260;

export function DynamicsSimulator({
  onFpsUpdate,
  onStatusChange,
}: DynamicsSimulatorProps) {
  // Mode & playback state
  const [mode, setMode] = useState<DynamicsMode>('pendulum');
  const [isRunning, setIsRunning] = useState(true);
  const [activePresetId, setActivePresetId] = useState<string>(DEFAULT_PENDULUM_PRESET.id);

  // Double Pendulum controls
  const [pendParams, setPendParams] = useState<DoublePendulumParams>({
    ...DEFAULT_PENDULUM_PRESET.params,
  });
  const [twinMode, setTwinMode] = useState<boolean>(DEFAULT_PENDULUM_PRESET.twinMode);
  const [showTrail, setShowTrail] = useState<boolean>(true);
  const [phaseJoint, setPhaseJoint] = useState<'joint2' | 'joint1'>('joint2');

  // Oscillator controls
  const [oscParams, setOscParams] = useState<OscillatorParams>({
    ...DEFAULT_OSCILLATOR_PRESET.params,
  });

  // Throttled HUD telemetry
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>({
    timeSec: 0,
    kinetic: 0,
    potential: 0,
    total: 0,
    theta1Deg: (DEFAULT_PENDULUM_PRESET.initial.theta1 * 180) / Math.PI,
    theta2Deg: (DEFAULT_PENDULUM_PRESET.initial.theta2 * 180) / Math.PI,
    twinDivergenceRad: TWIN_ANGLE_OFFSET_RAD,
    energyDriftPct: 0,
    xMeters: DEFAULT_OSCILLATOR_PRESET.initialX,
    vMetersPerSec: 0,
    omegaN: 4,
    zeta: 0.125,
    regimeLabel: '부족감쇠 (ζ < 1)',
  });

  // Canvases & physics state refs (zero React overhead at 60 FPS)
  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const energyCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const simRef = useRef({
    mode: 'pendulum' as DynamicsMode,
    isRunning: true,
    twinMode: DEFAULT_PENDULUM_PRESET.twinMode,
    showTrail: true,
    phaseJoint: 'joint2' as 'joint2' | 'joint1',
    timeSec: 0,
    initialTotalEnergy: 0,

    // Double pendulum state
    pendParams: { ...DEFAULT_PENDULUM_PRESET.params } as DoublePendulumParams,
    pendInitial: { ...DEFAULT_PENDULUM_PRESET.initial } as DoublePendulumState,
    pend: { ...DEFAULT_PENDULUM_PRESET.initial } as DoublePendulumState,
    twin: {
      ...DEFAULT_PENDULUM_PRESET.initial,
      theta1: DEFAULT_PENDULUM_PRESET.initial.theta1 + TWIN_ANGLE_OFFSET_RAD,
    } as DoublePendulumState,
    trailPrimary: [] as TrailPoint[],
    trailTwin: [] as TrailPoint[],

    // Oscillator state
    oscParams: { ...DEFAULT_OSCILLATOR_PRESET.params } as OscillatorParams,
    oscInitialX: DEFAULT_OSCILLATOR_PRESET.initialX,
    oscInitialV: DEFAULT_OSCILLATOR_PRESET.initialV,
    osc: {
      x: DEFAULT_OSCILLATOR_PRESET.initialX,
      v: DEFAULT_OSCILLATOR_PRESET.initialV,
      t: 0,
    } as OscillatorState,
    oscWaveTrail: [] as number[],
  });

  const phaseHistoryRef = useRef(new PhaseSpaceHistory(900));
  const energyHistoryRef = useRef(new EnergyHistory(500));

  const dragRef = useRef<{
    target: 'none' | 'bob1' | 'bob2' | 'mass';
    wasRunning: boolean;
  }>({ target: 'none', wasRunning: true });

  // Sync lightweight settings into ref
  useEffect(() => {
    simRef.current.isRunning = isRunning;
  }, [isRunning]);

  useEffect(() => {
    simRef.current.showTrail = showTrail;
  }, [showTrail]);

  useEffect(() => {
    simRef.current.phaseJoint = phaseJoint;
    phaseHistoryRef.current.clear();
  }, [phaseJoint]);

  useEffect(() => {
    simRef.current.pendParams = { ...pendParams };
    const e0 = computeDoublePendulumEnergies(simRef.current.pend, pendParams).total;
    simRef.current.initialTotalEnergy = e0;
  }, [pendParams]);

  useEffect(() => {
    simRef.current.oscParams = { ...oscParams };
  }, [oscParams]);

  // Coordinate helpers for main canvas
  const getPendulumGeometry = (width: number, height: number, p: DoublePendulumParams) => {
    const totalLen = p.l1 + p.l2;
    const scale = (Math.min(width, height) * 0.41) / Math.max(totalLen, 0.5);
    const pivotX = width * 0.5;
    const pivotY = height * 0.45;
    return { pivotX, pivotY, scale };
  };

  const getOscillatorGeometry = (width: number, height: number) => {
    const wallX = Math.max(56, width * 0.1);
    const eqX = width * 0.54;
    const railY = height * 0.48;
    const pxPerMeter = Math.min((width * 0.34) / 2.2, 145);
    return { wallX, eqX, railY, pxPerMeter };
  };

  const recordHistoryPoint = useCallback(() => {
    const s = simRef.current;
    if (s.mode === 'pendulum') {
      const e = computeDoublePendulumEnergies(s.pend, s.pendParams);
      energyHistoryRef.current.push(s.timeSec, e.kinetic, e.potential, e.total);

      const q =
        s.phaseJoint === 'joint2'
          ? wrapAngleRad(s.pend.theta2)
          : wrapAngleRad(s.pend.theta1);
      const qd = s.phaseJoint === 'joint2' ? s.pend.omega2 : s.pend.omega1;

      if (s.twinMode) {
        const tq =
          s.phaseJoint === 'joint2'
            ? wrapAngleRad(s.twin.theta2)
            : wrapAngleRad(s.twin.theta1);
        const tqd = s.phaseJoint === 'joint2' ? s.twin.omega2 : s.twin.omega1;
        phaseHistoryRef.current.push(q, qd, tq, tqd);
      } else {
        phaseHistoryRef.current.push(q, qd);
      }

      const pos = getDoublePendulumPositions(s.pend, s.pendParams);
      s.trailPrimary.push({ x: pos.x2, y: pos.y2 });
      if (s.trailPrimary.length > MAX_TRAIL_POINTS) s.trailPrimary.shift();

      if (s.twinMode) {
        const tpos = getDoublePendulumPositions(s.twin, s.pendParams);
        s.trailTwin.push({ x: tpos.x2, y: tpos.y2 });
        if (s.trailTwin.length > MAX_TRAIL_POINTS) s.trailTwin.shift();
      }
    } else {
      const m = computeOscillatorMetrics(s.osc, s.oscParams);
      energyHistoryRef.current.push(s.osc.t, m.kinetic, m.potential, m.total);
      phaseHistoryRef.current.push(s.osc.x, s.osc.v);
      s.oscWaveTrail.push(s.osc.x);
      if (s.oscWaveTrail.length > 260) s.oscWaveTrail.shift();
    }
  }, []);

  const drawMainCanvas = useCallback(() => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const s = simRef.current;

    // Dark engineering grid background
    ctx.fillStyle = '#070d1a';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(30, 41, 59, 0.55)';
    ctx.lineWidth = 1;
    const gridStep = 40;
    ctx.beginPath();
    for (let gx = gridStep; gx < w; gx += gridStep) {
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
    }
    for (let gy = gridStep; gy < h; gy += gridStep) {
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
    }
    ctx.stroke();

    if (s.mode === 'pendulum') {
      const { pivotX, pivotY, scale } = getPendulumGeometry(w, h, s.pendParams);

      // Vertical reference axis (theta = 0)
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(pivotX, pivotY - 24);
      ctx.lineTo(pivotX, pivotY + (s.pendParams.l1 + s.pendParams.l2) * scale + 28);
      ctx.stroke();
      ctx.restore();

      const drawTrail = (points: TrailPoint[], rgb: string) => {
        if (!s.showTrail || points.length < 2) return;
        const segments = 8;
        for (let seg = 0; seg < segments; seg++) {
          const start = Math.floor((seg / segments) * (points.length - 1));
          const end = Math.floor(((seg + 1) / segments) * (points.length - 1));
          if (end <= start) continue;
          const alpha = 0.06 + 0.72 * ((seg + 1) / segments);
          ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(2)})`;
          ctx.lineWidth = 1.4 + 1.4 * ((seg + 1) / segments);
          ctx.lineCap = 'round';
          ctx.beginPath();
          for (let i = start; i <= end; i++) {
            const px = pivotX + points[i].x * scale;
            const py = pivotY - points[i].y * scale;
            if (i === start) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
      };

      const drawPendulumBody = (
        state: DoublePendulumState,
        rodColor: string,
        bobColor: string,
        bobRim: string,
        alpha: number,
        isPrimary: boolean
      ) => {
        const pos = getDoublePendulumPositions(state, s.pendParams);
        const x1 = pivotX + pos.x1 * scale;
        const y1 = pivotY - pos.y1 * scale;
        const x2 = pivotX + pos.x2 * scale;
        const y2 = pivotY - pos.y2 * scale;

        ctx.save();
        ctx.globalAlpha = alpha;

        // Rods
        ctx.strokeStyle = rodColor;
        ctx.lineWidth = isPrimary ? 3.5 : 2.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pivotX, pivotY);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // Bob radii proportional to cube-root of mass
        const r1 = 10 + Math.cbrt(s.pendParams.m1) * 5.5;
        const r2 = 10 + Math.cbrt(s.pendParams.m2) * 5.5;

        const drawBob = (bx: number, by: number, r: number, label?: string) => {
          const grad = ctx.createRadialGradient(
            bx - r * 0.3,
            by - r * 0.3,
            r * 0.15,
            bx,
            by,
            r
          );
          grad.addColorStop(0, '#f8fafc');
          grad.addColorStop(0.35, bobColor);
          grad.addColorStop(1, '#0f172a');

          ctx.beginPath();
          ctx.arc(bx, by, r, 0, Math.PI * 2);
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = bobRim;
          ctx.stroke();

          if (label) {
            ctx.fillStyle = '#0f172a';
            ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, bx, by + 0.5);
          }
        };

        drawBob(x1, y1, r1, isPrimary ? 'm₁' : undefined);
        drawBob(x2, y2, r2, isPrimary ? 'm₂' : undefined);
        ctx.restore();
      };

      // Trails
      if (s.twinMode) {
        drawTrail(s.trailTwin, '244, 63, 94');
      }
      drawTrail(s.trailPrimary, '34, 211, 238');

      // Bodies
      if (s.twinMode) {
        drawPendulumBody(s.twin, '#fb7185', '#f43f5e', '#fecdd3', 0.82, false);
      }
      drawPendulumBody(s.pend, '#cbd5e1', '#22d3ee', '#cffafe', 1.0, true);

      // Fixed Pivot Mount
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pivotX, pivotY, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Legend badge inside canvas for Twin Mode
      if (s.twinMode) {
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
        ctx.strokeStyle = 'rgba(51, 65, 85, 0.8)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(14, 14, 216, 44, 8);
        ctx.fill();
        ctx.stroke();

        ctx.font = '11px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';

        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(24, 24, 12, 3);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText('기준 진자 (θ₁)', 44, 26);

        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(24, 42, 12, 3);
        ctx.fillStyle = '#fecdd3';
        ctx.fillText('쌍둥이 진자 (θ₁ + 0.01 rad)', 44, 44);
        ctx.restore();
      }
    } else {
      // Damped Driven Harmonic Oscillator visualization
      const { wallX, eqX, railY, pxPerMeter } = getOscillatorGeometry(w, h);
      const metrics = computeOscillatorMetrics(s.osc, s.oscParams);
      const massW = 58;
      const massH = 54;
      const massX = eqX + s.osc.x * pxPerMeter;

      // Frictionless rail / track
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(wallX, railY + massH * 0.5 + 4);
      ctx.lineTo(w - 36, railY + massH * 0.5 + 4);
      ctx.stroke();

      // Equilibrium line (x = 0 m) and ruler ticks
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(eqX, railY - 72);
      ctx.lineTo(eqX, railY + 76);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      for (let xm = -2; xm <= 2; xm++) {
        const tx = eqX + xm * pxPerMeter;
        if (tx < wallX + 20 || tx > w - 24) continue;
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(tx, railY + massH * 0.5 + 4);
        ctx.lineTo(tx, railY + massH * 0.5 + 12);
        ctx.stroke();
        ctx.fillText(`${xm > 0 ? '+' : ''}${xm} m`, tx, railY + massH * 0.5 + 24);
      }

      // Rigid left wall with engineering hatching
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(wallX - 18, railY - 68, 18, 128);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(wallX, railY - 68);
      ctx.lineTo(wallX, railY + 60);
      ctx.stroke();
      ctx.lineWidth = 1;
      for (let hy = railY - 64; hy < railY + 56; hy += 12) {
        ctx.beginPath();
        ctx.moveTo(wallX, hy);
        ctx.lineTo(wallX - 14, hy + 10);
        ctx.stroke();
      }

      // Coil Spring (top parallel branch)
      const springY = s.oscParams.c > 0.01 ? railY - 12 : railY;
      const springStart = wallX;
      const springEnd = massX - massW * 0.5;
      const coils = 12;
      const lead = 16;
      const span = Math.max(24, springEnd - springStart - lead * 2);

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.6;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(springStart, springY);
      ctx.lineTo(springStart + lead, springY);
      for (let i = 0; i < coils; i++) {
        const x1 = springStart + lead + ((i + 0.25) / coils) * span;
        const x2 = springStart + lead + ((i + 0.75) / coils) * span;
        const x3 = springStart + lead + ((i + 1) / coils) * span;
        ctx.lineTo(x1, springY - 11);
        ctx.lineTo(x2, springY + 11);
        ctx.lineTo(x3, springY);
      }
      ctx.lineTo(springEnd, springY);
      ctx.stroke();

      // Hydraulic Dashpot / Damper (bottom parallel branch when c > 0)
      if (s.oscParams.c > 0.01) {
        const dampY = railY + 15;
        const cylStart = wallX + (eqX - wallX) * 0.28;
        const cylLen = 58;
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        // Left rod to cylinder
        ctx.moveTo(wallX, dampY);
        ctx.lineTo(cylStart, dampY);
        // Cylinder housing
        ctx.moveTo(cylStart, dampY - 9);
        ctx.lineTo(cylStart + cylLen, dampY - 9);
        ctx.moveTo(cylStart, dampY - 9);
        ctx.lineTo(cylStart, dampY + 9);
        ctx.lineTo(cylStart + cylLen, dampY + 9);
        // Piston head & right rod to mass
        const pistonX = clamp(
          springEnd - (eqX - massW * 0.5 - (cylStart + cylLen * 0.5)),
          cylStart + 6,
          cylStart + cylLen - 4
        );
        ctx.moveTo(pistonX, dampY - 6);
        ctx.lineTo(pistonX, dampY + 6);
        ctx.moveTo(pistonX, dampY);
        ctx.lineTo(springEnd, dampY);
        ctx.stroke();
      }

      // Metallic Mass Block
      const bx = massX - massW * 0.5;
      const by = railY - massH * 0.5;
      const blockGrad = ctx.createLinearGradient(bx, by, bx, by + massH);
      blockGrad.addColorStop(0, '#38bdf8');
      blockGrad.addColorStop(0.5, '#0284c7');
      blockGrad.addColorStop(1, '#0c4a6e');

      ctx.fillStyle = blockGrad;
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx, by, massW, massH, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 12px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${s.oscParams.m.toFixed(1)} kg`, massX, railY);

      // Driving force vector arrow (when F0 > 0)
      if (s.oscParams.f0 > 0.05) {
        const fArrowLen = clamp(metrics.drivingForce * 12, -90, 90);
        if (Math.abs(fArrowLen) > 4) {
          const fy = railY - massH * 0.5 - 16;
          const dir = Math.sign(fArrowLen);
          ctx.strokeStyle = '#f43f5e';
          ctx.fillStyle = '#f43f5e';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(massX, fy);
          ctx.lineTo(massX + fArrowLen, fy);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(massX + fArrowLen, fy);
          ctx.lineTo(massX + fArrowLen - dir * 8, fy - 4.5);
          ctx.lineTo(massX + fArrowLen - dir * 8, fy + 4.5);
          ctx.closePath();
          ctx.fill();

          ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
          ctx.fillText(`F(t)=${metrics.drivingForce.toFixed(1)} N`, massX + fArrowLen * 0.5, fy - 11);
        }
      }

      // Live vertical displacement waveform strip below the rail
      const waveTop = railY + 62;
      const waveBottom = h - 18;
      if (s.showTrail && s.oscWaveTrail.length > 1 && waveBottom > waveTop + 20) {
        ctx.save();
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.78)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const len = s.oscWaveTrail.length;
        for (let i = 0; i < len; i++) {
          const ageNorm = (len - 1 - i) / Math.max(len - 1, 1);
          const wx = eqX + s.oscWaveTrail[i] * pxPerMeter;
          const wy = waveTop + ageNorm * (waveBottom - waveTop);
          if (i === 0) ctx.moveTo(wx, wy);
          else ctx.lineTo(wx, wy);
        }
        ctx.stroke();

        // Connector dot from mass center to waveform head
        ctx.fillStyle = '#67e8f9';
        ctx.beginPath();
        ctx.arc(massX, waveTop, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }, []);

  const drawAuxiliaryCharts = useCallback(() => {
    const s = simRef.current;

    const phaseCanvas = phaseCanvasRef.current;
    if (phaseCanvas) {
      const ctx = phaseCanvas.getContext('2d');
      if (ctx) {
        if (s.mode === 'pendulum') {
          phaseHistoryRef.current.draw(ctx, phaseCanvas.width, phaseCanvas.height, {
            xLabel: s.phaseJoint === 'joint2' ? 'θ₂ [rad]' : 'θ₁ [rad]',
            yLabel: s.phaseJoint === 'joint2' ? 'θ̇₂ [rad/s]' : 'θ̇₁ [rad/s]',
            isAngleWrapped: true,
            minYRange: 6.5,
          });
        } else {
          phaseHistoryRef.current.draw(ctx, phaseCanvas.width, phaseCanvas.height, {
            xLabel: 'x [m]',
            yLabel: 'ẋ [m/s]',
            isAngleWrapped: false,
            minXRange: 1.8,
            minYRange: 4.5,
          });
        }
      }
    }

    const energyCanvas = energyCanvasRef.current;
    if (energyCanvas) {
      const ctx = energyCanvas.getContext('2d');
      if (ctx) {
        energyHistoryRef.current.draw(ctx, energyCanvas.width, energyCanvas.height);
      }
    }
  }, []);

  const syncTelemetry = useCallback(() => {
    const s = simRef.current;
    if (s.mode === 'pendulum') {
      const e = computeDoublePendulumEnergies(s.pend, s.pendParams);
      const driftPct =
        s.initialTotalEnergy > 1e-6
          ? (Math.abs(e.total - s.initialTotalEnergy) / s.initialTotalEnergy) * 100
          : 0;
      const divRad = Math.abs(wrapAngleRad(s.pend.theta2 - s.twin.theta2));

      setTelemetry((prev) => ({
        ...prev,
        timeSec: s.timeSec,
        kinetic: e.kinetic,
        potential: e.potential,
        total: e.total,
        theta1Deg: (wrapAngleRad(s.pend.theta1) * 180) / Math.PI,
        theta2Deg: (wrapAngleRad(s.pend.theta2) * 180) / Math.PI,
        twinDivergenceRad: divRad,
        energyDriftPct: driftPct,
      }));

      const ok =
        Number.isFinite(e.total) &&
        Number.isFinite(s.pend.theta1) &&
        Number.isFinite(s.pend.theta2);
      onStatusChange(
        ok
          ? {
              label:
                s.pendParams.damping === 0
                  ? `RK4 안정 · ΔE=${driftPct.toFixed(3)}%`
                  : `RK4 감쇠 적분 중`,
              tone: 'ok',
            }
          : { label: '수치 발산 감지', tone: 'error' }
      );
    } else {
      const m = computeOscillatorMetrics(s.osc, s.oscParams);
      setTelemetry((prev) => ({
        ...prev,
        timeSec: s.osc.t,
        kinetic: m.kinetic,
        potential: m.potential,
        total: m.total,
        xMeters: s.osc.x,
        vMetersPerSec: s.osc.v,
        omegaN: m.omegaN,
        zeta: m.zeta,
        regimeLabel: m.regimeLabel,
      }));
      onStatusChange({
        label: `RK4 · ζ=${m.zeta.toFixed(2)} · ωₙ=${m.omegaN.toFixed(1)} rad/s`,
        tone: 'ok',
      });
    }
  }, [onStatusChange]);

  // Initialize initial total energy on mount
  useEffect(() => {
    const s = simRef.current;
    s.initialTotalEnergy = computeDoublePendulumEnergies(s.pend, s.pendParams).total;
    recordHistoryPoint();
    drawMainCanvas();
    drawAuxiliaryCharts();
    syncTelemetry();
  }, [drawAuxiliaryCharts, drawMainCanvas, recordHistoryPoint, syncTelemetry]);

  // Main 60 FPS RK4 animation loop
  useEffect(() => {
    let rafId = 0;
    let frameCount = 0;
    let lastFpsTime = performance.now();
    let lastHudTime = performance.now();

    const tick = (now: number) => {
      const s = simRef.current;

      if (s.isRunning && dragRef.current.target === 'none') {
        if (s.mode === 'pendulum') {
          for (let k = 0; k < SUBSTEPS_PER_FRAME; k++) {
            stepDoublePendulumRK4(s.pend, s.pendParams, RK4_DT);
            if (s.twinMode) {
              stepDoublePendulumRK4(s.twin, s.pendParams, RK4_DT);
            }
            s.timeSec += RK4_DT;
          }
        } else {
          for (let k = 0; k < SUBSTEPS_PER_FRAME; k++) {
            stepOscillatorRK4(s.osc, s.oscParams, RK4_DT);
          }
        }
        recordHistoryPoint();
      }

      drawMainCanvas();
      drawAuxiliaryCharts();

      frameCount++;
      if (now - lastFpsTime >= 500) {
        const fps = Math.round((frameCount * 1000) / (now - lastFpsTime));
        onFpsUpdate(fps);
        frameCount = 0;
        lastFpsTime = now;
      }

      if (now - lastHudTime >= 150) {
        syncTelemetry();
        lastHudTime = now;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [drawAuxiliaryCharts, drawMainCanvas, onFpsUpdate, recordHistoryPoint, syncTelemetry]);

  // Mode switching & presets
  const handleModeChange = (nextMode: DynamicsMode) => {
    setMode(nextMode);
    simRef.current.mode = nextMode;
    phaseHistoryRef.current.clear();
    energyHistoryRef.current.clear();

    if (nextMode === 'pendulum') {
      handleApplyPendulumPreset(PENDULUM_PRESETS[0]);
    } else {
      handleApplyOscillatorPreset(OSCILLATOR_PRESETS[0]);
    }
  };

  const handleApplyPendulumPreset = (preset: PendulumPreset) => {
    setActivePresetId(preset.id);
    setPendParams({ ...preset.params });
    setTwinMode(preset.twinMode);
    setIsRunning(true);

    const s = simRef.current;
    s.mode = 'pendulum';
    s.twinMode = preset.twinMode;
    s.pendParams = { ...preset.params };
    s.pendInitial = { ...preset.initial };
    s.pend = { ...preset.initial };
    s.twin = {
      ...preset.initial,
      theta1: preset.initial.theta1 + TWIN_ANGLE_OFFSET_RAD,
    };
    s.timeSec = 0;
    s.initialTotalEnergy = computeDoublePendulumEnergies(s.pend, s.pendParams).total;
    s.trailPrimary = [];
    s.trailTwin = [];
    phaseHistoryRef.current.clear();
    energyHistoryRef.current.clear();
    recordHistoryPoint();
    syncTelemetry();
  };

  const handleApplyOscillatorPreset = (preset: OscillatorPreset) => {
    setActivePresetId(preset.id);
    setOscParams({ ...preset.params });
    setIsRunning(true);

    const s = simRef.current;
    s.mode = 'oscillator';
    s.oscParams = { ...preset.params };
    s.oscInitialX = preset.initialX;
    s.oscInitialV = preset.initialV;
    s.osc = { x: preset.initialX, v: preset.initialV, t: 0 };
    s.oscWaveTrail = [];
    phaseHistoryRef.current.clear();
    energyHistoryRef.current.clear();
    recordHistoryPoint();
    syncTelemetry();
  };

  const handleToggleTwinMode = (enabled: boolean) => {
    setTwinMode(enabled);
    const s = simRef.current;
    s.twinMode = enabled;
    s.twin = {
      ...s.pend,
      theta1: s.pend.theta1 + TWIN_ANGLE_OFFSET_RAD,
    };
    s.trailTwin = [];
    phaseHistoryRef.current.clear();
  };

  const handleStepOnce = () => {
    const s = simRef.current;
    if (s.mode === 'pendulum') {
      for (let k = 0; k < SUBSTEPS_PER_FRAME; k++) {
        stepDoublePendulumRK4(s.pend, s.pendParams, RK4_DT);
        if (s.twinMode) stepDoublePendulumRK4(s.twin, s.pendParams, RK4_DT);
        s.timeSec += RK4_DT;
      }
    } else {
      for (let k = 0; k < SUBSTEPS_PER_FRAME; k++) {
        stepOscillatorRK4(s.osc, s.oscParams, RK4_DT);
      }
    }
    recordHistoryPoint();
    drawMainCanvas();
    drawAuxiliaryCharts();
    syncTelemetry();
  };

  const handleReset = () => {
    const s = simRef.current;
    phaseHistoryRef.current.clear();
    energyHistoryRef.current.clear();

    if (s.mode === 'pendulum') {
      s.pend = { ...s.pendInitial };
      s.twin = {
        ...s.pendInitial,
        theta1: s.pendInitial.theta1 + TWIN_ANGLE_OFFSET_RAD,
      };
      s.timeSec = 0;
      s.initialTotalEnergy = computeDoublePendulumEnergies(s.pend, s.pendParams).total;
      s.trailPrimary = [];
      s.trailTwin = [];
    } else {
      s.osc = { x: s.oscInitialX, v: s.oscInitialV, t: 0 };
      s.oscWaveTrail = [];
    }

    setIsRunning(true);
    recordHistoryPoint();
    drawMainCanvas();
    drawAuxiliaryCharts();
    syncTelemetry();
  };

  const handleResetSettings = () => {
    setShowTrail(true);
    simRef.current.showTrail = true;
    if (simRef.current.mode === 'pendulum') {
      setPhaseJoint('joint2');
      simRef.current.phaseJoint = 'joint2';
      handleApplyPendulumPreset(DEFAULT_PENDULUM_PRESET);
    } else {
      handleApplyOscillatorPreset(DEFAULT_OSCILLATOR_PRESET);
    }
  };

  // Interactive pointer dragging on main canvas (bobs or oscillator mass block)
  const pointerToCanvas = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] | null => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return [
      ((e.clientX - rect.left) / rect.width) * canvas.width,
      ((e.clientY - rect.top) / rect.height) * canvas.height,
    ];
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = pointerToCanvas(e);
    const canvas = mainCanvasRef.current;
    if (!pt || !canvas) return;
    const [mx, my] = pt;
    const s = simRef.current;

    if (s.mode === 'pendulum') {
      const { pivotX, pivotY, scale } = getPendulumGeometry(
        canvas.width,
        canvas.height,
        s.pendParams
      );
      const pos = getDoublePendulumPositions(s.pend, s.pendParams);
      const x1 = pivotX + pos.x1 * scale;
      const y1 = pivotY - pos.y1 * scale;
      const x2 = pivotX + pos.x2 * scale;
      const y2 = pivotY - pos.y2 * scale;

      const d2 = Math.hypot(mx - x2, my - y2);
      const d1 = Math.hypot(mx - x1, my - y1);

      if (d2 <= 34 || d1 <= 34) {
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = {
          target: d2 <= d1 ? 'bob2' : 'bob1',
          wasRunning: s.isRunning,
        };
        s.isRunning = false;
        setIsRunning(false);
        setActivePresetId('');
      }
    } else {
      const { eqX, railY, pxPerMeter } = getOscillatorGeometry(canvas.width, canvas.height);
      const massX = eqX + s.osc.x * pxPerMeter;
      if (Math.abs(mx - massX) <= 44 && Math.abs(my - railY) <= 44) {
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = { target: 'mass', wasRunning: s.isRunning };
        s.isRunning = false;
        setIsRunning(false);
        setActivePresetId('');
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current.target === 'none') return;
    const pt = pointerToCanvas(e);
    const canvas = mainCanvasRef.current;
    if (!pt || !canvas) return;
    const [mx, my] = pt;
    const s = simRef.current;

    if (s.mode === 'pendulum') {
      const { pivotX, pivotY, scale } = getPendulumGeometry(
        canvas.width,
        canvas.height,
        s.pendParams
      );
      if (dragRef.current.target === 'bob1') {
        const dx = mx - pivotX;
        const dy = my - pivotY;
        s.pend.theta1 = Math.atan2(dx, dy);
      } else if (dragRef.current.target === 'bob2') {
        const pos = getDoublePendulumPositions(s.pend, s.pendParams);
        const x1 = pivotX + pos.x1 * scale;
        const y1 = pivotY - pos.y1 * scale;
        s.pend.theta2 = Math.atan2(mx - x1, my - y1);
      }
      s.pend.omega1 = 0;
      s.pend.omega2 = 0;
      s.pendInitial = { ...s.pend };
      s.twin = {
        ...s.pend,
        theta1: s.pend.theta1 + TWIN_ANGLE_OFFSET_RAD,
      };
      s.timeSec = 0;
      s.initialTotalEnergy = computeDoublePendulumEnergies(s.pend, s.pendParams).total;
      s.trailPrimary = [];
      s.trailTwin = [];
      phaseHistoryRef.current.clear();
      energyHistoryRef.current.clear();
      recordHistoryPoint();
      syncTelemetry();
    } else if (dragRef.current.target === 'mass') {
      const { eqX, pxPerMeter } = getOscillatorGeometry(canvas.width, canvas.height);
      const nextX = clamp((mx - eqX) / pxPerMeter, -2.0, 2.0);
      s.osc.x = nextX;
      s.osc.v = 0;
      s.osc.t = 0;
      s.oscInitialX = nextX;
      s.oscInitialV = 0;
      s.oscWaveTrail = [];
      phaseHistoryRef.current.clear();
      energyHistoryRef.current.clear();
      recordHistoryPoint();
      syncTelemetry();
    }
  };

  const handlePointerUp = () => {
    if (dragRef.current.target === 'none') return;
    const resume = dragRef.current.wasRunning;
    dragRef.current.target = 'none';
    if (resume) {
      simRef.current.isRunning = true;
      setIsRunning(true);
    }
  };

  return (
    <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-y-auto md:overflow-hidden">
      {/* Left Main Area (70~75%): Physics Canvas + 2 Real-time Auxiliary Plots */}
      <section className="flex-1 min-w-0 min-h-[540px] md:min-h-0 bg-slate-950 p-3 sm:p-4 flex flex-col gap-3 overflow-hidden">
        {/* Live Telemetry Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-slate-300">
              t = <strong className="text-cyan-300">{formatNumber(telemetry.timeSec, 2)}</strong> s
            </span>

            {mode === 'pendulum' ? (
              <>
                <span className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-slate-300">
                  θ₁ = <strong className="text-slate-100">{telemetry.theta1Deg.toFixed(0)}°</strong> · θ₂ ={' '}
                  <strong className="text-slate-100">{telemetry.theta2Deg.toFixed(0)}°</strong>
                </span>
                {twinMode && (
                  <span className="px-2.5 py-1 rounded-md bg-rose-950/60 border border-rose-500/35 text-rose-200">
                    |Δθ₂| = <strong>{telemetry.twinDivergenceRad.toFixed(3)}</strong> rad
                  </span>
                )}
              </>
            ) : (
              <>
                <span className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-slate-300">
                  x = <strong className="text-cyan-300">{telemetry.xMeters.toFixed(2)}</strong> m · ẋ ={' '}
                  <strong className="text-slate-100">{telemetry.vMetersPerSec.toFixed(2)}</strong> m/s
                </span>
                <span className="px-2.5 py-1 rounded-md bg-cyan-950/50 border border-cyan-500/30 text-cyan-200 font-sans">
                  {telemetry.regimeLabel}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="px-2 py-1 rounded-md bg-slate-900 border border-slate-800 text-cyan-300">
              T={telemetry.kinetic.toFixed(2)} J
            </span>
            <span className="px-2 py-1 rounded-md bg-slate-900 border border-slate-800 text-amber-300">
              V={telemetry.potential.toFixed(2)} J
            </span>
            <span className="px-2 py-1 rounded-md bg-slate-900 border border-emerald-500/30 text-emerald-300">
              E={telemetry.total.toFixed(2)} J
            </span>
          </div>
        </div>

        {/* Main Interactive Simulation Canvas (~58% height) */}
        <div className="relative flex-[1.35] min-h-[240px] rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden shadow-2xl">
          <canvas
            ref={mainCanvasRef}
            width={960}
            height={460}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="w-full h-full object-contain cursor-grab active:cursor-grabbing touch-none select-none"
          />

          <div className="absolute bottom-2.5 left-3 px-2.5 py-1 rounded-lg bg-slate-950/80 border border-slate-800/80 text-[11px] text-slate-400 backdrop-blur pointer-events-none">
            {mode === 'pendulum'
              ? '마우스로 추(m₁, m₂)를 직접 끌어 초기각도를 설정할 수 있습니다'
              : '마우스로 질량 블록을 좌우로 끌어 초기 변위 x₀를 설정할 수 있습니다'}
          </div>
        </div>

        {/* Bottom Real-Time Auxiliary Plots (~42% height, 2 columns) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 min-h-[190px]">
          {/* Plot 1: Phase Space */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5 flex flex-col min-h-0">
            <div className="flex items-center justify-between gap-2 mb-1.5 shrink-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Activity className="w-3.5 h-3.5 text-cyan-400" />
                <span>
                  위상공간 ({mode === 'pendulum' ? (phaseJoint === 'joint2' ? 'θ₂ vs θ̇₂' : 'θ₁ vs θ̇₁') : 'x vs ẋ'})
                </span>
              </div>
              {mode === 'pendulum' && (
                <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded-md border border-slate-800 text-[10px] font-mono">
                  <button
                    type="button"
                    onClick={() => setPhaseJoint('joint1')}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      phaseJoint === 'joint1'
                        ? 'bg-cyan-500/20 text-cyan-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    θ₁
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhaseJoint('joint2')}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      phaseJoint === 'joint2'
                        ? 'bg-cyan-500/20 text-cyan-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    θ₂
                  </button>
                </div>
              )}
            </div>
            <div className="flex-1 min-h-0">
              <canvas
                ref={phaseCanvasRef}
                width={460}
                height={185}
                className="w-full h-full"
              />
            </div>
          </div>

          {/* Plot 2: Mechanical Energy Time-Series */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5 flex flex-col min-h-0">
            <div className="flex items-center justify-between gap-2 mb-1.5 shrink-0">
              <span className="text-xs font-semibold text-slate-200">
                역학적 에너지 시계열 [J]
              </span>
              <div className="flex items-center gap-2.5 text-[10px] font-mono">
                <span className="flex items-center gap-1 text-cyan-300">
                  <span className="w-2 h-2 rounded-full bg-cyan-400" />T
                </span>
                <span className="flex items-center gap-1 text-amber-300">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />V
                </span>
                <span className="flex items-center gap-1 text-emerald-300">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />E
                </span>
              </div>
            </div>
            <div className="flex-1 min-h-0">
              <canvas
                ref={energyCanvasRef}
                width={460}
                height={185}
                className="w-full h-full"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Right Control Panel (25~30%) */}
      <ControlPanel
        isRunning={isRunning}
        onToggleRun={() => setIsRunning((r) => !r)}
        onStep={handleStepOnce}
        onReset={handleReset}
        onResetSettings={handleResetSettings}
        theory={mode === 'pendulum' ? PENDULUM_THEORY : OSCILLATOR_THEORY}
      >
        {/* 1. Dynamics Mode Switcher */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            동역학 시스템 선택
          </h2>
          <div className="grid grid-cols-2 gap-1.5 bg-slate-950/80 p-1 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => handleModeChange('pendulum')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === 'pendulum'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              이중 진자
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('oscillator')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === 'oscillator'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <MoveHorizontal className="w-3.5 h-3.5" />
              조화 진동자
            </button>
          </div>
        </section>

        {/* 2. Presets */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            추천 프리셋
          </h2>
          <div className="grid grid-cols-1 gap-1.5">
            {mode === 'pendulum'
              ? PENDULUM_PRESETS.map((preset) => {
                  const active = activePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyPendulumPreset(preset)}
                      className={`text-left px-3 py-2 rounded-lg border transition-all cursor-pointer ${
                        active
                          ? 'bg-cyan-500/12 border-cyan-500/45 text-cyan-100'
                          : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700 hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">{preset.name}</span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-300">
                          {preset.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug break-keep">
                        {preset.description}
                      </p>
                    </button>
                  );
                })
              : OSCILLATOR_PRESETS.map((preset) => {
                  const active = activePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyOscillatorPreset(preset)}
                      className={`text-left px-3 py-2 rounded-lg border transition-all cursor-pointer ${
                        active
                          ? 'bg-cyan-500/12 border-cyan-500/45 text-cyan-100'
                          : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700 hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">{preset.name}</span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-300">
                          {preset.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug break-keep">
                        {preset.description}
                      </p>
                    </button>
                  );
                })}
          </div>
        </section>

        {/* 3. Visual Options */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            시각화 옵션
          </h2>
          <div className="space-y-2">
            {mode === 'pendulum' && (
              <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950/70 border border-slate-800 cursor-pointer hover:border-slate-700">
                <span className="flex items-center gap-2 text-xs text-slate-200">
                  <Copy className="w-3.5 h-3.5 text-rose-400" />
                  <span>
                    쌍둥이 진자 비교{' '}
                    <span className="font-mono text-[10px] text-rose-300">(+0.01 rad)</span>
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={twinMode}
                  onChange={(e) => handleToggleTwinMode(e.target.checked)}
                  className="accent-rose-500 w-4 h-4 cursor-pointer"
                />
              </label>
            )}

            <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950/70 border border-slate-800 cursor-pointer hover:border-slate-700">
              <span className="text-xs text-slate-200">
                {mode === 'pendulum' ? '운동 궤적 잔상 (Trail)' : '변위 파형 궤적 표시'}
              </span>
              <input
                type="checkbox"
                checked={showTrail}
                onChange={(e) => setShowTrail(e.target.checked)}
                className="accent-cyan-400 w-4 h-4 cursor-pointer"
              />
            </label>
          </div>
        </section>

        {/* 4. Physical Parameters (SI Units) */}
        <section className="space-y-3.5">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            물리 파라미터 (SI 단위)
          </h2>

          {mode === 'pendulum' ? (
            <>
              <SliderControl
                label="상단 질량"
                symbol="m₁"
                value={pendParams.m1}
                min={0.5}
                max={5.0}
                step={0.1}
                unit="kg"
                decimals={1}
                onChange={(v) => {
                  setPendParams((p) => ({ ...p, m1: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="하단 질량"
                symbol="m₂"
                value={pendParams.m2}
                min={0.5}
                max={5.0}
                step={0.1}
                unit="kg"
                decimals={1}
                onChange={(v) => {
                  setPendParams((p) => ({ ...p, m2: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="상단 막대 길이"
                symbol="L₁"
                value={pendParams.l1}
                min={0.5}
                max={1.8}
                step={0.1}
                unit="m"
                decimals={1}
                onChange={(v) => {
                  setPendParams((p) => ({ ...p, l1: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="하단 막대 길이"
                symbol="L₂"
                value={pendParams.l2}
                min={0.5}
                max={1.8}
                step={0.1}
                unit="m"
                decimals={1}
                onChange={(v) => {
                  setPendParams((p) => ({ ...p, l2: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="중력 가속도"
                symbol="g"
                value={pendParams.g}
                min={1.6}
                max={20.0}
                step={0.01}
                unit="m/s²"
                decimals={2}
                hint="지구 9.81 m/s²"
                onChange={(v) => {
                  setPendParams((p) => ({ ...p, g: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="관절 점성 감쇠"
                symbol="b"
                value={pendParams.damping}
                min={0.0}
                max={0.5}
                step={0.01}
                unit="N·m·s/rad"
                decimals={2}
                hint={pendParams.damping === 0 ? '에너지 보존 (무감쇠)' : '에너지 소산'}
                onChange={(v) => {
                  setPendParams((p) => ({ ...p, damping: v }));
                  setActivePresetId('');
                }}
              />
            </>
          ) : (
            <>
              <SliderControl
                label="질량"
                symbol="m"
                value={oscParams.m}
                min={0.2}
                max={8.0}
                step={0.1}
                unit="kg"
                decimals={1}
                onChange={(v) => {
                  setOscParams((p) => ({ ...p, m: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="스프링 상수"
                symbol="k"
                value={oscParams.k}
                min={1.0}
                max={80.0}
                step={1.0}
                unit="N/m"
                decimals={1}
                hint={`ωₙ = ${telemetry.omegaN.toFixed(2)} rad/s`}
                onChange={(v) => {
                  setOscParams((p) => ({ ...p, k: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="감쇠 계수"
                symbol="c"
                value={oscParams.c}
                min={0.0}
                max={16.0}
                step={0.1}
                unit="N·s/m"
                decimals={1}
                hint={`ζ = ${telemetry.zeta.toFixed(2)}`}
                onChange={(v) => {
                  setOscParams((p) => ({ ...p, c: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="구동 외력 진폭"
                symbol="F₀"
                value={oscParams.f0}
                min={0.0}
                max={12.0}
                step={0.2}
                unit="N"
                decimals={1}
                hint={oscParams.f0 === 0 ? '자유 진동' : '강제 조화 진동'}
                onChange={(v) => {
                  setOscParams((p) => ({ ...p, f0: v }));
                  setActivePresetId('');
                }}
              />
              {oscParams.f0 > 0 && (
                <SliderControl
                  label="외력 각진동수"
                  symbol="ω_d"
                  value={oscParams.omegaDrive}
                  min={0.5}
                  max={12.0}
                  step={0.1}
                  unit="rad/s"
                  decimals={1}
                  hint={`공진 ωₙ=${telemetry.omegaN.toFixed(2)} rad/s`}
                  onChange={(v) => {
                    setOscParams((p) => ({ ...p, omegaDrive: v }));
                    setActivePresetId('');
                  }}
                />
              )}
            </>
          )}
        </section>
      </ControlPanel>
    </div>
  );
}
