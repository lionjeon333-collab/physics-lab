import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Columns2,
  Eraser,
  Flame,
  Radio,
  Shield,
  Snowflake,
  Sparkles,
  Square,
  Trash2,
  Waves,
} from 'lucide-react';
import { ControlPanel } from '../../components/layout/ControlPanel';
import { SliderControl } from '../../components/common/SliderControl';
import { ColorbarLegend } from '../../components/common/ColorbarLegend';
import {
  HEAT_CELL_COLD,
  HEAT_CELL_FREE,
  HEAT_CELL_HOT,
  HEAT_CELL_INSULATOR,
  HeatSolver2D,
  type HeatCellType,
  type HeatDiagnostics,
  type HeatParams,
} from './heatSolver';
import {
  WaveSolver2D,
  type WaveDiagnostics,
  type WaveParams,
} from './waveSolver';
import {
  THERMAL_GRADIENT_CSS,
  WAVE_GRADIENT_CSS,
  renderHeatFieldToImageData,
  renderWaveFieldToImageData,
} from './colormaps';
import {
  HEAT_PRESETS,
  HEAT_THEORY,
  WAVE_PRESETS,
  WAVE_THEORY,
  type HeatPreset,
  type PdeMode,
  type WavePreset,
} from './presets';
import { formatNumber } from '../../utils/format';

interface PdeSimulatorProps {
  onFpsUpdate: (fps: number) => void;
  onStatusChange: (badge: { label: string; tone: 'ok' | 'warn' | 'error' }) => void;
}

type HeatTool = 'hot' | 'cold' | 'insulator' | 'erase';
type WaveTool = 'pulse' | 'wall' | 'slit' | 'erase';

interface ProbeInfo {
  xMeters: number;
  yMeters: number;
  valueLabel: string;
  tag?: string;
}

const GRID_NX = 200;
const GRID_NY = 128;
const HEAT_DOMAIN_WIDTH_M = 0.25; // 25 cm x 16 cm plate (dx = 1.25 mm)
const WAVE_DOMAIN_WIDTH_M = 2.0; // 2.0 m x 1.28 m ripple tank (dx = 1.0 cm)
const HEAT_SUBSTEPS = 14;
const WAVE_SUBSTEPS = 3;

const DEFAULT_HEAT_PRESET = HEAT_PRESETS[0];
const DEFAULT_WAVE_PRESET = WAVE_PRESETS[0];

