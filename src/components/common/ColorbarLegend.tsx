interface ColorbarLegendProps {
  title: string;
  unit: string;
  minLabel: string;
  midLabel?: string;
  maxLabel: string;
  gradientCss: string;
}

export function ColorbarLegend({
  title,
  unit,
  minLabel,
  midLabel,
  maxLabel,
  gradientCss,
}: ColorbarLegendProps) {
  return (
    <div className="bg-slate-950/85 backdrop-blur-md border border-slate-700/70 rounded-lg px-3 py-2 shadow-lg min-w-[210px]">
      <div className="flex items-baseline justify-between gap-2 mb-1.5">
        <span className="text-[11px] font-semibold text-slate-200">{title}</span>
        <span className="text-[10px] font-mono text-cyan-300">[{unit}]</span>
      </div>
      <div
        className="h-2.5 w-full rounded-sm border border-slate-700/80"
        style={{ background: gradientCss }}
      />
      <div className="flex items-center justify-between mt-1 font-mono text-[10px] text-slate-400 tabular-nums">
        <span>{minLabel}</span>
        {midLabel !== undefined && <span>{midLabel}</span>}
        <span>{maxLabel}</span>
      </div>
    </div>
  );
}
