import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';

const ROOT = resolve('src/vendor/zod');
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const file = join(dir, entry.name);
  return entry.isDirectory() ? walk(file) : [file];
});
const isFile = (file: string) => existsSync(file) && statSync(file).isFile();
const files = walk(ROOT).filter((file) => /\.(?:m?js|cjs|d\.(?:ts|mts|cts))$/.test(file));
const errors: string[] = [];
let checked = 0;
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  const types = /\.d\.(?:ts|mts|cts)$/.test(file);
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, types ? ts.ScriptKind.TS : ts.ScriptKind.JS);
  const check = (specifier: string) => {
    if (!specifier.startsWith('.')) {
      errors.push(`${file}: 残留裸导入 ${specifier}`);
      return;
    }
    checked += 1;
    const base = resolve(dirname(file), specifier);
    const ext = base.match(/\.([^.]+)$/)?.[1];
    const candidates = ext && ['js', 'mjs', 'cjs'].includes(ext)
      ? types
        ? [base.replace(/\.(?:js|mjs|cjs)$/, '.d.ts'), base.replace(/\.(?:js|mjs|cjs)$/, '.d.mts'), base.replace(/\.(?:js|mjs|cjs)$/, '.d.cts')]
        : [base]
      : [base, `${base}.js`, `${base}.d.ts`, `${base}.d.cts`, join(base, 'index.js'), join(base, 'index.d.ts'), join(base, 'index.d.cts')];
    if (!candidates.some(isFile)) errors.push(`${file}: 相对导入不存在 ${specifier}`);
  };
  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) check(node.moduleSpecifier.text);
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) check(node.arguments[0].text);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) check(node.argument.literal.text);
    ts.forEachChild(node, visit);
  };
  visit(parsed);
}
console.log(`检查 Zod ${files.length} 个文件、${checked} 个相对导入`);
if (errors.length) {
  console.log(errors.join('\n'));
  process.exit(1);
}
console.log('ZOD IMPORT GRAPH ALL PASS');
