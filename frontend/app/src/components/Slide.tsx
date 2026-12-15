import { useId } from 'react';

/* A labelled slider with its value beside the label. */
export function Slide({ label, value, min, max, step, onChange, fmt, hint }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt?: (v: number) => string; hint?: string }) {
  const id = useId();
  return (
    <div className="slide">
      <div className="slide-h"><label htmlFor={id}>{label}</label><output htmlFor={id}>{fmt ? fmt(value) : value}</output></div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(e.target.valueAsNumber)} />
      {hint && <span className="tiny faint">{hint}</span>}
    </div>
  );
}
