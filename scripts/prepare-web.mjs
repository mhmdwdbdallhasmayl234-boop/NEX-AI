import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const source = 'public';
const target = 'www';

if (!existsSync(source)) {
  throw new Error('The public/ web app directory was not found.');
}

await mkdir(target, { recursive: true });
await cp(source, target, { recursive: true, force: true });

const indexPath = target + '/index.html';
let html = await readFile(indexPath, 'utf8');

if (!html.includes('/native-bridge.js')) {
  const scriptTag = '<script src="/app.js" defer></script>';
  if (!html.includes(scriptTag)) {
    throw new Error('Could not locate the NEX app.js script tag in public/index.html.');
  }
  html = html.replace(scriptTag, '<script src="/native-bridge.js"></script>\n  ' + scriptTag);
  await writeFile(indexPath, html, 'utf8');
}

console.log('Prepared local Android web assets in www/.');
