import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

export const Section: React.FC<{
  title: string;
  defaultOpen?: boolean;
  badge?: string;
  children: React.ReactNode;
}> = ({ title, defaultOpen = true, badge, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="overflow-hidden rounded-2xl border border-white/[0.09] bg-[#141417] shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-3 text-left transition hover:bg-white/[0.03]"
      >
        <div className="flex items-center gap-2">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
          )}
          <span className="text-[12px] font-semibold tracking-tight text-white">{title}</span>
        </div>
        {badge && (
          <span className="rounded-full border border-white/[0.12] bg-white/[0.06] px-2 py-0.5 text-[9.5px] font-medium text-zinc-300">
            {badge}
          </span>
        )}
      </button>
      {open && (
        <div className="space-y-3 border-t border-white/[0.07] px-4 py-3.5">
          {children}
        </div>
      )}
    </div>
  );
};

export const SliderRow: React.FC<{
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  leftHint?: string;
  rightHint?: string;
  onChange: (v: number) => void;
}> = ({ label, value, min = 0, max = 1, step = 0.01, unit = '', leftHint, rightHint, onChange }) => {
  const fmt = Math.abs(step) >= 1 ? Math.round(value).toString() : value.toFixed(2);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-zinc-300">{label}</span>
        <span className="font-mono text-[10.5px] font-medium text-white">
          {fmt}
          {unit}
        </span>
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
        <div className="flex justify-between text-[9.5px] text-zinc-500">
          <span>{leftHint}</span>
          <span>{rightHint}</span>
        </div>
      )}
    </div>
  );
};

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
    <div className="space-y-1.5">
      <label className="block text-[11px] font-medium text-zinc-300">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="w-full rounded-xl border border-white/[0.12] bg-[#09090b] px-3 py-2 text-[11.5px] text-white outline-none transition hover:border-white/25 focus:border-white/50"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} className="bg-[#09090b] text-white">
            {opt.label}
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
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-medium text-zinc-300">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              className={`rounded-xl border px-3 py-1.5 text-[11px] font-medium transition ${
                active
                  ? 'border-white bg-white font-semibold text-black shadow-sm'
                  : 'border-white/[0.10] bg-[#09090b] text-zinc-300 hover:border-white/30 hover:text-white'
              }`}
            >
              {opt.label}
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
  <div className="space-y-2">
    <div className="flex items-center justify-between">
      <span className="text-[11px] font-medium text-zinc-300">{label}</span>
      <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/[0.12] bg-[#09090b] px-2.5 py-1 text-[10.5px] font-mono text-zinc-200 hover:border-white/30">
        <span className="h-3.5 w-3.5 rounded-md border border-white/25" style={{ backgroundColor: value }} />
        <span>{value.toUpperCase()}</span>
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="sr-only"
        />
      </label>
    </div>
    {swatches && swatches.length > 0 && (
      <div className="flex flex-wrap gap-1.5">
        {swatches.map((hex) => (
          <button
            key={hex}
            type="button"
            title={hex}
            onClick={() => onChange(hex)}
            className={`h-5 w-5 rounded-full border transition ${
              value.toLowerCase() === hex.toLowerCase()
                ? 'scale-110 border-2 border-white ring-2 ring-white/30'
                : 'border-white/20 hover:scale-105'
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
  <button
    type="button"
    onClick={() => onChange(!checked)}
    className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#09090b] px-3 py-2 text-left transition hover:border-white/25"
  >
    <div className="min-w-0">
      <div className="text-[11px] font-medium text-zinc-200">{label}</div>
      {hint && <div className="mt-0.5 text-[9.5px] text-zinc-500">{hint}</div>}
    </div>
    <div
      className={`relative h-5 w-9 shrink-0 rounded-full transition ${
        checked ? 'bg-white' : 'bg-zinc-800 border border-white/15'
      }`}
    >
      <span
        className={`absolute top-0.5 h-4 w-4 rounded-full transition-all ${
          checked ? 'left-[18px] bg-black' : 'left-0.5 bg-zinc-400'
        }`}
      />
    </div>
  </button>
);
