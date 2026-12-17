import NumberFlow from '@number-flow/react';
import { useEffect, useRef, useState } from 'react';

const NF2 = { minimumFractionDigits: 2, maximumFractionDigits: 2 } as const;

/* A figure that rolls digit by digit when it changes, with a brief blue (up) or orange (down) tint and arrow. */
export function Live({ value, decimals = 2, compact = false, className = '', flash = true }: { value: number; decimals?: 0 | 2 | 4; compact?: boolean; className?: string; flash?: boolean }) {
  const prev = useRef(value);
  const [dir, setDir] = useState(0);
  useEffect(() => {
    if (value === prev.current) return;
    const d = Math.sign(value - prev.current); prev.current = value;
    if (!flash) return;
    setDir(d); const t = setTimeout(() => setDir(0), 2200); return () => clearTimeout(t);
  }, [value, flash]);
  const format = compact ? ({ notation: 'compact', maximumFractionDigits: 1 } as const) : decimals === 2 ? NF2 : decimals === 4 ? { minimumFractionDigits: 4, maximumFractionDigits: 4 } : { maximumFractionDigits: 0 };
  return (
    <span className={`live ${dir > 0 ? 'fl-up' : dir < 0 ? 'fl-down' : ''} ${className}`}>
      <NumberFlow value={value} format={format} locales="en-GB" />
      {flash && <span aria-hidden="true" className={`tick ${dir ? 'show' : ''} ${dir > 0 ? 'up' : 'down'}`}>{dir > 0 ? '↑' : '↓'}</span>}
    </span>
  );
}
