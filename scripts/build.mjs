// Bundles the game into single self-contained HTML files:
//   dist/desire-lines.html   full document, works by double-clicking (file://)
//   dist/artifact.html       body fragment for hosts that supply their own <html> skeleton
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const root = new URL('..', import.meta.url);
const read = (p) => readFile(new URL(p, root), 'utf8');

// Dependency order: each module only imports from modules above it.
const MODULES = ['rng', 'personas', 'sim', 'levels', 'render', 'report', 'main'];

function wrap(name, src) {
  const exported = new Set();
  let out = src.replace(/^import\s*\{([^}]*)\}\s*from\s*'\.\/([\w-]+)\.js';\s*$/gm, (_, names, from) => {
    const binds = names.split(',').map((n) => n.trim()).filter(Boolean).map((n) => n.replace(/\s+as\s+/, ': '));
    return `const { ${binds.join(', ')} } = __${from};`;
  });
  // `export const A = 1, B = 2;` declares several names on one line.
  out = out.replace(/^export\s+(const|let)\s+(.*)$/gm, (_, kind, rest) => {
    for (const m of (',' + rest).matchAll(/,\s*([\w$]+)\s*=(?!=|>)/g)) exported.add(m[1]);
    return `${kind} ${rest}`;
  });
  out = out.replace(/^export\s+(function|class)\s+([\w$]+)/gm, (_, kind, id) => { exported.add(id); return `${kind} ${id}`; });
  out = out.replace(/^export\s*\{([^}]*)\};?\s*$/gm, (_, names) => { names.split(',').map((n) => n.trim()).filter(Boolean).forEach((n) => exported.add(n)); return ''; });
  if (/^\s*(import|export)\b/m.test(out)) throw new Error(`${name}: unhandled import/export`);
  return `const __${name} = (() => {\n${out}\nreturn { ${[...exported].join(', ')} };\n})();\n`;
}

const html = await read('index.html');
const css = await read('src/style.css');
const body = html.slice(html.indexOf('<!-- BODY-START -->') + 19, html.indexOf('<!-- BODY-END -->'));
const js = (await Promise.all(MODULES.map(async (m) => wrap(m, await read(`src/${m}.js`))))).join('\n');

const inner = body
  .replace(/<link rel="stylesheet" href="src\/style\.css">/, `<style>\n${css}\n</style>`)
  .trim();
const script = `<script type="module">\n${js}\n</script>`;

await mkdir(new URL('dist/', root), { recursive: true });
const headEnd = inner.indexOf('</head>');
await writeFile(new URL('dist/artifact.html', root),
  `${inner.slice(0, headEnd)}${inner.slice(headEnd + 7).replace('<body>', '')}\n${script}\n`.replace(/<\/?body>/g, ''));
await writeFile(new URL('dist/desire-lines.html', root),
  `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n${inner}\n${script}\n</body>\n</html>\n`);
console.log('built dist/desire-lines.html and dist/artifact.html');
