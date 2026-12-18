import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Circle,
  Eraser,
  Layers,
  Pencil,
  Plane,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { ControlPanel } from '../../components/layout/ControlPanel';
import { SliderControl } from '../../components/common/SliderControl';
import { ColorbarLegend } from '../../components/common/ColorbarLegend';
import { LbmSolver, TAU_MIN, type LbmDiagnostics } from './lbmSolver';
import {
  applyObstacleShape,
  renderBrushStrokeToCanvas,
  renderObstacleShapeToCanvas,
  stampBrushStroke,
  type ObstacleShape,
} from './obstacles';
import {
  RDBU_GRADIENT_CSS,
  VIRIDIS_GRADIENT_CSS,
  renderFieldToImageData,
  type FluidColorMode,
} from './colormaps';
import { TracerSystem, drawStreamlines, type OverlayMode } from './tracers';
import {
  FLUID_PRESETS,
  FLUID_THEORY,
  GRID_RESOLUTIONS,
  type FluidPreset,
  type GridResolutionId,
} from './presets';
import { formatNumber } from '../../utils/format';

interface FluidSimulatorProps {
  onFpsUpdate: (fps: number) => void;
  onStatusChange: (badge: { label: string; tone: 'ok' | 'warn' | 'error' }) => void;
}

interface ProbeInfo {
  xMeters: number;
  yMeters: number;
  speedPhys: number;
  vorticityPhys: number;
  isSolid: boolean;
}

const DEFAULT_PRESET = FLUID_PRESETS[1]; // 카르만 와열 (Re=120)
const DISPLAY_WIDTH = 1250;
const DISPLAY_HEIGHT = 500;

