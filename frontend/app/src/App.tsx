import { useEffect, useState } from 'react';
import { Footer, Palette, PhoneTabs, TopBar } from './components/Shell';
import { Toasts } from './components/ui';
import { About } from './pages/About';
import { Account } from './pages/Auth';
import './lib/auth';
import { Club, Compare, Rankings, Week } from './pages/Browse';
import { Player } from './pages/Player';
import { Portfolio } from './pages/Portfolio';
import { useTheme } from './lib/prefs';
import { href, navigate, useRoute } from './lib/router';

function Page() {
  const route = useRoute(); const [theme, setTheme] = useTheme(); const [palette, setPalette] = useState(false);
  useEffect(() => { const k = (e: KeyboardEvent) => { const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement; if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) { e.preventDefault(); setPalette(true); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  useEffect(() => { const c = (e: MouseEvent) => { const a = (e.target as Element).closest?.('a[href^="#"]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; const h = a.getAttribute('href')!; if (h === '#main') return; e.preventDefault(); navigate(h); }; document.addEventListener('click', c); return () => document.removeEventListener('click', c); }, []);
  let body;
  switch (route.page) {
    case 'week': body = <Week />; break;
    case 'rankings': body = <Rankings key={`r${route.n}`} params={route.params} />; break;
    case 'watching': body = <Rankings key="w" preset="watching" />; break;
    case 'leagues': body = <Rankings key="l" preset="leagues" />; break;
    case 'player': body = <Player key={route.id} id={route.id!} />; break;
    case 'club': body = <Club key={route.id} id={route.id!} />; break;
    case 'compare': body = <Compare a={route.id} b={route.id2} />; break;
    case 'portfolio': body = <Portfolio />; break;
    case 'dividends': body = <Portfolio focus="dividends" />; break;
    case 'about': body = <About />; break;
    case 'account': body = <Account />; break;
    default: body = <div className="page narrow"><h1>This page doesn’t exist</h1><p className="muted">The link may be out of date. <a className="link" href={href.week}>Go to this week</a>.</p></div>;
  }
  return (<>
    <a href="#main" className="sr" onFocus={(e) => e.currentTarget.classList.remove('sr')} onBlur={(e) => e.currentTarget.classList.add('sr')} onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
    <TopBar route={route} onSearch={() => setPalette(true)} theme={theme} setTheme={setTheme} />
    <main id="main" tabIndex={-1}>{body}</main>
    <Footer />
    <PhoneTabs route={route} theme={theme} setTheme={setTheme} />
    <Palette open={palette} onClose={() => setPalette(false)} />
  </>);
}
export default function App() { return <Toasts><Page /></Toasts>; }
