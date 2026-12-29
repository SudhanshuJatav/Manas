import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

export const Section: React.FC<{
  title: string;
  badge?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ title, badge, defaultOpen = true, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="mb-1.5 overflow-hidden rounded border border-[#3d3d3d] bg-[#303030]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between bg-[#363636] px-2 py-1.5 text-left hover:bg-[#3d3d3d]"
      >
        <div className="flex items-center gap-1">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 text-[#a8a8a8]" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-[#a8a8a8]" />
          )}
          <span className="text-[11px] font-medium text-[#e2e2e2]">{title}</span>
        </div>
        {badge && (
          <span className="rounded bg-[#4772b3]/30 px-1.5 py-0.5 text-[9px] font-medium text-[#a9c8f5]">
            {badge}
          </span>
        )}
      </button>
      {open && <div className="space-y-2 p-2.5">{children}</div>}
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
}> = ({ label, value, min = 0, max = 1, step = 0.01, unit = '', leftHint, rightHint, onChange }) => (
  <div>
    <div className="mb-0.5 flex items-center justify-between text-[11px]">
      <span className="text-[#cccccc]">{label}</span>
      <span className="rounded bg-[#1f1f1f] px-1.5 py-0.5 font-mono text-[10px] text-[#e6e6e6]">
        {Number.isInteger(step) ? value.toFixed(0) : value.toFixed(2)}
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
      <div className="flex justify-between text-[9px] text-[#888888]">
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
    <div className="grid grid-cols-[108px_1fr] items-center gap-2">
      <label className="truncate text-right text-[11px] text-[#c2c2c2]">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="w-full rounded border border-[#444444] bg-[#222222] px-2 py-1 text-[11px] text-[#ececec] outline-none focus:border-[#4772b3]"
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
      {label && <div className="mb-1 text-[11px] text-[#c2c2c2]">{label}</div>}
      <div className="flex overflow-hidden rounded border border-[#444444] bg-[#222222]">
        {options.map((o) => {
          const active = value === o.value;
          return (
            <button
              key={o.value}
              type="button"
              onClick={() => onChange(o.value)}
              className={`flex-1 px-2 py-1 text-[10px] font-medium transition ${
                active
                  ? 'bg-[#4772b3] text-white'
                  : 'text-[#bdbdbd] hover:bg-[#333333] hover:text-white'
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
    <div className="grid grid-cols-[108px_1fr] items-center gap-2">
      <span className="truncate text-right text-[11px] text-[#c2c2c2]">{label}</span>
      <div className="flex items-center gap-1.5">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-5 flex-1 cursor-pointer rounded border border-[#4a4a4a] bg-[#222222]"
        />
        <span className="w-14 font-mono text-[10px] text-[#a0a0a0]">{value}</span>
      </div>
    </div>
    {swatches && (
      <div className="mt-1.5 flex flex-wrap justify-end gap-1">
        {swatches.map((hex) => (
          <button
            key={hex}
            type="button"
            onClick={() => onChange(hex)}
            title={hex}
            className={`h-4 w-4 rounded-sm border transition ${
              value.toLowerCase() === hex.toLowerCase()
                ? 'scale-110 border-white ring-1 ring-[#e87a24]'
                : 'border-[#4a4a4a] hover:scale-105'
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
  <label className="flex cursor-pointer items-start gap-2 py-0.5">
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="mt-0.5 h-3.5 w-3.5 rounded border-[#555555] bg-[#1f1f1f] accent-[#4772b3]"
    />
    <div className="leading-tight">
      <div className="text-[11px] text-[#dddddd]">{label}</div>
      {hint && <div className="text-[9px] text-[#8f8f8f]">{hint}</div>}
    </div>
  </label>
);
