import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const OUT = resolve('src/vendor/parallax');
const SRC = resolve('node_modules/parallax-js');
const json = JSON.parse(readFileSync(join(SRC, 'package.json'), 'utf8')) as { name: string; version: string; license?: string };
const isFile = (file: string) => existsSync(file) && statSync(file).isFile();
const relativeImport = (from: string, to: string) => {
  const value = relative(dirname(from), to).replace(/\\/g, '/');
  return value.startsWith('.') ? value : `./${value}`;
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'package.json'), readFileSync(join(SRC, 'package.json')));
for (const file of readdirSync(SRC)) {
  if (/^LICEN[CS]E/i.test(file) && isFile(join(SRC, file))) writeFileSync(join(OUT, file), readFileSync(join(SRC, file)));
}
const runtime = join(OUT, 'dist/parallax.js');
mkdirSync(dirname(runtime), { recursive: true });
let source = readFileSync(join(SRC, 'dist/parallax.js'), 'utf8');
const fallback = 'var a=typeof require=="function"&&require;if(!u&&a)return a(o,!0);if(i)return i(o,!0);';
const externalRequire = 'var i=typeof require=="function"&&require;';
if (!source.includes(fallback) || !source.includes(externalRequire)) {
  throw new Error('Parallax Browserify loader 布局变化，请重新核对内置适配');
}
source = source.replace(fallback, '').replace(externalRequire, 'var i;');
writeFileSync(runtime, source);
writeFileSync(join(OUT, 'index.mjs'), `import value from '${relativeImport(join(OUT, 'index.mjs'), runtime)}';\nexport default value;\n`);
writeFileSync(join(OUT, 'index.d.ts'), `interface ParallaxInstance {
  destroy(): void;
  enable(): void;
  disable(): void;
}

interface ParallaxConstructor {
  new (element: HTMLElement, options?: Record<string, unknown>): ParallaxInstance;
}

declare const Parallax: ParallaxConstructor;
export default Parallax;
`);
writeFileSync(join(OUT, 'index.d.mts'), readFileSync(join(OUT, 'index.d.ts')));
writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify([{ name: json.name, version: json.version, license: json.license ?? 'SEE LICENSE', directory: '.' }], null, 2)}\n`);
console.log('已内置 Parallax 自包含浏览器 bundle');
