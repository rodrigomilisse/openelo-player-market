import { useEffect, useState } from 'react';
const get = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* blocked */ } };

export type Theme = 'system' | 'dark' | 'light';
export type Surface = 'solid' | 'glass';

export function usePrefs() {
  const [theme, setTheme] = useState<Theme>(() => get('openelo-theme', 'system') as Theme);
  const [surface, setSurface] = useState<Surface>(() => get('openelo-surface', 'solid') as Surface);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', theme);
    set('openelo-theme', theme);
  }, [theme]);
  useEffect(() => { document.documentElement.setAttribute('data-surface', surface); set('openelo-surface', surface); }, [surface]);
  return { theme, setTheme, surface, setSurface };
}

export function useMedia(query: string) {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => { const m = window.matchMedia(query); const on = () => setMatch(m.matches); on(); m.addEventListener('change', on); return () => m.removeEventListener('change', on); }, [query]);
  return match;
}
