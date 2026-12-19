import { Activity, Atom, BookOpen, Flame, Lock, Waves, Wind } from 'lucide-react';
import { SIMULATOR_TABS, type SimulatorTabId } from '../../types/simulation';

interface TopNavProps {
  activeTab: SimulatorTabId;
  onSelectTab: (tab: SimulatorTabId) => void;
  fps: number;
  statusBadge?: {
    label: string;
    tone: 'ok' | 'warn' | 'error';
  };
}

const TAB_ICONS: Record<SimulatorTabId, typeof Wind> = {
  fluid: Wind,
  dynamics: Atom,
  pde: Waves,
  thermo: Flame,
  guide: BookOpen,
};

export function TopNav({ activeTab, onSelectTab, fps, statusBadge }: TopNavProps) {
  const fpsColor =
    fps >= 50 ? 'text-emerald-400' : fps >= 30 ? 'text-amber-400' : 'text-rose-400';

  return (
    <header className="h-14 shrink-0 border-b border-slate-800/90 bg-slate-900/90 backdrop-blur px-4 flex items-center justify-between gap-4 select-none">
      {/* App Brand */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/20 shrink-0">
          <Activity className="w-4.5 h-4.5 text-slate-950 stroke-[2.5]" />
        </div>
        <div className="leading-tight truncate">
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-bold tracking-tight text-slate-100">
              Physics Lab
            </h1>
            <span className="hidden sm:inline-block text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
              Phase 1–4
            </span>
          </div>
          <p className="text-[11px] text-slate-400 hidden md:block">
            실시간 공학 물리 시뮬레이션 워크벤치
          </p>
        </div>
      </div>

      {/* 3 Simulator Tabs */}
      <nav
        className="flex items-center gap-1 bg-slate-950/80 p-1 rounded-xl border border-slate-800/80"
        aria-label="시뮬레이터 선택"
      >
        {SIMULATOR_TABS.map((tab) => {
          const Icon = TAB_ICONS[tab.id];
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`group flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                isActive
                  ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/35 shadow-sm'
                  : tab.ready
                    ? 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
                    : 'text-slate-500 hover:text-slate-300 hover:bg-slate-800/40 border border-transparent'
              }`}
              title={tab.subtitle}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{tab.label}</span>
              <span className="sm:hidden">{tab.shortLabel}</span>
              {!tab.ready && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-mono px-1 py-0.2 rounded bg-slate-800 text-slate-400">
                  <Lock className="w-2.5 h-2.5" />
                  P{tab.phase}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Live FPS & Solver Status */}
      <div className="flex items-center gap-2.5 shrink-0">
        {statusBadge && (
          <div
            className={`hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono border ${
              statusBadge.tone === 'ok'
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                : statusBadge.tone === 'warn'
                  ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                  : 'bg-rose-500/10 text-rose-300 border-rose-500/30'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                statusBadge.tone === 'ok'
                  ? 'bg-emerald-400'
                  : statusBadge.tone === 'warn'
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-rose-400 animate-pulse'
              }`}
            />
            {statusBadge.label}
          </div>
        )}
        <div
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950/90 border border-slate-800 font-mono text-xs"
          title="초당 렌더링 프레임 수"
        >
          <span className="text-slate-500 text-[10px] uppercase">FPS</span>
          <span className={`font-semibold tabular-nums w-7 text-right ${fpsColor}`}>
            {fps}
          </span>
        </div>
      </div>
    </header>
  );
}
