import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root = new URL('../', import.meta.url);
const read = (file) => readFile(new URL(file, root), 'utf8');
const [html, css, experiment, app, icon] = await Promise.all(['dist/index.html','dist/style.css','dist/experiment.js','dist/app.js','dist/favicon.svg'].map(read));
const standalone = html
  .replace('<link rel="icon" type="image/svg+xml" href="./favicon.svg">', `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(icon)}">`)
  .replace('<link rel="stylesheet" href="./style.css">', () => `<style>\n${css.replace(/^@import[^;]+;\s*/, '')}\n</style>`)
  .replace('<script type="module" src="./app.js"></script>', () => `<script type="module">\n${experiment.replace(/^export /gm, '')}\n${app.replace(/^import[^\n]+\n/, '')}\n</script>`);
await writeFile(new URL('index.html', root), standalone);
console.log(`Standalone built: ${fileURLToPath(new URL('index.html', root))}`);
