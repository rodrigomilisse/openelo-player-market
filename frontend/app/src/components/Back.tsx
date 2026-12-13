import { back } from '../lib/router';
export function Back({ label = 'Back' }: { label?: string }) {
  return <button type="button" className="back press" onClick={back}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>{label}</button>;
}
