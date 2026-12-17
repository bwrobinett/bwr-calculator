const { createHash } = require('node:crypto');
const { mkdirSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { Resvg } = require('@resvg/resvg-js');

const web = path.join(__dirname, 'web');
const dist = path.join(__dirname, 'dist');
const math = path.dirname(require.resolve('mathjs/package.json'));
const assets = new Map();

for (const file of ['index.html', 'style.css', 'theme.js', 'app.webmanifest', 'storage.js', 'app.js', 'worker.js']) {
  assets.set(file, readFileSync(path.join(web, file)));
}

for (const [file, source] of [
  ['math.js', 'lib/browser/math.js'],
  ['math.js.LICENSE.txt', 'lib/browser/math.js.LICENSE.txt'],
  ['mathjs-LICENSE.txt', 'LICENSE'],
  ['mathjs-NOTICE.txt', 'NOTICE'],
]) {
  assets.set(file, readFileSync(path.join(math, source)));
}

const icon = readFileSync(path.join(__dirname, 'original.png')).toString('base64');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="128" height="128"><image width="128" height="128" xlink:href="data:image/png;base64,${icon}"/></svg>`;
for (const size of [180, 192, 512]) {
  const renderer = new Resvg(svg, { fitTo: { mode: 'width', value: size } });
  assets.set(`icon-${size}.png`, renderer.render().asPng());
}

const serviceWorker = readFileSync(path.join(web, 'sw.js'), 'utf8');
const hash = createHash('sha256').update(serviceWorker);
for (const [file, contents] of assets) {
  hash.update(`\0${file}\0${contents.length}\0`).update(contents);
}
const version = hash.digest('hex').slice(0, 20);
assets.set('app.js', assets.get('app.js').toString().replace('__BUILD__',version.slice(0,8)));
assets.set('sw.js', serviceWorker
  .replace("'__CACHE_VERSION__'", JSON.stringify(version))
  .replace("['__CACHE_ASSETS__']", JSON.stringify(['./', ...assets.keys()])));

// Keep the recovery route network-only, including under older service workers.
for (const file of ['update.html','update.js']) assets.set(file,readFileSync(path.join(web,file)));
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
for (const [file, contents] of assets) {
  writeFileSync(path.join(dist, file), contents);
}
console.log(`Built ${assets.size} files in dist/ (${version}).`);
require('./package-extension.cjs')
