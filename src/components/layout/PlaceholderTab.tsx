import { ArrowLeft, Atom, Waves } from 'lucide-react';
import type { SimulatorTabMeta } from '../../types/simulation';

interface PlaceholderTabProps {
  tab: SimulatorTabMeta;
  onReturnToFluid: () => void;
}

export function PlaceholderTab({ tab, onReturnToFluid }: PlaceholderTabProps) {
  const Icon = tab.id === 'dynamics' ? Atom : Waves;

  return (
    <div className="flex-1 flex items-center justify-center bg-slate-950 p-6">
      <div className="max-w-md w-full rounded-2xl border border-slate-800 bg-slate-900/70 p-7 text-center space-y-4 shadow-xl">
        <div className="w-12 h-12 mx-auto rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-cyan-400">
          <Icon className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <span className="inline-block text-[11px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-slate-800 text-cyan-300 border border-slate-700">
            Phase {tab.phase} 예정
          </span>
          <h2 className="text-lg font-bold text-slate-100">{tab.label}</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            {tab.subtitle} 시뮬레이터는 Phase 1(2D LBM 유동) 검증 및 피드백 완료 후
            이어서 구현될 예정입니다.
          </p>
        </div>
        <button
          type="button"
          onClick={onReturnToFluid}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Phase 1 유동 시뮬레이터로 돌아가기
        </button>
      </div>
    </div>
  );
}
