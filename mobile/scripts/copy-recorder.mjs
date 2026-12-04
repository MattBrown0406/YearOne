// Copies the contributor recorder page into the web build's public folder, served at /r/.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
mkdirSync(resolve(root, 'public/r'), { recursive: true });
copyFileSync(resolve(root, '../recorder/index.html'), resolve(root, 'public/r/index.html'));
console.log('recorder copied to public/r/index.html');
