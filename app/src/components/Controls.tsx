import React from 'react';

export const Section: React.FC<{ title: string; badge?: string; children: React.ReactNode }> = ({
  title,
  badge,
  children,
}) => (
  <div className="mb-4 rounded-xl border border-slate-800/80 bg-[#141821] p-3">
    <div className="mb-2.5 flex items-center justify-between">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">{title}</h3>
      {badge && (
        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
          {badge}
        </span>
      )}
    </div>
    <div className="space-y-2.5">{children}</div>
  </div>
);

export const SliderRow: React.FC<{
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  leftHint?: string;
  rightHint?: string;
  onChange: (v: number) => void;
}> = ({ label, value, min = 0, max = 1, step = 0.01, leftHint, rightHint, onChange }) => (
  <div>
    <div className="mb-1 flex items-center justify-between text-xs">
      <span className="text-slate-300">{label}</span>
      <span className="font-mono text-[11px] text-amber-400/90">{value.toFixed(2)}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full"
    />
    {(leftHint || rightHint) && (
      <div className="mt-0.5 flex justify-between text-[10px] text-slate-500">
        <span>{leftHint}</span>
        <span>{rightHint}</span>
      </div>
    )}
  </div>
);

export function SelectRow<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs text-slate-300">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="w-full rounded-lg border border-slate-700/80 bg-[#0d1017] px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-amber-500"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function PillGroup<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label?: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div>
      {label && <div className="mb-1.5 text-xs text-slate-300">{label}</div>}
      <div className="grid grid-cols-2 gap-1.5">
        {options.map((o) => {
          const active = value === o.value;
          return (
            <button
              key={o.value}
              type="button"
              onClick={() => onChange(o.value)}
              className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                active
                  ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700/70 bg-[#0f131b] text-slate-400 hover:border-slate-600 hover:text-slate-200'
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export const ColorRow: React.FC<{
  label: string;
  value: string;
  swatches?: string[];
  onChange: (v: string) => void;
}> = ({ label, value, swatches, onChange }) => (
  <div>
    <div className="mb-1 flex items-center justify-between text-xs">
      <span className="text-slate-300">{label}</span>
      <div className="flex items-center gap-1.5">
        <span className="font-mono text-[10px] text-slate-400">{value}</span>
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-5 w-7 cursor-pointer rounded border border-slate-700 bg-transparent"
        />
      </div>
    </div>
    {swatches && (
      <div className="mt-1 flex flex-wrap gap-1.5">
        {swatches.map((hex) => (
          <button
            key={hex}
            type="button"
            onClick={() => onChange(hex)}
            title={hex}
            className={`h-5 w-5 rounded-full border transition ${
              value.toLowerCase() === hex.toLowerCase()
                ? 'scale-110 border-white ring-2 ring-amber-400/60'
                : 'border-slate-700 hover:scale-105'
            }`}
            style={{ backgroundColor: hex }}
          />
        ))}
      </div>
    )}
  </div>
);

export const ToggleRow: React.FC<{
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}> = ({ label, hint, checked, onChange }) => (
  <label className="flex cursor-pointer items-center justify-between gap-2 py-0.5">
    <div>
      <div className="text-xs text-slate-200">{label}</div>
      {hint && <div className="text-[10px] text-slate-500">{hint}</div>}
    </div>
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition ${
        checked ? 'bg-amber-500' : 'bg-slate-700'
      }`}
    >
      <span
        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition ${
          checked ? 'left-4' : 'left-0.5'
        }`}
      />
    </button>
  </label>
);
