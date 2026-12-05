import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';

const ROOT = resolve('src/vendor/react-hook-form');
const ALLOWED = new Set(['react', 'react/jsx-runtime']);
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const file = join(dir, entry.name);
  return entry.isDirectory() ? walk(file) : [file];
});
const isFile = (file: string) => existsSync(file) && statSync(file).isFile();
const files = walk(ROOT).filter((file) => /\.(?:m?js|d\.(?:ts|mts|cts))$/.test(file));
const errors: string[] = [];
let checked = 0;
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  const types = /\.d\.(?:ts|mts|cts)$/.test(file);
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, types ? ts.ScriptKind.TS : ts.ScriptKind.JS);
  const check = (specifier: string) => {
    if (!specifier.startsWith('.')) {
      if (!ALLOWED.has(specifier)) errors.push(`${file}: 残留裸导入 ${specifier}`);
      return;
    }
    checked += 1;
    const base = resolve(dirname(file), specifier);
    if (![base, `${base}.d.ts`, `${base}.js`, join(base, 'index.d.ts')].some(isFile)) errors.push(`${file}: 相对导入不存在 ${specifier}`);
  };
  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) check(node.moduleSpecifier.text);
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) check(node.arguments[0].text);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) check(node.argument.literal.text);
    ts.forEachChild(node, visit);
  };
  visit(parsed);
}
console.log(`检查 React Hook Form ${files.length} 个文件、${checked} 个相对导入`);
if (errors.length) {
  console.log(errors.join('\n'));
  process.exit(1);
}
console.log('REACT HOOK FORM IMPORT GRAPH ALL PASS');
