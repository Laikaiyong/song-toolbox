import type { CSSProperties, InputHTMLAttributes } from "react";

type RangeProps = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "min" | "max"> & {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
};

export function Range({ value, min, max, onChange, className = "", ...props }: RangeProps) {
  const fill = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (
    <input
      type="range"
      className={`range ${className}`}
      style={{ "--fill": `${fill}%` } as CSSProperties}
      {...{ value, min, max }}
      onChange={(e) => onChange(Number(e.target.value))}
      {...props}
    />
  );
}

type SliderProps = RangeProps & { label: string; show: string };

export function Slider({ label, show, ...range }: SliderProps) {
  return (
    <label className="block min-w-0">
      <span className="flex justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className="tabular-nums">{show}</span>
      </span>
      <Range className="w-full" {...range} />
    </label>
  );
}