export function FluidSimulator({ onFpsUpdate, onStatusChange }: FluidSimulatorProps) {
  // UI controls state
  const [isRunning, setIsRunning] = useState(true);
  const [activePresetId, setActivePresetId] = useState<string>(DEFAULT_PRESET.id);
  const [reynolds, setReynolds] = useState(DEFAULT_PRESET.reynolds);
  const [uInPhys, setUInPhys] = useState(DEFAULT_PRESET.uInPhys);
  const [resolutionId, setResolutionId] = useState<GridResolutionId>('medium');
  const [shape, setShape] = useState<ObstacleShape>(DEFAULT_PRESET.shape);
  const [angleOfAttackDeg, setAngleOfAttackDeg] = useState(DEFAULT_PRESET.angleOfAttackDeg);
  const [colorMode, setColorMode] = useState<FluidColorMode>(DEFAULT_PRESET.colorMode);
  const [overlayMode, setOverlayMode] = useState<OverlayMode>(DEFAULT_PRESET.overlayMode);
  const [brushMode, setBrushMode] = useState<'draw' | 'erase'>('draw');
  const [brushRadius, setBrushRadius] = useState(3);

  // Throttled HUD telemetry
  const [diagnostics, setDiagnostics] = useState<LbmDiagnostics | null>(null);
  const [colorbarRange, setColorbarRange] = useState<{ min: number; max: number }>({
    min: -50,
    max: 50,
  });
  const [probe, setProbe] = useState<ProbeInfo | null>(null);

  // Refs for 60 FPS animation loop (decoupled from React renders)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const obstacleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageDataRef = useRef<ImageData | null>(null);
  const solverRef = useRef<LbmSolver | null>(null);
  const tracersRef = useRef<TracerSystem>(new TracerSystem(460));

  const runtimeRef = useRef({
    isRunning: true,
    colorMode: DEFAULT_PRESET.colorMode as FluidColorMode,
    overlayMode: DEFAULT_PRESET.overlayMode as OverlayMode,
    substepsPerFrame: GRID_RESOLUTIONS[1].substepsPerFrame,
  });

  const dragRef = useRef<{
    active: boolean;
    erasing: boolean;
    lastX: number;
    lastY: number;
  }>({ active: false, erasing: false, lastX: 0, lastY: 0 });

  // Sync runtime refs with lightweight React controls
  useEffect(() => {
    runtimeRef.current.isRunning = isRunning;
  }, [isRunning]);

  useEffect(() => {
    runtimeRef.current.colorMode = colorMode;
  }, [colorMode]);

  useEffect(() => {
    runtimeRef.current.overlayMode = overlayMode;
  }, [overlayMode]);

  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    const solver = solverRef.current;
    const offscreen = offscreenRef.current;
    const imageData = imageDataRef.current;
    if (!canvas || !solver || !offscreen || !imageData) return;

    const ctx = canvas.getContext('2d');
    const offCtx = offscreen.getContext('2d');
    if (!ctx || !offCtx) return;

    const { colorMode: mode, overlayMode: overlay } = runtimeRef.current;
    const rangeLb = renderFieldToImageData(
      imageData,
      solver.nx,
      solver.ny,
      mode,
      solver.curl,
      solver.speed,
      solver.solid,
      solver.getLatticeVelocity()
    );
    offCtx.putImageData(imageData, 0, 0);

    // Upscale smoothly onto display canvas
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(offscreen, 0, 0, canvas.width, canvas.height);

    const scaleX = canvas.width / solver.nx;
    const scaleY = canvas.height / solver.ny;

    if (overlay === 'tracers') {
      tracersRef.current.draw(ctx, scaleX, scaleY);
    } else if (overlay === 'streamlines') {
      drawStreamlines(ctx, solver, scaleX, scaleY, 17);
    }

    // Composite crisp high-resolution vector obstacle layer on top of flow & overlays
    const obsCanvas = obstacleCanvasRef.current;
    if (obsCanvas) {
      ctx.drawImage(obsCanvas, 0, 0, canvas.width, canvas.height);
    }

    // Subtle wind-tunnel walls (top/bottom) and inlet flow arrows
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 1);
    ctx.lineTo(canvas.width, 1);
    ctx.moveTo(0, canvas.height - 1);
    ctx.lineTo(canvas.width, canvas.height - 1);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(34, 211, 238, 0.4)';
    ctx.lineWidth = 1.2;
    const arrowCount = 7;
    for (let i = 0; i < arrowCount; i++) {
      const ay = ((i + 0.5) / arrowCount) * canvas.height;
      ctx.beginPath();
      ctx.moveTo(6, ay);
      ctx.lineTo(18, ay);
      ctx.lineTo(14, ay - 3);
      ctx.moveTo(18, ay);
      ctx.lineTo(14, ay + 3);
      ctx.stroke();
    }
    ctx.restore();

    // Return physical colorbar bounds for throttled UI update
    const scale =
      mode === 'vorticity' ? solver.getVorticityScalePhys() : solver.getSpeedScalePhys();
    return {
      min: rangeLb.minLb * scale,
      max: rangeLb.maxLb * scale,
    };
  }, []);

  // Build / rebuild solver when resolution changes
  const initSolver = useCallback(
    (
      resId: GridResolutionId,
      re: number,
      uIn: number,
      obsShape: ObstacleShape,
      aoa: number
    ) => {
      const res = GRID_RESOLUTIONS.find((r) => r.id === resId) ?? GRID_RESOLUTIONS[1];
      runtimeRef.current.substepsPerFrame = res.substepsPerFrame;

      const solver = new LbmSolver(res.nx, res.ny, {
        reynolds: re,
        uInPhys: uIn,
        charLengthLat: res.ny * 0.17,
      });

      const charL = applyObstacleShape(solver, {
        shape: obsShape,
        angleOfAttackDeg: aoa,
      });
      solver.updateParams({ charLengthLat: charL });
      solver.resetFlow();
      // Warm up a few steps so initial frame already has valid velocity/vorticity
      solver.step(4);

      solverRef.current = solver;
      tracersRef.current.reset(res.nx, res.ny);

      // Prepare offscreen ImageData matching exact lattice dimensions
      const off = document.createElement('canvas');
      off.width = res.nx;
      off.height = res.ny;
      offscreenRef.current = off;
      const offCtx = off.getContext('2d');
      if (offCtx) {
        imageDataRef.current = offCtx.createImageData(res.nx, res.ny);
      }

      // Prepare high-resolution vector obstacle overlay canvas
      const obsCanvas = document.createElement('canvas');
      obsCanvas.width = DISPLAY_WIDTH;
      obsCanvas.height = DISPLAY_HEIGHT;
      obstacleCanvasRef.current = obsCanvas;
      const obsCtx = obsCanvas.getContext('2d');
      if (obsCtx) {
        renderObstacleShapeToCanvas(obsCtx, DISPLAY_WIDTH, DISPLAY_HEIGHT, res.nx, res.ny, {
          shape: obsShape,
          angleOfAttackDeg: aoa,
        });
      }

      const diag = solver.getDiagnostics();
      setDiagnostics(diag);
      const range = drawFrame();
      if (range) setColorbarRange(range);
    },
    [drawFrame]
  );

  // Initial mount
  useEffect(() => {
    initSolver(
      resolutionId,
      DEFAULT_PRESET.reynolds,
      DEFAULT_PRESET.uInPhys,
      DEFAULT_PRESET.shape,
      DEFAULT_PRESET.angleOfAttackDeg
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update solver physics params smoothly without resetting flow when sliders move
  useEffect(() => {
    const solver = solverRef.current;
    if (!solver) return;
    solver.updateParams({ reynolds, uInPhys });
  }, [reynolds, uInPhys]);

  // Main 60 FPS requestAnimationFrame simulation & rendering loop
  useEffect(() => {
    let rafId = 0;
    let frameCount = 0;
    let lastFpsTime = performance.now();
    let lastHudTime = performance.now();

    const tick = (now: number) => {
      const solver = solverRef.current;
      if (solver) {
        if (runtimeRef.current.isRunning) {
          const ok = solver.step(runtimeRef.current.substepsPerFrame);
          if (!ok) {
            runtimeRef.current.isRunning = false;
            setIsRunning(false);
          } else if (runtimeRef.current.overlayMode === 'tracers') {
            tracersRef.current.update(solver, 4.2);
          }
        }

        const range = drawFrame();

        frameCount++;
        if (now - lastFpsTime >= 500) {
          const fps = Math.round((frameCount * 1000) / (now - lastFpsTime));
          onFpsUpdate(fps);
          frameCount = 0;
          lastFpsTime = now;
        }

        if (now - lastHudTime >= 180) {
          const diag = solver.getDiagnostics();
          setDiagnostics(diag);
          if (range) setColorbarRange(range);

          if (!diag.isStable) {
            onStatusChange({ label: '수치 발산 감지 — 자동 정지', tone: 'error' });
          } else if (diag.tauClamped) {
            onStatusChange({
              label: `τ 하한 보호 (${diag.tau.toFixed(3)})`,
              tone: 'warn',
            });
          } else {
            onStatusChange({
              label: `LBM 안정 · τ=${diag.tau.toFixed(3)}`,
              tone: 'ok',
            });
          }
          lastHudTime = now;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [drawFrame, onFpsUpdate, onStatusChange]);

  // Handlers
  const handleResolutionChange = (nextRes: GridResolutionId) => {
    setResolutionId(nextRes);
    initSolver(nextRes, reynolds, uInPhys, shape, angleOfAttackDeg);
  };

  const handleShapeChange = (nextShape: ObstacleShape) => {
    setShape(nextShape);
    setActivePresetId('');
    const solver = solverRef.current;
    if (!solver) return;
    const charL = applyObstacleShape(solver, {
      shape: nextShape,
      angleOfAttackDeg,
    });
    const obsCtx = obstacleCanvasRef.current?.getContext('2d');
    if (obsCtx) {
      renderObstacleShapeToCanvas(obsCtx, DISPLAY_WIDTH, DISPLAY_HEIGHT, solver.nx, solver.ny, {
        shape: nextShape,
        angleOfAttackDeg,
      });
    }
    solver.updateParams({ charLengthLat: charL });
    solver.resetFlow();
    tracersRef.current.reset(solver.nx, solver.ny);
    drawFrame();
  };

  const handleAngleChange = (nextAngle: number) => {
    setAngleOfAttackDeg(nextAngle);
    setActivePresetId('');
    const solver = solverRef.current;
    if (!solver || shape !== 'airfoil') return;
    const charL = applyObstacleShape(solver, {
      shape: 'airfoil',
      angleOfAttackDeg: nextAngle,
    });
    const obsCtx = obstacleCanvasRef.current?.getContext('2d');
    if (obsCtx) {
      renderObstacleShapeToCanvas(obsCtx, DISPLAY_WIDTH, DISPLAY_HEIGHT, solver.nx, solver.ny, {
        shape: 'airfoil',
        angleOfAttackDeg: nextAngle,
      });
    }
    solver.updateParams({ charLengthLat: charL });
    solver.resetFlow();
    drawFrame();
  };

  const handleApplyPreset = (preset: FluidPreset) => {
    setActivePresetId(preset.id);
    setReynolds(preset.reynolds);
    setUInPhys(preset.uInPhys);
    setShape(preset.shape);
    setAngleOfAttackDeg(preset.angleOfAttackDeg);
    setColorMode(preset.colorMode);
    setOverlayMode(preset.overlayMode);
    setIsRunning(true);

    initSolver(
      resolutionId,
      preset.reynolds,
      preset.uInPhys,
      preset.shape,
      preset.angleOfAttackDeg
    );
  };

  const handleStepOnce = () => {
    const solver = solverRef.current;
    if (!solver) return;
    solver.step(1);
    if (runtimeRef.current.overlayMode === 'tracers') {
      tracersRef.current.update(solver, 1.5);
    }
    const range = drawFrame();
    if (range) setColorbarRange(range);
    setDiagnostics(solver.getDiagnostics());
  };

  const handleReset = () => {
    const solver = solverRef.current;
    if (!solver) return;
    const charL = applyObstacleShape(solver, { shape, angleOfAttackDeg });
    const obsCtx = obstacleCanvasRef.current?.getContext('2d');
    if (obsCtx) {
      renderObstacleShapeToCanvas(obsCtx, DISPLAY_WIDTH, DISPLAY_HEIGHT, solver.nx, solver.ny, {
        shape,
        angleOfAttackDeg,
      });
    }
    solver.updateParams({ charLengthLat: charL, reynolds, uInPhys });
    solver.resetFlow();
    solver.step(4);
    tracersRef.current.reset(solver.nx, solver.ny);
    setIsRunning(true);
    const range = drawFrame();
    if (range) setColorbarRange(range);
    setDiagnostics(solver.getDiagnostics());
  };

  const handleResetSettings = () => {
    setResolutionId('medium');
    setBrushMode('draw');
    setBrushRadius(3);
    setActivePresetId(DEFAULT_PRESET.id);
    setReynolds(DEFAULT_PRESET.reynolds);
    setUInPhys(DEFAULT_PRESET.uInPhys);
    setShape(DEFAULT_PRESET.shape);
    setAngleOfAttackDeg(DEFAULT_PRESET.angleOfAttackDeg);
    setColorMode(DEFAULT_PRESET.colorMode);
    setOverlayMode(DEFAULT_PRESET.overlayMode);
    setIsRunning(true);

    initSolver(
      'medium',
      DEFAULT_PRESET.reynolds,
      DEFAULT_PRESET.uInPhys,
      DEFAULT_PRESET.shape,
      DEFAULT_PRESET.angleOfAttackDeg
    );
  };

  const handleClearObstacles = () => {
    const solver = solverRef.current;
    if (!solver) return;
    solver.clearObstacles();
    const obsCtx = obstacleCanvasRef.current?.getContext('2d');
    if (obsCtx) {
      obsCtx.clearRect(0, 0, DISPLAY_WIDTH, DISPLAY_HEIGHT);
    }
    setShape('custom');
    setActivePresetId('');
    drawFrame();
  };

  // Pointer -> lattice coordinates helper
  const pointerToLattice = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] | null => {
    const canvas = canvasRef.current;
    const solver = solverRef.current;
    if (!canvas || !solver) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const lx = ((e.clientX - rect.left) / rect.width) * solver.nx;
    const ly = ((e.clientY - rect.top) / rect.height) * solver.ny;
    return [lx, ly];
  };

  const updateProbeAt = (lx: number, ly: number) => {
    const solver = solverRef.current;
    if (!solver) return;
    const ix = Math.floor(lx);
    const iy = Math.floor(ly);
    if (ix < 0 || ix >= solver.nx || iy < 0 || iy >= solver.ny) {
      setProbe(null);
      return;
    }
    const idx = iy * solver.nx + ix;
    const diag = solver.getDiagnostics();
    setProbe({
      xMeters: ix * diag.dxMeters,
      yMeters: iy * diag.dxMeters,
      speedPhys: solver.speed[idx] * solver.getSpeedScalePhys(),
      vorticityPhys: solver.curl[idx] * solver.getVorticityScalePhys(),
      isSolid: solver.solid[idx] === 1,
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pos = pointerToLattice(e);
    const solver = solverRef.current;
    if (!pos || !solver) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    const isRightClick = e.button === 2;
    const erasing = isRightClick ? true : brushMode === 'erase';

    dragRef.current = {
      active: true,
      erasing,
      lastX: pos[0],
      lastY: pos[1],
    };

    stampBrushStroke(solver, pos[0], pos[1], pos[0], pos[1], brushRadius, !erasing);
    const obsCtx = obstacleCanvasRef.current?.getContext('2d');
    if (obsCtx) {
      renderBrushStrokeToCanvas(
        obsCtx,
        DISPLAY_WIDTH,
        DISPLAY_HEIGHT,
        solver.nx,
        solver.ny,
        pos[0],
        pos[1],
        pos[0],
        pos[1],
        brushRadius,
        !erasing
      );
    }
    setActivePresetId('');
    drawFrame();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pos = pointerToLattice(e);
    const solver = solverRef.current;
    if (!pos || !solver) return;

    updateProbeAt(pos[0], pos[1]);

    if (!dragRef.current.active) return;
    stampBrushStroke(
      solver,
      dragRef.current.lastX,
      dragRef.current.lastY,
      pos[0],
      pos[1],
      brushRadius,
      !dragRef.current.erasing
    );
    const obsCtx = obstacleCanvasRef.current?.getContext('2d');
    if (obsCtx) {
      renderBrushStrokeToCanvas(
        obsCtx,
        DISPLAY_WIDTH,
        DISPLAY_HEIGHT,
        solver.nx,
        solver.ny,
        dragRef.current.lastX,
        dragRef.current.lastY,
        pos[0],
        pos[1],
        brushRadius,
        !dragRef.current.erasing
      );
    }
    dragRef.current.lastX = pos[0];
    dragRef.current.lastY = pos[1];
    if (!runtimeRef.current.isRunning) {
      drawFrame();
    }
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handlePointerLeave = () => {
    dragRef.current.active = false;
    setProbe(null);
  };

  return (
    <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-y-auto md:overflow-hidden">
      {/* Left Main Simulation Area (70~75%) */}
      <section className="flex-1 min-w-0 min-h-[340px] md:min-h-0 bg-slate-950 p-3 sm:p-4 flex flex-col gap-3 overflow-hidden">
        {/* Live Telemetry Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-slate-300">
              t = <strong className="text-cyan-300">{formatNumber(diagnostics?.simTimeSec ?? 0, 3)}</strong> s
            </span>
            <span className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-slate-300">
              Re<sub>eff</sub> ={' '}
              <strong className="text-cyan-300">
                {formatNumber(diagnostics?.effectiveRe ?? reynolds, 0)}
              </strong>
            </span>
            <span className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-slate-300">
              τ ={' '}
              <strong
                className={
                  diagnostics?.tauClamped ? 'text-amber-300' : 'text-emerald-300'
                }
              >
                {formatNumber(diagnostics?.tau ?? 0.56, 3)}
              </strong>
            </span>
            <span className="hidden sm:inline-block px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-slate-300">
              |u|<sub>max</sub> ={' '}
              <strong className="text-slate-100">
                {formatNumber(diagnostics?.maxSpeedPhys ?? 0, 2)}
              </strong>{' '}
              m/s
            </span>
            <span className="hidden xl:inline-block px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-slate-400">
              Ma<sub>lb</sub> = {formatNumber(diagnostics?.machLb ?? 0, 2)}
            </span>
          </div>

          {probe && (
            <div className="px-2.5 py-1 rounded-md bg-cyan-950/50 border border-cyan-500/30 text-cyan-200 tabular-nums">
              ({(probe.xMeters * 100).toFixed(1)}, {(probe.yMeters * 100).toFixed(1)}) cm ·{' '}
              {probe.isSolid ? (
                <span className="text-slate-300">고체 장애물</span>
              ) : (
                <>
                  |u|={probe.speedPhys.toFixed(2)} m/s · ω={probe.vorticityPhys.toFixed(0)} 1/s
                </>
              )}
            </div>
          )}
        </div>

        {/* Interactive Canvas Viewport */}
        <div className="relative flex-1 min-h-0 rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden flex items-center justify-center shadow-2xl">
          <canvas
            ref={canvasRef}
            width={DISPLAY_WIDTH}
            height={DISPLAY_HEIGHT}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerLeave}
            onContextMenu={(e) => e.preventDefault()}
            className="w-full h-full max-h-full object-contain cursor-crosshair touch-none select-none"
          />

          {/* Stability / Clamp Guard Alert */}
          {diagnostics && !diagnostics.isStable && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3.5 py-2 rounded-lg bg-rose-950/90 border border-rose-500/50 text-rose-200 text-xs shadow-lg">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>수치 불안정(NaN)이 감지되어 자동 일시정지되었습니다.</span>
              <button
                type="button"
                onClick={handleReset}
                className="ml-1 px-2 py-0.5 rounded bg-rose-500 text-slate-950 font-semibold hover:bg-rose-400 cursor-pointer"
              >
                리셋
              </button>
            </div>
          )}

          {diagnostics && diagnostics.isStable && diagnostics.tauClamped && (
            <div className="absolute top-3 right-3 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-950/85 border border-amber-500/40 text-amber-200 text-[11px] backdrop-blur">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                안정성 가드 활성: τ ≥ {TAU_MIN} 유지 (실효 Re ≈{' '}
                {Math.round(diagnostics.effectiveRe)})
              </span>
            </div>
          )}

          {/* Bottom-Left Interaction Hint */}
          <div className="absolute bottom-3 left-3 hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-slate-800/80 text-[11px] text-slate-400 backdrop-blur pointer-events-none">
            <span>좌클릭 드래그: {brushMode === 'draw' ? '장애물 그리기' : '지우기'}</span>
            <span className="text-slate-600">|</span>
            <span>우클릭 드래그: 지우기</span>
          </div>

          {/* Bottom-Right Colorbar Legend */}
          <div className="absolute bottom-3 right-3 pointer-events-none">
            {colorMode === 'vorticity' ? (
              <ColorbarLegend
                title="와도 (Vorticity, ω)"
                unit="1/s"
                minLabel={formatNumber(colorbarRange.min, 0)}
                midLabel="0"
                maxLabel={`+${formatNumber(colorbarRange.max, 0)}`}
                gradientCss={RDBU_GRADIENT_CSS}
              />
            ) : (
              <ColorbarLegend
                title="속도 크기 (|u|)"
                unit="m/s"
                minLabel="0.00"
                midLabel={formatNumber(colorbarRange.max * 0.5, 2)}
                maxLabel={formatNumber(colorbarRange.max, 2)}
                gradientCss={VIRIDIS_GRADIENT_CSS}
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
        theory={FLUID_THEORY}
      >
        {/* 1. Presets */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            추천 프리셋
          </h2>
          <div className="grid grid-cols-1 gap-1.5">
            {FLUID_PRESETS.map((preset) => {
              const active = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyPreset(preset)}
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
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                    {preset.description}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Visualization Mode & Overlays */}
        <section className="space-y-2.5">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-cyan-400" />
            시각화 모드
          </h2>

          <div className="grid grid-cols-2 gap-1.5 bg-slate-950/80 p-1 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => setColorMode('vorticity')}
              className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                colorMode === 'vorticity'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              와도 (ω · RdBu)
            </button>
            <button
              type="button"
              onClick={() => setColorMode('speed')}
              className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                colorMode === 'speed'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              속도 (|u| · Viridis)
            </button>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] text-slate-400">유동 오버레이</span>
            <div className="grid grid-cols-3 gap-1 bg-slate-950/80 p-1 rounded-lg border border-slate-800">
              {(
                [
                  { id: 'none', label: '없음' },
                  { id: 'tracers', label: '추적 입자' },
                  { id: 'streamlines', label: '유선' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setOverlayMode(opt.id)}
                  className={`py-1 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    overlayMode === opt.id
                      ? 'bg-slate-800 text-cyan-300 border border-slate-700'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 3. Flow Parameters */}
        <section className="space-y-3.5">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            유동 파라미터
          </h2>

          <SliderControl
            label="레이놀즈 수"
            symbol="Re"
            value={reynolds}
            min={20}
            max={300}
            step={5}
            unit="-"
            decimals={0}
            hint={reynolds < 47 ? '층류 영역' : '와류 방출 영역'}
            onChange={(v) => {
              setReynolds(v);
              setActivePresetId('');
            }}
          />

          <SliderControl
            label="유입 속도"
            symbol="U_in"
            value={uInPhys}
            min={0.2}
            max={3.0}
            step={0.1}
            unit="m/s"
            decimals={1}
            hint={`풍동 높이 0.20 m`}
            onChange={(v) => {
              setUInPhys(v);
              setActivePresetId('');
            }}
          />

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-slate-300">격자 해상도 (nx × ny)</span>
            <div className="grid grid-cols-3 gap-1.5">
              {GRID_RESOLUTIONS.map((res) => (
                <button
                  key={res.id}
                  type="button"
                  onClick={() => handleResolutionChange(res.id)}
                  className={`py-1.5 px-1.5 rounded-lg text-[11px] font-mono border transition-colors cursor-pointer ${
                    resolutionId === res.id
                      ? 'bg-cyan-500/15 text-cyan-200 border-cyan-500/40'
                      : 'bg-slate-950/70 text-slate-400 border-slate-800 hover:text-slate-200'
                  }`}
                >
                  {res.nx}×{res.ny}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 4. Obstacles & Brush Tool */}
        <section className="space-y-3">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            장애물 & 마우스 브러시
          </h2>

          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'cylinder', label: '원통', icon: Circle },
                { id: 'square', label: '사각형', icon: Square },
                { id: 'airfoil', label: '에어포일', icon: Plane },
                { id: 'custom', label: '자유 그리기', icon: Pencil },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = shape === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleShapeChange(item.id)}
                  className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'bg-cyan-500/15 text-cyan-200 border-cyan-500/40'
                      : 'bg-slate-950/70 text-slate-400 border-slate-800 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {shape === 'airfoil' && (
            <SliderControl
              label="받음각 (NACA 0012)"
              symbol="α"
              value={angleOfAttackDeg}
              min={-20}
              max={25}
              step={1}
              unit="°"
              decimals={0}
              onChange={handleAngleChange}
            />
          )}

          <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5 space-y-2.5">
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setBrushMode('draw')}
                className={`flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-medium border cursor-pointer ${
                  brushMode === 'draw'
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                    : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
              >
                <Pencil className="w-3 h-3" />
                그리기
              </button>
              <button
                type="button"
                onClick={() => setBrushMode('erase')}
                className={`flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-medium border cursor-pointer ${
                  brushMode === 'erase'
                    ? 'bg-amber-500/20 text-amber-200 border-amber-500/40'
                    : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
              >
                <Eraser className="w-3 h-3" />
                지우기
              </button>
              <button
                type="button"
                onClick={handleClearObstacles}
                className="flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-medium bg-slate-900 text-slate-400 border border-slate-800 hover:text-rose-300 hover:border-rose-500/35 cursor-pointer"
                title="모든 장애물 제거"
              >
                <Trash2 className="w-3 h-3" />
                비우기
              </button>
            </div>

            <SliderControl
              label="브러시 반경"
              value={brushRadius}
              min={1}
              max={8}
              step={1}
              unit="cell"
              decimals={0}
              onChange={setBrushRadius}
            />
          </div>
        </section>
      </ControlPanel>
    </div>
  );
}
