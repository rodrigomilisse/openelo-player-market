// Turn the single-file build into the body-only page the claude.ai Artifact host expects:
// it wraps the file in its own <!doctype><head><body>, so keep the title, metas, styles and scripts only.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
const pick = (re) => [...html.matchAll(re)].map((m) => m[0]).join('\n');
const head = html.slice(html.indexOf('<head>') + 6, html.indexOf('</head>')).replace(/<meta charset[^>]*>|<meta name="viewport"[^>]*>/g, '');
const body = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
mkdirSync(new URL('../dist/artifact/', import.meta.url), { recursive: true });
writeFileSync(new URL('../dist/artifact/openelo-market-preview.html', import.meta.url), `${head.trim()}\n${body.trim()}\n`);
console.log('artifact page:', (head.length + body.length) / 1024 | 0, 'KB', pick(/<title>.*?<\/title>/g));
