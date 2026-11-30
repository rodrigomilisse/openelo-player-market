import { motion, useReducedMotion } from 'motion/react';
import { useId } from 'react';

interface Props<T extends string> { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; size?: 'sm' | 'md'; full?: boolean }

/* Two to four mutually exclusive choices. The active pill slides between options. */
export function Segmented<T extends string>({ label, value, options, onChange, size = 'md', full }: Props<T>) {
  const id = useId();
  const reduce = useReducedMotion();
  return (
    <div role="radiogroup" aria-label={label} className={`flex gap-0.5 rounded-lg bg-surface-2 p-[3px] ${full ? 'w-full' : 'w-fit'}`}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)}
            className={`press relative ${full ? 'flex-1' : ''} rounded-md font-medium ${size === 'sm' ? 'px-3 py-1 text-[13px]' : 'px-4 py-2 text-sm'} ${on ? 'text-ink' : 'text-muted hover:text-ink'}`}>
            {on && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-md bg-surface-3 shadow-[0_1px_2px_rgb(0_0_0/0.2)]" transition={reduce ? { duration: 0 } : { type: 'spring', duration: 0.3, bounce: 0.15 }} />}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
