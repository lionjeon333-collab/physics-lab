import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Flame,
  Gauge,
  Snowflake,
  Sparkles,
  Table2,
  Wind,
} from 'lucide-react';
import { ControlPanel } from '../../components/layout/ControlPanel';
import { SliderControl } from '../../components/common/SliderControl';
import {
  solveBraytonCycle,
  solveRankineCycle,
  solveRefrigerationCycle,
  type BraytonParams,
  type RankineParams,
  type RefrigerationParams,
  type ThermoCycleType,
} from './cycleSolvers';
import {
  renderThermoDiagram,
  type RenderedNodeHit,
  type ThermoDiagramMode,
} from './thermoDiagrams';
import {
  BRAYTON_PRESETS,
  RANKINE_PRESETS,
  REFRIGERATION_PRESETS,
  THERMO_THEORY,
} from './presets';

interface ThermoSimulatorProps {
  onFpsUpdate: (fps: number) => void;
  onStatusChange: (badge: { label: string; tone: 'ok' | 'warn' | 'error' }) => void;
}

const DEFAULT_RANKINE = RANKINE_PRESETS[0];
const DEFAULT_BRAYTON = BRAYTON_PRESETS[0];
const DEFAULT_REF = REFRIGERATION_PRESETS[0];

function formatPressureSi(pKpa: number): string {
  if (pKpa >= 1000) return `${(pKpa / 1000).toFixed(2)} MPa`;
  return `${pKpa.toFixed(1)} kPa`;
}

