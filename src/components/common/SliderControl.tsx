interface SliderControlProps {
  label: string;
  symbol?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  decimals?: number;
  hint?: string;
  onChange: (value: number) => void;
}

export function SliderControl({
  label,
  symbol,
  value,
  min,
  max,
  step,
  unit,
  decimals = 0,
  hint,
  onChange,
}: SliderControlProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
          <span>{label}</span>
          {symbol && (
            <span className="font-mono text-[11px] text-slate-400">({symbol})</span>
          )}
        </label>
        <div className="font-mono text-xs tabular-nums text-cyan-300 font-semibold">
          {value.toFixed(decimals)}
          {unit && <span className="text-slate-400 font-normal ml-1">{unit}</span>}
        </div>
      </div>

      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full lab-slider"
      />

      <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
        <span>
          {min}
          {unit ? ` ${unit}` : ''}
        </span>
        {hint && <span className="text-slate-400 font-sans">{hint}</span>}
        <span>
          {max}
          {unit ? ` ${unit}` : ''}
        </span>
      </div>
    </div>
  );
}
