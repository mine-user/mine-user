import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const OUT = resolve('src/vendor/vercel-speed-insights');
const SRC = resolve('node_modules/@vercel/speed-insights');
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
for (const file of ['dist/next/index.mjs', 'dist/next/index.d.ts']) {
  const dest = join(OUT, file);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, readFileSync(join(SRC, file)));
}
mkdirSync(join(OUT, 'next'), { recursive: true });
const runtimeRel = relativeImport(join(OUT, 'next/index.mjs'), join(OUT, 'dist/next/index.mjs'));
const typesRel = relativeImport(join(OUT, 'next/index.d.ts'), join(OUT, 'dist/next/index.d.ts'));
writeFileSync(join(OUT, 'next/index.mjs'), `export * from '${runtimeRel}';\n`);
writeFileSync(join(OUT, 'next/index.d.ts'), `export * from '${typesRel}';\n`);
writeFileSync(join(OUT, 'next/index.d.mts'), `export * from '${typesRel}';\n`);
writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify([{ name: json.name, version: json.version, license: json.license ?? 'SEE LICENSE', directory: '.' }], null, 2)}\n`);
console.log('已内置 Vercel Speed Insights Next 入口');
