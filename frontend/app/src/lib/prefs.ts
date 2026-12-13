import { useEffect, useState } from 'react';
export type Theme = 'system' | 'dark' | 'light';
const get = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => get('openelo-theme', 'system') as Theme);
  useEffect(() => { const r = document.documentElement; if (theme === 'system') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', theme); try { localStorage.setItem('openelo-theme', theme); } catch { /* blocked */ } }, [theme]);
  return [theme, setTheme] as const;
}
export function useMedia(q: string) {
  const [m, setM] = useState(() => matchMedia(q).matches);
  useEffect(() => { const mq = matchMedia(q); const on = () => setM(mq.matches); mq.addEventListener('change', on); return () => mq.removeEventListener('change', on); }, [q]);
  return m;
}