export function PdeSimulator({ onFpsUpdate, onStatusChange }: PdeSimulatorProps) {
  const [mode, setMode] = useState<PdeMode>('wave'); // Start on Wave (Double-Slit) or switch seamlessly
  const [isRunning, setIsRunning] = useState(true);
  const [activePresetId, setActivePresetId] = useState<string>(DEFAULT_WAVE_PRESET.id);

  // Heat state
  const [heatParams, setHeatParams] = useState<HeatParams>({ ...DEFAULT_HEAT_PRESET.params });
  const [heatTool, setHeatTool] = useState<HeatTool>('hot');
  const [heatDiag, setHeatDiag] = useState<HeatDiagnostics | null>(null);

  // Wave state
  const [waveParams, setWaveParams] = useState<WaveParams>({ ...DEFAULT_WAVE_PRESET.params });
  const [waveTool, setWaveTool] = useState<WaveTool>('pulse');
  const [waveDiag, setWaveDiag] = useState<WaveDiagnostics | null>(null);

  // Shared brush radius & hover probe
  const [brushRadius, setBrushRadius] = useState<number>(4);
  const [probe, setProbe] = useState<ProbeInfo | null>(null);

  // Refs for 60 FPS loop
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const imageDataRef = useRef<ImageData | null>(null);
  const heatSolverRef = useRef<HeatSolver2D | null>(null);
  const waveSolverRef = useRef<WaveSolver2D | null>(null);

  const runtimeRef = useRef({
    mode: 'wave' as PdeMode,
    isRunning: true,
    activeHeatPreset: DEFAULT_HEAT_PRESET as HeatPreset,
    activeWavePreset: DEFAULT_WAVE_PRESET as WavePreset,
  });

  const dragRef = useRef<{
    active: boolean;
    rightClick: boolean;
    lastX: number;
    lastY: number;
  }>({ active: false, rightClick: false, lastX: 0, lastY: 0 });

  useEffect(() => {
    runtimeRef.current.isRunning = isRunning;
  }, [isRunning]);

  useEffect(() => {
    runtimeRef.current.mode = mode;
  }, [mode]);

  useEffect(() => {
    heatSolverRef.current?.updateParams(heatParams);
  }, [heatParams]);

  useEffect(() => {
    waveSolverRef.current?.updateParams(waveParams);
  }, [waveParams]);

  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    const offscreen = offscreenRef.current;
    const imageData = imageDataRef.current;
    if (!canvas || !offscreen || !imageData) return;

    const ctx = canvas.getContext('2d');
    const offCtx = offscreen.getContext('2d');
    if (!ctx || !offCtx) return;

    const currentMode = runtimeRef.current.mode;
    if (currentMode === 'heat') {
      const hs = heatSolverRef.current;
      if (!hs) return;
      const hp = hs.getParams();
      renderHeatFieldToImageData(
        imageData,
        hs.nx,
        hs.ny,
        hs.temp,
        hs.cellType,
        hp.tCold,
        hp.tHot
      );
      offCtx.putImageData(imageData, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(offscreen, 0, 0, canvas.width, canvas.height);
    } else {
      const ws = waveSolverRef.current;
      if (!ws) return;
      renderWaveFieldToImageData(imageData, ws.nx, ws.ny, ws.uCurr, ws.wall, 0.75);
      offCtx.putImageData(imageData, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(offscreen, 0, 0, canvas.width, canvas.height);

      // Highlight active continuous harmonic emitters on canvas
      const wp = ws.getParams();
      if (wp.sourceEnabled && ws.sources.length > 0) {
        const sxScale = canvas.width / ws.nx;
        const syScale = canvas.height / ws.ny;
        ctx.save();
        ctx.strokeStyle = 'rgba(103, 232, 249, 0.85)';
        ctx.fillStyle = 'rgba(34, 211, 238, 0.9)';
        ctx.lineWidth = 2.5;
        for (const src of ws.sources) {
          if (src.type === 'line') {
            ctx.beginPath();
            ctx.moveTo((src.x + 0.5) * sxScale, (src.y0 + 0.5) * syScale);
            ctx.lineTo((src.x + 0.5) * sxScale, ((src.y1 ?? src.y0) + 0.5) * syScale);
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.arc((src.x + 0.5) * sxScale, (src.y0 + 0.5) * syScale, 5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // Faint absorbing boundary indicator frame when absorbingBoundary is ON
      if (wp.absorbingBoundary) {
        const marginX = (14 / ws.nx) * canvas.width;
        const marginY = (14 / ws.ny) * canvas.height;
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.lineWidth = 1;
        ctx.strokeRect(marginX, marginY, canvas.width - 2 * marginX, canvas.height - 2 * marginY);
        ctx.restore();
      }
    }
  }, []);

  // Initialize both solvers once on mount
  useEffect(() => {
    const hs = new HeatSolver2D(GRID_NX, GRID_NY, HEAT_DOMAIN_WIDTH_M, DEFAULT_HEAT_PRESET.params);
    DEFAULT_HEAT_PRESET.setup(hs);
    hs.step(20);
    heatSolverRef.current = hs;

    const ws = new WaveSolver2D(GRID_NX, GRID_NY, WAVE_DOMAIN_WIDTH_M, DEFAULT_WAVE_PRESET.params);
    DEFAULT_WAVE_PRESET.setup(ws);
    ws.step(10);
    waveSolverRef.current = ws;

    const off = document.createElement('canvas');
    off.width = GRID_NX;
    off.height = GRID_NY;
    offscreenRef.current = off;
    const offCtx = off.getContext('2d');
    if (offCtx) {
      imageDataRef.current = offCtx.createImageData(GRID_NX, GRID_NY);
    }

    setHeatDiag(hs.getDiagnostics());
    setWaveDiag(ws.getDiagnostics());
    drawFrame();
  }, [drawFrame]);

  // 60 FPS animation loop
  useEffect(() => {
    let rafId = 0;
    let frameCount = 0;
    let lastFpsTime = performance.now();
    let lastHudTime = performance.now();

    const tick = (now: number) => {
      const m = runtimeRef.current.mode;
      if (runtimeRef.current.isRunning) {
        if (m === 'heat' && heatSolverRef.current) {
          const ok = heatSolverRef.current.step(HEAT_SUBSTEPS);
          if (!ok) {
            runtimeRef.current.isRunning = false;
            setIsRunning(false);
          }
        } else if (m === 'wave' && waveSolverRef.current) {
          const ok = waveSolverRef.current.step(WAVE_SUBSTEPS);
          if (!ok) {
            runtimeRef.current.isRunning = false;
            setIsRunning(false);
          }
        }
      }

      drawFrame();

      frameCount++;
      if (now - lastFpsTime >= 500) {
        const fps = Math.round((frameCount * 1000) / (now - lastFpsTime));
        onFpsUpdate(fps);
        frameCount = 0;
        lastFpsTime = now;
      }

      if (now - lastHudTime >= 160) {
        if (m === 'heat' && heatSolverRef.current) {
          const d = heatSolverRef.current.getDiagnostics();
          setHeatDiag(d);
          if (!d.isStable) {
            onStatusChange({ label: '수치 발산 감지', tone: 'error' });
          } else if (d.cflClamped) {
            onStatusChange({
              label: `CFL 제한 활성 · r=${d.cflValue.toFixed(3)}`,
              tone: 'warn',
            });
          } else {
            onStatusChange({
              label: `FDM 안정 · r=${d.cflValue.toFixed(3)} ≤ 0.25`,
              tone: 'ok',
            });
          }
        } else if (m === 'wave' && waveSolverRef.current) {
          const d = waveSolverRef.current.getDiagnostics();
          setWaveDiag(d);
          if (!d.isStable) {
            onStatusChange({ label: '수치 발산 감지', tone: 'error' });
          } else if (d.cflClamped) {
            onStatusChange({
              label: `CFL 제한 활성 · ${d.cflValue.toFixed(3)}`,
              tone: 'warn',
            });
          } else {
            onStatusChange({
              label: `FDM 안정 · CFL=${d.cflValue.toFixed(3)} ≤ 0.707`,
              tone: 'ok',
            });
          }
        }
        lastHudTime = now;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [drawFrame, onFpsUpdate, onStatusChange]);

  // Preset & Mode handlers
  const handleApplyHeatPreset = (preset: HeatPreset) => {
    runtimeRef.current.activeHeatPreset = preset;
    setActivePresetId(preset.id);
    setHeatParams({ ...preset.params });
    const hs = heatSolverRef.current;
    if (hs) {
      hs.updateParams(preset.params);
      preset.setup(hs);
      setHeatDiag(hs.getDiagnostics());
    }
    setIsRunning(true);
    drawFrame();
  };

  const handleApplyWavePreset = (preset: WavePreset) => {
    runtimeRef.current.activeWavePreset = preset;
    setActivePresetId(preset.id);
    setWaveParams({ ...preset.params });
    const ws = waveSolverRef.current;
    if (ws) {
      ws.updateParams(preset.params);
      preset.setup(ws);
      setWaveDiag(ws.getDiagnostics());
    }
    setIsRunning(true);
    drawFrame();
  };

  const handleModeChange = (nextMode: PdeMode) => {
    setMode(nextMode);
    runtimeRef.current.mode = nextMode;
    setProbe(null);
    if (nextMode === 'heat') {
      setActivePresetId(runtimeRef.current.activeHeatPreset.id);
      if (heatSolverRef.current) setHeatDiag(heatSolverRef.current.getDiagnostics());
    } else {
      setActivePresetId(runtimeRef.current.activeWavePreset.id);
      if (waveSolverRef.current) setWaveDiag(waveSolverRef.current.getDiagnostics());
    }
    drawFrame();
  };

  const handleStepOnce = () => {
    if (runtimeRef.current.mode === 'heat' && heatSolverRef.current) {
      heatSolverRef.current.step(2);
      setHeatDiag(heatSolverRef.current.getDiagnostics());
    } else if (runtimeRef.current.mode === 'wave' && waveSolverRef.current) {
      waveSolverRef.current.step(1);
      setWaveDiag(waveSolverRef.current.getDiagnostics());
    }
    drawFrame();
  };

  const handleReset = () => {
    if (runtimeRef.current.mode === 'heat' && heatSolverRef.current) {
      heatSolverRef.current.resetField();
      setHeatDiag(heatSolverRef.current.getDiagnostics());
    } else if (runtimeRef.current.mode === 'wave' && waveSolverRef.current) {
      waveSolverRef.current.resetWave();
      setWaveDiag(waveSolverRef.current.getDiagnostics());
    }
    setIsRunning(true);
    drawFrame();
  };

  const handleResetSettings = () => {
    setBrushRadius(4);
    if (runtimeRef.current.mode === 'heat') {
      setHeatTool('hot');
      handleApplyHeatPreset(DEFAULT_HEAT_PRESET);
    } else {
      setWaveTool('pulse');
      handleApplyWavePreset(DEFAULT_WAVE_PRESET);
    }
  };

  const handleClearCanvas = () => {
    setActivePresetId('');
    if (runtimeRef.current.mode === 'heat' && heatSolverRef.current) {
      heatSolverRef.current.clearAllCells();
      setHeatDiag(heatSolverRef.current.getDiagnostics());
    } else if (runtimeRef.current.mode === 'wave' && waveSolverRef.current) {
      waveSolverRef.current.clearWalls();
      waveSolverRef.current.sources = [];
      waveSolverRef.current.resetWave();
      setWaveDiag(waveSolverRef.current.getDiagnostics());
    }
    drawFrame();
  };

  // Pointer interaction on PDE canvas
  const pointerToGrid = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return [
      ((e.clientX - rect.left) / rect.width) * GRID_NX,
      ((e.clientY - rect.top) / rect.height) * GRID_NY,
    ];
  };

  const updateProbeAt = (gx: number, gy: number) => {
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    if (ix < 0 || ix >= GRID_NX || iy < 0 || iy >= GRID_NY) {
      setProbe(null);
      return;
    }
    const idx = iy * GRID_NX + ix;
    if (runtimeRef.current.mode === 'heat' && heatSolverRef.current) {
      const hs = heatSolverRef.current;
      const ct = hs.cellType[idx];
      const tag =
        ct === HEAT_CELL_HOT
          ? '고온 열원'
          : ct === HEAT_CELL_COLD
            ? '저온 냉각원'
            : ct === HEAT_CELL_INSULATOR
              ? '단열벽'
              : undefined;
      const tC = hs.temp[idx];
      setProbe({
        xMeters: ix * hs.dxMeters,
        yMeters: iy * hs.dxMeters,
        valueLabel:
          ct === HEAT_CELL_INSULATOR
            ? '단열 (∂T/∂n = 0)'
            : `T = ${tC.toFixed(1)} °C (${(tC + 273.15).toFixed(1)} K)`,
        tag,
      });
    } else if (runtimeRef.current.mode === 'wave' && waveSolverRef.current) {
      const ws = waveSolverRef.current;
      const isWall = ws.wall[idx] === 1;
      setProbe({
        xMeters: ix * ws.dxMeters,
        yMeters: iy * ws.dxMeters,
        valueLabel: isWall ? '반사 벽 (u = 0)' : `u = ${ws.uCurr[idx].toFixed(3)} m`,
        tag: isWall ? 'Wall' : undefined,
      });
    }
  };

  const applyBrushAt = (x0: number, y0: number, x1: number, y1: number, rightClick: boolean) => {
    if (runtimeRef.current.mode === 'heat' && heatSolverRef.current) {
      const hs = heatSolverRef.current;
      const cellMap: Record<HeatTool, HeatCellType> = {
        hot: HEAT_CELL_HOT,
        cold: HEAT_CELL_COLD,
        insulator: HEAT_CELL_INSULATOR,
        erase: HEAT_CELL_FREE,
      };
      const targetType = rightClick ? HEAT_CELL_FREE : cellMap[heatTool];
      hs.paintBrush(x0, y0, x1, y1, brushRadius, targetType);
    } else if (runtimeRef.current.mode === 'wave' && waveSolverRef.current) {
      const ws = waveSolverRef.current;
      if (rightClick || waveTool === 'erase') {
        ws.paintWallBrush(x0, y0, x1, y1, brushRadius, false);
      } else if (waveTool === 'wall') {
        ws.paintWallBrush(x0, y0, x1, y1, brushRadius, true);
      } else if (waveTool === 'pulse') {
        ws.injectPulse(x1, y1, 1.15, Math.max(2.0, brushRadius * 0.65));
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = pointerToGrid(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rightClick = e.button === 2;

    if (runtimeRef.current.mode === 'wave' && waveTool === 'slit' && !rightClick) {
      waveSolverRef.current?.stampSlitBarrier(pt[0], 2, 7, 26, 3);
      setActivePresetId('');
      drawFrame();
      return;
    }

    dragRef.current = {
      active: true,
      rightClick,
      lastX: pt[0],
      lastY: pt[1],
    };
    applyBrushAt(pt[0], pt[1], pt[0], pt[1], rightClick);
    if (!runtimeRef.current.isRunning) drawFrame();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = pointerToGrid(e);
    if (!pt) return;
    updateProbeAt(pt[0], pt[1]);

    if (!dragRef.current.active) return;
    applyBrushAt(
      dragRef.current.lastX,
      dragRef.current.lastY,
      pt[0],
      pt[1],
      dragRef.current.rightClick
    );
    dragRef.current.lastX = pt[0];
    dragRef.current.lastY = pt[1];
    if (!runtimeRef.current.isRunning) drawFrame();
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handlePointerLeave = () => {
    dragRef.current.active = false;
    setProbe(null);
  };

  // Current CFL summary for live stability meter card
  const cflCurrent = mode === 'heat' ? heatDiag?.cflValue ?? 0 : waveDiag?.cflValue ?? 0;
  const cflLimit = mode === 'heat' ? 0.25 : Math.SQRT1_2;
  const cflClamped = mode === 'heat' ? Boolean(heatDiag?.cflClamped) : Boolean(waveDiag?.cflClamped);
  const cflPct = Math.min(100, (cflCurrent / cflLimit) * 100);
  const dtEffMs =
    (mode === 'heat' ? heatDiag?.dtEffective ?? 0 : waveDiag?.dtEffective ?? 0) * 1000;
  const dtMaxMs =
    (mode === 'heat' ? heatDiag?.dtMaxSafe ?? 0 : waveDiag?.dtMaxSafe ?? 0) * 1000;
  const isStable = mode === 'heat' ? heatDiag?.isStable ?? true : waveDiag?.isStable ?? true;

  return (
    <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-y-auto md:overflow-hidden">
      {/* Left Main Area (70~75%) */}
      <section className="flex-1 min-w-0 min-h-[360px] md:min-h-0 bg-slate-950 p-3 sm:p-4 flex flex-col gap-3 overflow-hidden">
        {/* Live Telemetry Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono shrink-0 select-none">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-slate-300">
              t ={' '}
              <strong className="text-cyan-300">
                {formatNumber(
                  mode === 'heat' ? heatDiag?.simTimeSec ?? 0 : waveDiag?.simTimeSec ?? 0,
                  2
                )}
              </strong>{' '}
              s
            </span>

            <span
              className={`px-2.5 py-1 rounded-md border ${
                cflClamped
                  ? 'bg-amber-950/60 border-amber-500/40 text-amber-200'
                  : 'bg-slate-900 border-slate-800 text-slate-300'
              }`}
            >
              {mode === 'heat' ? 'r (CFL)' : 'CFL'} ={' '}
              <strong className={cflClamped ? 'text-amber-300' : 'text-emerald-300'}>
                {cflCurrent.toFixed(3)}
              </strong>{' '}
              <span className="text-slate-500">/ {cflLimit.toFixed(3)}</span>
            </span>

            {mode === 'heat' ? (
              <span className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-slate-300">
                T<sub>avg</sub> ={' '}
                <strong className="text-amber-300">
                  {(heatDiag?.meanTempC ?? 20).toFixed(1)}
                </strong>{' '}
                °C
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-slate-300">
                λ ={' '}
                <strong className="text-cyan-300">
                  {((waveDiag?.wavelengthMeters ?? 0) * 100).toFixed(1)}
                </strong>{' '}
                cm · Δx = 1.0 cm
              </span>
            )}
          </div>

          {probe && (
            <div className="px-2.5 py-1 rounded-md bg-cyan-950/50 border border-cyan-500/30 text-cyan-200 tabular-nums">
              ({(probe.xMeters * 100).toFixed(1)}, {(probe.yMeters * 100).toFixed(1)}) cm ·{' '}
              {probe.valueLabel}
            </div>
          )}
        </div>

        {/* Main Interactive PDE Canvas */}
        <div className="relative flex-1 min-h-0 rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden flex items-center justify-center shadow-2xl">
          <canvas
            ref={canvasRef}
            width={1000}
            height={640}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerLeave}
            onContextMenu={(e) => e.preventDefault()}
            className="w-full h-full max-h-full object-contain cursor-crosshair touch-none select-none"
          />

          {!isStable && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3.5 py-2 rounded-lg bg-rose-950/90 border border-rose-500/50 text-rose-200 text-xs shadow-lg">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>수치 불안정이 감지되어 자동 일시정지되었습니다.</span>
              <button
                type="button"
                onClick={handleReset}
                className="ml-1 px-2 py-0.5 rounded bg-rose-500 text-slate-950 font-semibold hover:bg-rose-400 cursor-pointer"
              >
                리셋
              </button>
            </div>
          )}

          {isStable && cflClamped && (
            <div className="absolute top-3 right-3 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-950/85 border border-amber-500/40 text-amber-200 text-[11px] backdrop-blur">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                CFL 자동 제한 활성: Δt = {dtEffMs.toFixed(2)} ms (상한 {dtMaxMs.toFixed(2)} ms)
              </span>
            </div>
          )}

          {/* Bottom-Left Brush Hint */}
          <div className="absolute bottom-3 left-3 hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-slate-800/80 text-[11px] text-slate-400 backdrop-blur pointer-events-none">
            {mode === 'heat' ? (
              <span>좌클릭 드래그: 열원/단열벽 그리기 · 우클릭: 지우기</span>
            ) : (
              <span>
                {waveTool === 'slit'
                  ? '좌클릭: 클릭한 X 위치에 이중 슬릿 벽 배치 · 우클릭: 지우기'
                  : '좌클릭 드래그: 파동 생성/벽 그리기 · 우클릭: 벽 지우기'}
              </span>
            )}
          </div>

          {/* Bottom-Right Colorbar Legend */}
          <div className="absolute bottom-3 right-3 pointer-events-none">
            {mode === 'heat' ? (
              <ColorbarLegend
                title="온도 분포 (T)"
                unit="°C"
                minLabel={`${heatParams.tCold.toFixed(0)}`}
                midLabel={`${((heatParams.tCold + heatParams.tHot) * 0.5).toFixed(0)}`}
                maxLabel={`${heatParams.tHot.toFixed(0)}`}
                gradientCss={THERMAL_GRADIENT_CSS}
              />
            ) : (
              <ColorbarLegend
                title="파동 변위 (u)"
                unit="m"
                minLabel="-0.75"
                midLabel="0.00"
                maxLabel="+0.75"
                gradientCss={WAVE_GRADIENT_CSS}
              />
            )}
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
        theory={mode === 'heat' ? HEAT_THEORY : WAVE_THEORY}
      >
        {/* 1. PDE Mode Switcher */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            편미분방정식 (PDE) 모드
          </h2>
          <div className="grid grid-cols-2 gap-1.5 bg-slate-950/80 p-1 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => handleModeChange('wave')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === 'wave'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Waves className="w-3.5 h-3.5" />
              2D 파동
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('heat')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === 'heat'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-500/35'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              2D 열전도
            </button>
          </div>
        </section>

        {/* 2. Live CFL Stability Monitor */}
        <section className="rounded-lg bg-slate-950/80 border border-slate-800 p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-300">
              CFL 수치 안정성 모니터
            </span>
            <span
              className={`font-mono font-semibold ${
                cflClamped ? 'text-amber-300' : 'text-emerald-300'
              }`}
            >
              {cflCurrent.toFixed(3)} / {cflLimit.toFixed(3)}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-150 ${
                cflClamped
                  ? 'bg-amber-400'
                  : cflPct > 80
                    ? 'bg-cyan-400'
                    : 'bg-emerald-400'
              }`}
              style={{ width: `${cflPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
            <span>Δt_eff = {dtEffMs.toFixed(2)} ms</span>
            <span>{cflClamped ? '자동 제한 활성' : '안정 영역 유지'}</span>
          </div>
        </section>

        {/* 3. Presets */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            추천 프리셋
          </h2>
          <div className="grid grid-cols-1 gap-1.5">
            {mode === 'heat'
              ? HEAT_PRESETS.map((preset) => {
                  const active = activePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyHeatPreset(preset)}
                      className={`text-left px-3 py-2 rounded-lg border transition-all cursor-pointer ${
                        active
                          ? 'bg-amber-500/12 border-amber-500/45 text-amber-100'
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
              : WAVE_PRESETS.map((preset) => {
                  const active = activePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyWavePreset(preset)}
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

        {/* 4. Mouse Brush Tools */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              마우스 브러시 도구
            </h2>
            <button
              type="button"
              onClick={handleClearCanvas}
              className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-300 cursor-pointer"
              title="캔버스의 모든 벽/열원 초기화"
            >
              <Trash2 className="w-3 h-3" />
              비우기
            </button>
          </div>

          {mode === 'heat' ? (
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'hot', label: '고온 열원 (Hot)', icon: Flame, tone: 'amber' },
                  { id: 'cold', label: '저온 냉각원 (Cold)', icon: Snowflake, tone: 'cyan' },
                  { id: 'insulator', label: '단열벽 (Insulator)', icon: Shield, tone: 'slate' },
                  { id: 'erase', label: '지우개', icon: Eraser, tone: 'rose' },
                ] as const
              ).map((tool) => {
                const Icon = tool.icon;
                const active = heatTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => setHeatTool(tool.id)}
                    className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'bg-cyan-500/15 text-cyan-200 border-cyan-500/45'
                        : 'bg-slate-950/70 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{tool.label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'pulse', label: '점 파원 (Pulse)', icon: Radio },
                  { id: 'wall', label: '반사 벽 (Wall)', icon: Square },
                  { id: 'slit', label: '이중 슬릿 배치', icon: Columns2 },
                  { id: 'erase', label: '벽 지우개', icon: Eraser },
                ] as const
              ).map((tool) => {
                const Icon = tool.icon;
                const active = waveTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => setWaveTool(tool.id)}
                    className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'bg-cyan-500/15 text-cyan-200 border-cyan-500/45'
                        : 'bg-slate-950/70 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{tool.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <SliderControl
            label="브러시 반경"
            value={brushRadius}
            min={1}
            max={12}
            step={1}
            unit="cell"
            decimals={0}
            onChange={setBrushRadius}
          />
        </section>

        {/* 5. Physical & Numerical Parameters (SI Units) */}
        <section className="space-y-3.5">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            물리 · 수치 파라미터 (SI 단위)
          </h2>

          {mode === 'heat' ? (
            <>
              <SliderControl
                label="열확산계수"
                symbol="α"
                value={heatParams.alpha * 1e5}
                min={1.0}
                max={15.0}
                step={0.5}
                unit="×10⁻⁵ m²/s"
                decimals={1}
                hint="Al 9.7 · Cu 11.1"
                onChange={(v) => {
                  setHeatParams((p) => ({ ...p, alpha: v * 1e-5 }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="요청 시간 간격"
                symbol="Δt"
                value={heatParams.dtRequested * 1000}
                min={0.5}
                max={15.0}
                step={0.5}
                unit="ms"
                decimals={1}
                hint={`안전 상한 ${dtMaxMs.toFixed(1)} ms`}
                onChange={(v) => {
                  setHeatParams((p) => ({ ...p, dtRequested: v / 1000 }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="고온 열원 온도"
                symbol="T_hot"
                value={heatParams.tHot}
                min={40}
                max={200}
                step={5}
                unit="°C"
                decimals={0}
                onChange={(v) => {
                  setHeatParams((p) => ({ ...p, tHot: v }));
                  setActivePresetId('');
                }}
              />
            </>
          ) : (
            <>
              <SliderControl
                label="파동 전파 속도"
                symbol="c"
                value={waveParams.waveSpeed}
                min={0.3}
                max={2.0}
                step={0.05}
                unit="m/s"
                decimals={2}
                onChange={(v) => {
                  setWaveParams((p) => ({ ...p, waveSpeed: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="요청 시간 간격"
                symbol="Δt"
                value={waveParams.dtRequested * 1000}
                min={1.0}
                max={14.0}
                step={0.5}
                unit="ms"
                decimals={1}
                hint={`안전 상한 ${dtMaxMs.toFixed(1)} ms`}
                onChange={(v) => {
                  setWaveParams((p) => ({ ...p, dtRequested: v / 1000 }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="연속 파원 진동수"
                symbol="f"
                value={waveParams.sourceFrequencyHz}
                min={2.0}
                max={14.0}
                step={0.5}
                unit="Hz"
                decimals={1}
                onChange={(v) => {
                  setWaveParams((p) => ({ ...p, sourceFrequencyHz: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="매질 감쇠"
                symbol="γ"
                value={waveParams.damping}
                min={0.0}
                max={1.5}
                step={0.02}
                unit="1/s"
                decimals={2}
                onChange={(v) => {
                  setWaveParams((p) => ({ ...p, damping: v }));
                  setActivePresetId('');
                }}
              />

              <div className="space-y-2 pt-1">
                <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950/70 border border-slate-800 cursor-pointer hover:border-slate-700">
                  <span className="text-xs text-slate-200">
                    경계 흡수 (Absorbing Sponge)
                  </span>
                  <input
                    type="checkbox"
                    checked={waveParams.absorbingBoundary}
                    onChange={(e) =>
                      setWaveParams((p) => ({ ...p, absorbingBoundary: e.target.checked }))
                    }
                    className="accent-cyan-400 w-4 h-4 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950/70 border border-slate-800 cursor-pointer hover:border-slate-700">
                  <span className="text-xs text-slate-200">
                    연속 조화 파원 활성화
                  </span>
                  <input
                    type="checkbox"
                    checked={waveParams.sourceEnabled}
                    onChange={(e) =>
                      setWaveParams((p) => ({ ...p, sourceEnabled: e.target.checked }))
                    }
                    className="accent-cyan-400 w-4 h-4 cursor-pointer"
                  />
                </label>
              </div>
            </>
          )}
        </section>
      </ControlPanel>
    </div>
  );
}