export function ThermoSimulator({
  onFpsUpdate,
  onStatusChange,
}: ThermoSimulatorProps) {
  const [cycleType, setCycleType] = useState<ThermoCycleType>('rankine');
  const [diagramMode, setDiagramMode] = useState<ThermoDiagramMode>('ts');
  const [isRunning, setIsRunning] = useState(true);
  const [activePresetId, setActivePresetId] = useState<string>(DEFAULT_RANKINE.id);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  const [braytonParams, setBraytonParams] = useState<BraytonParams>({
    ...DEFAULT_BRAYTON.params,
  });
  const [rankineParams, setRankineParams] = useState<RankineParams>({
    ...DEFAULT_RANKINE.params,
  });
  const [refParams, setRefParams] = useState<RefrigerationParams>({
    ...DEFAULT_REF.params,
  });

  // Compute exact steady-state thermodynamic solution immediately on any parameter change
  const solution = useMemo(() => {
    if (cycleType === 'brayton') return solveBraytonCycle(braytonParams);
    if (cycleType === 'rankine') return solveRankineCycle(rankineParams);
    return solveRefrigerationCycle(refParams);
  }, [cycleType, braytonParams, rankineParams, refParams]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const nodeHitsRef = useRef<RenderedNodeHit[]>([]);
  const animPhaseRef = useRef(0);
  const stateRef = useRef({
    solution,
    diagramMode,
    hoveredNodeId: null as string | null,
    isRunning: true,
  });

  useEffect(() => {
    stateRef.current.solution = solution;
    stateRef.current.diagramMode = diagramMode;
    stateRef.current.hoveredNodeId = hoveredNodeId;
    stateRef.current.isRunning = isRunning;
  }, [solution, diagramMode, hoveredNodeId, isRunning]);

  // Update top status badge whenever cycle solution updates
  useEffect(() => {
    if (solution.warnings.length > 0) {
      onStatusChange({
        label: `설계 주의 · η_II=${solution.secondLawEffPct.toFixed(0)}%`,
        tone: 'warn',
      });
    } else {
      onStatusChange({
        label: `${solution.primaryMetricLabel.split(' ')[0]} ${solution.primaryMetricValue} · η_II=${solution.secondLawEffPct.toFixed(0)}%`,
        tone: 'ok',
      });
    }
  }, [solution, onStatusChange]);

  const drawNow = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { solution: sol, diagramMode: dm, hoveredNodeId: hov } = stateRef.current;
    nodeHitsRef.current = renderThermoDiagram(
      ctx,
      canvas.width,
      canvas.height,
      sol,
      dm,
      animPhaseRef.current,
      hov
    );
  }, []);

  // 60 FPS smooth working-fluid loop animation
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let frameCount = 0;
    let lastFpsTime = lastTime;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      if (stateRef.current.isRunning) {
        animPhaseRef.current = (animPhaseRef.current + dt * 0.14) % 1;
      }
      drawNow();

      frameCount++;
      if (now - lastFpsTime >= 500) {
        onFpsUpdate(Math.round((frameCount * 1000) / (now - lastFpsTime)));
        frameCount = 0;
        lastFpsTime = now;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [drawNow, onFpsUpdate]);

  // Handlers
  const handleCycleChange = (next: ThermoCycleType) => {
    setCycleType(next);
    setHoveredNodeId(null);
    // Auto-select most informative default diagram (P-h for refrigeration, T-s for power cycles)
    setDiagramMode(next === 'refrigeration' ? 'ph' : 'ts');
    if (next === 'brayton') setActivePresetId(DEFAULT_BRAYTON.id);
    else if (next === 'rankine') setActivePresetId(DEFAULT_RANKINE.id);
    else setActivePresetId(DEFAULT_REF.id);
  };

  const handleStepOnce = () => {
    animPhaseRef.current = (animPhaseRef.current + 0.04) % 1;
    drawNow();
  };

  const handleReset = () => {
    animPhaseRef.current = 0;
    setIsRunning(true);
    drawNow();
  };

  const handleResetSettings = () => {
    animPhaseRef.current = 0;
    setHoveredNodeId(null);
    setIsRunning(true);
    if (cycleType === 'brayton') {
      setBraytonParams({ ...DEFAULT_BRAYTON.params });
      setActivePresetId(DEFAULT_BRAYTON.id);
      setDiagramMode('ts');
    } else if (cycleType === 'rankine') {
      setRankineParams({ ...DEFAULT_RANKINE.params });
      setActivePresetId(DEFAULT_RANKINE.id);
      setDiagramMode('ts');
    } else {
      setRefParams({ ...DEFAULT_REF.params });
      setActivePresetId(DEFAULT_REF.id);
      setDiagramMode('ph');
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const mx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const my = ((e.clientY - rect.top) / rect.height) * canvas.height;

    let closest: string | null = null;
    let bestD = 22;
    for (const hit of nodeHitsRef.current) {
      const d = Math.hypot(mx - hit.px, my - hit.py);
      if (d < bestD) {
        bestD = d;
        closest = hit.id;
      }
    }
    if (closest !== hoveredNodeId) setHoveredNodeId(closest);
  };

  const hoveredNode = hoveredNodeId
    ? solution.nodes.find((n) => n.id === hoveredNodeId) ?? null
    : null;

  const maxExergyLoss = Math.max(
    1e-6,
    ...solution.exergyLosses.map((item) => item.lossKjPerKg)
  );

  return (
    <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-y-auto md:overflow-hidden">
      {/* Left Main Area (70~75%): KPI Bar + Interactive T-s/P-h Diagram + State Table & Exergy Chart */}
      <section className="flex-1 min-w-0 min-h-[580px] md:min-h-0 bg-slate-950 p-3 sm:p-4 flex flex-col gap-3 overflow-hidden">
        {/* KPI Telemetry Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono shrink-0 select-none">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-md bg-cyan-950/60 border border-cyan-500/35 text-cyan-200">
              {solution.primaryMetricLabel} ={' '}
              <strong className="text-cyan-300 text-xs">{solution.primaryMetricValue}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-slate-300">
              {solution.carnotLimitLabel} ={' '}
              <strong className="text-slate-100">{solution.carnotLimitValue}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-md bg-emerald-950/50 border border-emerald-500/30 text-emerald-200">
              제2법칙 효율 η<sub>II</sub> ={' '}
              <strong>{solution.secondLawEffPct.toFixed(1)} %</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {solution.extraMetrics.map((m) => (
              <span
                key={m.label}
                className={`px-2 py-1 rounded-md border ${
                  m.tone === 'warn'
                    ? 'bg-amber-950/60 border-amber-500/40 text-amber-200'
                    : m.tone === 'good'
                      ? 'bg-slate-900 border-slate-700 text-cyan-200'
                      : 'bg-slate-900 border-slate-800 text-slate-300'
                }`}
              >
                {m.label}: <strong>{m.value}</strong>
              </span>
            ))}
          </div>
        </div>

        {/* Main Interactive Diagram Canvas (~58% height) */}
        <div className="relative flex-[1.35] min-h-[250px] rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden shadow-2xl">
          <canvas
            ref={canvasRef}
            width={980}
            height={440}
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setHoveredNodeId(null)}
            className="w-full h-full object-contain touch-none select-none"
          />

          {/* Top-Left Diagram Switcher (T-s vs P-h) */}
          <div className="absolute top-3 left-3 flex items-center gap-1 bg-slate-950/90 p-1 rounded-lg border border-slate-700/80 backdrop-blur">
            <button
              type="button"
              onClick={() => setDiagramMode('ts')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                diagramMode === 'ts'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              T-s 선도
            </button>
            <button
              type="button"
              onClick={() => setDiagramMode('ph')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                diagramMode === 'ph'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              P-h 선도
            </button>
          </div>

          {/* Hover Tooltip for State Node */}
          {hoveredNode && (
            <div className="absolute top-14 left-3 max-w-xs rounded-lg bg-slate-950/92 border border-cyan-500/45 px-3 py-2 text-[11px] font-mono text-slate-200 shadow-xl backdrop-blur pointer-events-none">
              <div className="font-sans font-semibold text-cyan-300 mb-1">
                상태 {hoveredNode.id} · {hoveredNode.label} ({hoveredNode.state.phase})
              </div>
              <div>
                P = {formatPressureSi(hoveredNode.state.pKpa)} · T ={' '}
                {cycleType === 'brayton'
                  ? `${hoveredNode.state.tK.toFixed(1)} K (${hoveredNode.state.tC.toFixed(1)} °C)`
                  : `${hoveredNode.state.tC.toFixed(1)} °C (${hoveredNode.state.tK.toFixed(1)} K)`}
              </div>
              <div>
                h = {hoveredNode.state.h.toFixed(1)} kJ/kg · s = {hoveredNode.state.s.toFixed(3)}{' '}
                kJ/(kg·K)
                {hoveredNode.state.quality !== null
                  ? ` · x = ${(hoveredNode.state.quality * 100).toFixed(1)}%`
                  : ''}
              </div>
            </div>
          )}

          {/* Engineering Warnings Banner */}
          {solution.warnings.length > 0 && (
            <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-xl flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-950/90 border border-amber-500/45 text-amber-200 text-[11px] backdrop-blur shadow-lg">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span className="leading-snug break-keep">{solution.warnings[0]}</span>
            </div>
          )}
        </div>

        {/* Bottom Engineering Analysis Panels (~40% height): State Table + Exergy Destruction */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.28fr_1fr] gap-3 flex-1 min-h-[215px]">
          {/* Panel 1: State Point Property Table */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 flex flex-col min-h-0">
            <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Table2 className="w-3.5 h-3.5 text-cyan-400" />
                상태점 물성표 (호버 시 선도 강조)
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                {cycleType === 'brayton' ? 'Air (이상기체)' : cycleType === 'rankine' ? 'H₂O (증기표)' : 'R-134a (냉매표)'}
              </span>
            </div>
            <div className="flex-1 overflow-auto lab-scroll">
              <table className="w-full text-left border-collapse text-[11px] font-mono">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] text-slate-400">
                    <th className="py-1 pr-2">상태</th>
                    <th className="py-1 pr-2">P</th>
                    <th className="py-1 pr-2">T</th>
                    <th className="py-1 pr-2">h [kJ/kg]</th>
                    <th className="py-1 pr-2">s [kJ/kg·K]</th>
                    <th className="py-1">상/건도</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {solution.nodes.map((n) => {
                    const active = hoveredNodeId === n.id;
                    return (
                      <tr
                        key={n.id}
                        onMouseEnter={() => setHoveredNodeId(n.id)}
                        onMouseLeave={() => setHoveredNodeId(null)}
                        className={`transition-colors ${
                          active ? 'bg-cyan-500/15 text-cyan-100' : 'text-slate-300 hover:bg-slate-800/50'
                        }`}
                      >
                        <td className="py-1 pr-2 font-semibold text-cyan-300 whitespace-nowrap">
                          {n.id}{' '}
                          <span className="font-sans font-normal text-[10px] text-slate-400">
                            {n.label}
                          </span>
                        </td>
                        <td className="py-1 pr-2 whitespace-nowrap">{formatPressureSi(n.state.pKpa)}</td>
                        <td className="py-1 pr-2 whitespace-nowrap">
                          {cycleType === 'brayton'
                            ? `${n.state.tK.toFixed(0)} K`
                            : `${n.state.tC.toFixed(1)} °C`}
                        </td>
                        <td className="py-1 pr-2 tabular-nums">{n.state.h.toFixed(1)}</td>
                        <td className="py-1 pr-2 tabular-nums">{n.state.s.toFixed(3)}</td>
                        <td className="py-1 font-sans text-[10px] whitespace-nowrap text-slate-400">
                          {n.state.quality !== null
                            ? `x=${(n.state.quality * 100).toFixed(0)}%`
                            : n.state.phase}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Panel 2: Component Exergy Destruction Breakdown */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 flex flex-col min-h-0">
            <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Gauge className="w-3.5 h-3.5 text-amber-400" />
                컴포넌트별 엑서지 파괴량 (X<sub>dest</sub> = T₀·s<sub>gen</sub>)
              </span>
              <span className="text-[10px] font-mono text-amber-300">
                총 {solution.totalExergyDestKjPerKg.toFixed(1)} kJ/kg
              </span>
            </div>

            <div className="flex-1 overflow-y-auto lab-scroll space-y-2.5 pr-1">
              {solution.exergyLosses.map((item) => {
                const widthPct = Math.max(2, (item.lossKjPerKg / maxExergyLoss) * 100);
                return (
                  <div key={item.component} className="space-y-1">
                    <div className="flex items-baseline justify-between text-[11px]">
                      <span className="text-slate-300 font-medium">{item.component}</span>
                      <span className="font-mono text-slate-200 tabular-nums">
                        {item.lossKjPerKg.toFixed(1)} kJ/kg{' '}
                        <span className="text-slate-400">({item.sharePct.toFixed(0)}%)</span>
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-800/90 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-200"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: item.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}

              <div className="pt-1.5 mt-1 border-t border-slate-800/80 flex items-center justify-between text-[10px] font-mono text-slate-400">
                <span>기준 환경 T₀ = 298.15 K (25 °C)</span>
                <span>
                  q_in={solution.heatInKjPerKg.toFixed(0)} · q_out={solution.heatOutKjPerKg.toFixed(0)} kJ/kg
                </span>
              </div>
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
        theory={THERMO_THEORY[cycleType]}
      >
        {/* 1. Cycle Selector */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            열역학 사이클 선택
          </h2>
          <div className="grid grid-cols-3 gap-1 bg-slate-950/80 p-1 rounded-lg border border-slate-800">
            {(
              [
                { id: 'rankine', label: '랭킨', icon: Flame },
                { id: 'brayton', label: '브레이턴', icon: Wind },
                { id: 'refrigeration', label: '냉동/HP', icon: Snowflake },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = cycleType === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleCycleChange(item.id)}
                  className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Presets */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            추천 설계 프리셋
          </h2>
          <div className="grid grid-cols-1 gap-1.5">
            {cycleType === 'brayton' &&
              BRAYTON_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setActivePresetId(preset.id);
                    setBraytonParams({ ...preset.params });
                  }}
                  className={`text-left px-3 py-2 rounded-lg border transition-all cursor-pointer ${
                    activePresetId === preset.id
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
              ))}

            {cycleType === 'rankine' &&
              RANKINE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setActivePresetId(preset.id);
                    setRankineParams({ ...preset.params });
                  }}
                  className={`text-left px-3 py-2 rounded-lg border transition-all cursor-pointer ${
                    activePresetId === preset.id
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
              ))}

            {cycleType === 'refrigeration' &&
              REFRIGERATION_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setActivePresetId(preset.id);
                    setRefParams({ ...preset.params });
                  }}
                  className={`text-left px-3 py-2 rounded-lg border transition-all cursor-pointer ${
                    activePresetId === preset.id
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
              ))}
          </div>
        </section>

        {/* 3. Design Parameters (SI Units) */}
        <section className="space-y-3.5">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            사이클 설계 파라미터 (SI 단위)
          </h2>

          {cycleType === 'brayton' && (
            <>
              <SliderControl
                label="압력비"
                symbol="r_p"
                value={braytonParams.pressureRatio}
                min={2}
                max={24}
                step={0.5}
                unit="-"
                decimals={1}
                onChange={(v) => {
                  setBraytonParams((p) => ({ ...p, pressureRatio: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="터빈 입구 온도"
                symbol="T₃"
                value={braytonParams.t3K}
                min={900}
                max={1750}
                step={10}
                unit="K"
                decimals={0}
                hint={`${(braytonParams.t3K - 273.15).toFixed(0)} °C`}
                onChange={(v) => {
                  setBraytonParams((p) => ({ ...p, t3K: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="압축기 등엔트로피 효율"
                symbol="η_c"
                value={braytonParams.etaComp * 100}
                min={65}
                max={100}
                step={1}
                unit="%"
                decimals={0}
                onChange={(v) => {
                  setBraytonParams((p) => ({ ...p, etaComp: v / 100 }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="터빈 등엔트로피 효율"
                symbol="η_t"
                value={braytonParams.etaTurb * 100}
                min={65}
                max={100}
                step={1}
                unit="%"
                decimals={0}
                onChange={(v) => {
                  setBraytonParams((p) => ({ ...p, etaTurb: v / 100 }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="재생기 유효도"
                symbol="ε_reg"
                value={braytonParams.regenEff * 100}
                min={0}
                max={90}
                step={5}
                unit="%"
                decimals={0}
                hint={braytonParams.regenEff === 0 ? '재생기 미사용' : '배기열 회수'}
                onChange={(v) => {
                  setBraytonParams((p) => ({ ...p, regenEff: v / 100 }));
                  setActivePresetId('');
                }}
              />
            </>
          )}

          {cycleType === 'rankine' && (
            <>
              <SliderControl
                label="보일러 압력"
                symbol="P_high"
                value={rankineParams.pBoilerMpa}
                min={1.0}
                max={18.0}
                step={0.5}
                unit="MPa"
                decimals={1}
                onChange={(v) => {
                  setRankineParams((p) => ({ ...p, pBoilerMpa: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="터빈 입구 온도"
                symbol="T_max"
                value={rankineParams.tMaxC}
                min={360}
                max={620}
                step={10}
                unit="°C"
                decimals={0}
                hint={`${(rankineParams.tMaxC + 273.15).toFixed(0)} K`}
                onChange={(v) => {
                  setRankineParams((p) => ({ ...p, tMaxC: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="복수기 압력"
                symbol="P_low"
                value={rankineParams.pCondKpa}
                min={5}
                max={100}
                step={5}
                unit="kPa"
                decimals={0}
                onChange={(v) => {
                  setRankineParams((p) => ({ ...p, pCondKpa: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="터빈 등엔트로피 효율"
                symbol="η_t"
                value={rankineParams.etaTurb * 100}
                min={70}
                max={100}
                step={1}
                unit="%"
                decimals={0}
                onChange={(v) => {
                  setRankineParams((p) => ({ ...p, etaTurb: v / 100 }));
                  setActivePresetId('');
                }}
              />

              <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950/70 border border-slate-800 cursor-pointer hover:border-slate-700">
                <span className="text-xs text-slate-200">
                  재열 사이클 (Reheat) 활성화
                </span>
                <input
                  type="checkbox"
                  checked={rankineParams.reheatEnabled}
                  onChange={(e) => {
                    setRankineParams((p) => ({ ...p, reheatEnabled: e.target.checked }));
                    setActivePresetId('');
                  }}
                  className="accent-cyan-400 w-4 h-4 cursor-pointer"
                />
              </label>

              {rankineParams.reheatEnabled && (
                <SliderControl
                  label="재열 중간 압력"
                  symbol="P_reheat"
                  value={rankineParams.pReheatMpa}
                  min={0.5}
                  max={6.0}
                  step={0.5}
                  unit="MPa"
                  decimals={1}
                  onChange={(v) => {
                    setRankineParams((p) => ({ ...p, pReheatMpa: v }));
                    setActivePresetId('');
                  }}
                />
              )}
            </>
          )}

          {cycleType === 'refrigeration' && (
            <>
              <SliderControl
                label="증발기 포화 온도"
                symbol="T_evap"
                value={refParams.tEvapC}
                min={-30}
                max={15}
                step={1}
                unit="°C"
                decimals={0}
                onChange={(v) => {
                  setRefParams((p) => ({ ...p, tEvapC: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="응축기 포화 온도"
                symbol="T_cond"
                value={refParams.tCondC}
                min={25}
                max={65}
                step={1}
                unit="°C"
                decimals={0}
                onChange={(v) => {
                  setRefParams((p) => ({ ...p, tCondC: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="압축기 등엔트로피 효율"
                symbol="η_c"
                value={refParams.etaComp * 100}
                min={65}
                max={100}
                step={1}
                unit="%"
                decimals={0}
                onChange={(v) => {
                  setRefParams((p) => ({ ...p, etaComp: v / 100 }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="응축기 출구 과냉각"
                symbol="ΔT_sub"
                value={refParams.subcoolK}
                min={0}
                max={10}
                step={1}
                unit="K"
                decimals={0}
                onChange={(v) => {
                  setRefParams((p) => ({ ...p, subcoolK: v }));
                  setActivePresetId('');
                }}
              />
              <SliderControl
                label="증발기 출구 과열도"
                symbol="ΔT_sup"
                value={refParams.superheatK}
                min={0}
                max={15}
                step={1}
                unit="K"
                decimals={0}
                onChange={(v) => {
                  setRefParams((p) => ({ ...p, superheatK: v }));
                  setActivePresetId('');
                }}
              />
            </>
          )}
        </section>
      </ControlPanel>
    </div>
  );
}
