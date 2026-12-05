import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';

const ROOT = resolve('src/vendor/vercel-speed-insights');
const ALLOWED = new Set(['react', 'next/navigation.js']);
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const file = join(dir, entry.name);
  return entry.isDirectory() ? walk(file) : [file];
});
const isFile = (file: string) => existsSync(file) && statSync(file).isFile();
const files = walk(ROOT).filter((file) => /\.(?:m?js|d\.(?:ts|mts|cts))$/.test(file));
const errors: string[] = [];
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, /\.d\.ts$/.test(file) ? ts.ScriptKind.TS : ts.ScriptKind.JS);
  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const specifier = node.moduleSpecifier.text;
      if (specifier.startsWith('.')) {
        if (!isFile(resolve(dirname(file), specifier))) errors.push(`${file}: 相对导入不存在 ${specifier}`);
      } else if (!ALLOWED.has(specifier)) errors.push(`${file}: 残留裸导入 ${specifier}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
}
if (errors.length) {
  console.log(errors.join('\n'));
  process.exit(1);
}
console.log('VERCEL SPEED INSIGHTS IMPORT GRAPH ALL PASS');
