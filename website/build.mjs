// Builds the static site into website/dist: pages (with the shared layout), public files, the family recorder
// page at /r/, and (when mobile/dist exists) the web app at /app/.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'dist');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(here, 'public'), out, { recursive: true });

const layout = readFileSync(join(here, 'pages/_layout.html'), 'utf8');
for (const f of readdirSync(join(here, 'pages')).filter((x) => x.endsWith('.html') && !x.startsWith('_'))) {
  const src = readFileSync(join(here, 'pages', f), 'utf8');
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(src);
  if (!m) throw new Error(`front matter missing in ${f}`);
  const meta = {};
  let key = null;
  for (const line of m[1].split('\n')) {
    const kv = /^(\w+):\s?(.*)$/.exec(line);
    if (kv && !line.startsWith(' ')) { key = kv[1]; meta[key] = kv[2] === '|' ? '' : kv[2].replace(/^"(.*)"$/, '$1'); }
    else if (key) meta[key] += line.replace(/^ {2}/, '') + '\n';
  }
  const html = layout
    .replaceAll('{{title}}', meta.title || 'Year One')
    .replaceAll('{{description}}', meta.description || '')
    .replace('{{hero}}', meta.hero || '')
    .replace('{{body}}', m[2]);
  const dest = f === 'index.html' ? join(out, 'index.html') : join(out, f.replace('.html', ''), 'index.html');
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, html);
}

mkdirSync(join(out, 'r'), { recursive: true });
cpSync(resolve(here, '../recorder/index.html'), join(out, 'r/index.html'));

const app = resolve(here, '../mobile/dist');
if (existsSync(app)) cpSync(app, join(out, 'app'), { recursive: true });
else console.warn('mobile/dist not found: /app/ not included');
console.log('built', out);
