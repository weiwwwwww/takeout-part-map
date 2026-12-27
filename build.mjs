import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('./', import.meta.url);
const load = async file => (await readFile(new URL(file, root), 'utf8')).replace(/\r\n/g, '\n').trimEnd();

export async function assemble() {
  const html = await load('web/page.html');
  const style = await load('web/style.css');
  const scripts = await Promise.all(['src/directory.mjs','src/map.mjs','src/sample.mjs','web/ui.js'].map(load));
  const js = scripts.map(source => source.replace(/^import .+;[\n]?/gm, '').replace(/^export /gm, '')).join('\n\n');
  if (/<\/script/i.test(js) || /<\/style/i.test(style)) throw Error('Unexpected closing tag in a source file.');
  return html.replace('/* STYLE */',() => style).replace('/* PROGRAM */',() => js) + '\n';
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const page = await assemble();
  await mkdir(new URL('docs/',root), {recursive:true});
  await writeFile(new URL('docs/index.html',root), page);
  console.log('docs/index.html', Buffer.byteLength(page), 'bytes');
}
