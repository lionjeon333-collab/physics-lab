import type { ReactNode } from 'react';
import { Pause, Play, RefreshCw, RotateCcw, StepForward } from 'lucide-react';
import type { TheorySection } from '../../types/simulation';
import { TheoryAccordion } from './TheoryAccordion';

interface ControlPanelProps {
  isRunning: boolean;
  onToggleRun: () => void;
  onStep: () => void;
  onReset: () => void;
  onResetSettings?: () => void;
  children: ReactNode;
  theory: TheorySection;
}

export function ControlPanel({
  isRunning,
  onToggleRun,
  onStep,
  onReset,
  onResetSettings,
  children,
  theory,
}: ControlPanelProps) {
  return (
    <aside className="w-full md:w-[320px] lg:w-[350px] xl:w-[370px] shrink-0 border-t md:border-t-0 md:border-l border-slate-800/90 bg-slate-900/75 flex flex-col min-h-0">
      {/* Transport Bar: Play/Pause, 1-Step, Reset + Reset Settings */}
      <div className="p-3.5 border-b border-slate-800/90 bg-slate-900/95 shrink-0 space-y-2">
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={onToggleRun}
            className={`col-span-2 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              isRunning
                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/35 hover:bg-amber-500/25'
                : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400 shadow-md shadow-cyan-500/20'
            }`}
          >
            {isRunning ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                일시정지
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                재생
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onStep}
            disabled={isRunning}
            className="flex items-center justify-center gap-1 px-2 py-2 rounded-lg text-xs font-medium bg-slate-800 text-slate-200 border border-slate-700/80 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            title="일시정지 상태에서 1 스텝 진행"
          >
            <StepForward className="w-3.5 h-3.5" />
            <span>1스텝</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            className="flex items-center justify-center gap-1 px-2 py-2 rounded-lg text-xs font-medium bg-slate-800 text-slate-200 border border-slate-700/80 hover:bg-slate-700 hover:text-cyan-300 transition-colors cursor-pointer"
            title="현재 설정값은 유지하고 시뮬레이션만 t=0으로 재시작"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>리셋</span>
          </button>
        </div>

        {onResetSettings && (
          <button
            type="button"
            onClick={onResetSettings}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-[11px] font-medium bg-slate-950/75 text-slate-300 border border-slate-800 hover:border-slate-600 hover:text-rose-300 hover:bg-slate-800/60 transition-colors cursor-pointer"
            title="모든 슬라이더·시각화·장애물/초기조건을 기본 설정값으로 복원"
          >
            <RefreshCw className="w-3 h-3" />
            <span>설정값 초기화 (기본값 복원)</span>
          </button>
        )}
      </div>

      {/* Scrollable Controls */}
      <div className="flex-1 overflow-y-auto lab-scroll p-4 space-y-5">
        {children}
      </div>

      {/* Collapsible Governing Equations & Numerical Scheme */}
      <div className="shrink-0">
        <TheoryAccordion theory={theory} />
      </div>
    </aside>
  );
}
