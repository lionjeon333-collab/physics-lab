import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';
import type { TheorySection } from '../../types/simulation';

interface TheoryAccordionProps {
  theory: TheorySection;
  defaultOpen?: boolean;
}

export function TheoryAccordion({ theory, defaultOpen = false }: TheoryAccordionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="border-t border-slate-800/90 bg-slate-950/50">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-800/40 transition-colors cursor-pointer"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2 text-xs font-semibold text-slate-200">
          <BookOpen className="w-3.5 h-3.5 text-cyan-400" />
          {theory.title}
        </span>
        {open ? (
          <ChevronUp className="w-4 h-4 text-slate-400" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-400" />
        )}
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-3 text-xs text-slate-300">
          <div className="space-y-2">
            {theory.equations.map((eq) => (
              <div
                key={eq.label}
                className="rounded-lg bg-slate-900/90 border border-slate-800 px-3 py-2"
              >
                <div className="text-[10px] uppercase tracking-wider text-cyan-400/90 font-medium mb-1">
                  {eq.label}
                </div>
                <div className="font-mono text-[11px] text-slate-100 leading-relaxed whitespace-pre-wrap break-keep">
                  {eq.formula}
                </div>
                {eq.note && (
                  <div className="text-[11px] text-slate-400 mt-1 break-keep">{eq.note}</div>
                )}
              </div>
            ))}
          </div>

          <ul className="space-y-1.5 text-[11px] text-slate-400 list-disc pl-4 leading-relaxed break-keep">
            {theory.bullets.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
