// Package the same UI, game rules, questions and artwork for a single browser offline.
import {readFileSync, writeFileSync} from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url));
const source = path => read(path).toString();
const uri = (mime, content) => 'data:' + mime + ';base64,' + Buffer.from(content).toString('base64');
function bundle(code, imports) {
  for (const [name, dependency] of Object.entries(imports)) {
    const path = `'./${name}.js'`;
    if (!code.includes(path)) throw new Error('Falta el módulo ' + name);
    code = code.replace(path, "'" + uri('text/javascript',dependency) + "'");
  }
  return code;
}
const platform = bundle(source('portable/platform.js'), {questions:'export default ' + source('data/preguntas.json')});
const game = bundle(source('game.js'), {platform});
const connection = bundle(source('portable/connection.js'), {game});
const app = bundle(source('public/app.js'), {connection, reveal:source('public/reveal.js'), progress:source('public/progress.js'), icons:source('public/icons.js'), sound:source('public/sound.js')})
  .replace('/art/titulo.svg',uri('image/svg+xml',read('public/art/titulo.svg')));
const css = source('public/style.css')
  .replace('/jersey.woff2',uri('font/woff2',read('node_modules/@fontsource/jersey-10/files/jersey-10-latin-400-normal.woff2')))
  .replace('/nunito.woff2',uri('font/woff2',read('node_modules/@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2')))
  .replace('/art/noche.png',uri('image/png',read('public/art/noche.png')))
  .replace('/art/noche-movil.png',uri('image/png',read('public/art/noche-movil.png')));
const licenses = ['@fontsource/jersey-10','@fontsource-variable/nunito']
  .map(name => source('node_modules/' + name + '/LICENSE')).join('\n');
const html = source('public/index.html')
  .replace(/<link rel="preload"[^>]*>/,'')
  .replace('<link rel="stylesheet" href="/style.css">', () => '<style>' + css + '</style>')
  .replace('<script type="module" src="/app.js"></script>', () => '<script type="module">' + app + '</script>')
  .replace('</body>', () => '<template id="font-licenses">' + licenses + '</template></body>');
writeFileSync(new URL('../Trivia-Navidena.html', import.meta.url),html);
console.log('Abre Trivia-Navidena.html en tu navegador.');
