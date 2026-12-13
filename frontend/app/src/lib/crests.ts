// Club crests, hosted beside the site: /crests/crests.json maps a club name to an image file. A club without one
// keeps its initials badge. Loaded once before the app starts (top-level await).
let map: Record<string, string> = {};
try { const r = await fetch('/crests/crests.json'); if (r.ok) map = await r.json(); } catch { /* none: initials */ }
export const crestUrl = (name?: string): string | undefined => (name && map[name] ? `/crests/${map[name]}` : undefined);
