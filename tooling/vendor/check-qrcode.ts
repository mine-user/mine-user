import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';

const ROOT = resolve('src/vendor/qrcode');
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const file = join(dir, entry.name);
  return entry.isDirectory() ? walk(file) : [file];
});
const isFile = (file: string) => existsSync(file) && statSync(file).isFile();
const resolveImport = (file: string, specifier: string) => {
  const base = resolve(dirname(file), specifier);
  return [base, `${base}.js`, `${base}.mjs`, join(base, 'index.js')].some(isFile);
};
const files = walk(ROOT).filter((file) => /\.(?:m?js|d\.(?:ts|mts|cts))$/.test(file));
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
    if (!resolveImport(file, specifier)) errors.push(`${file}: 相对导入不存在 ${specifier}`);
  };
  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) check(node.moduleSpecifier.text);
    if (ts.isCallExpression(node) && node.arguments[0] && ts.isStringLiteral(node.arguments[0]) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) check(node.arguments[0].text);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) check(node.argument.literal.text);
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  for (const match of source.matchAll(/\/\/\/\s*<reference\s+(path|types)=["']([^"']+)["']\s*\/>/g)) {
    if (match[1] === 'types') {
      if (match[2] !== 'node') errors.push(`${file}: 残留裸类型引用 ${match[2]}`);
    } else {
      checked += 1;
      if (!isFile(resolve(dirname(file), match[2]))) errors.push(`${file}: 类型路径引用不存在 ${match[2]}`);
    }
  }
}
console.log(`检查二维码 ${files.length} 个文件、${checked} 个相对导入`);
if (errors.length) {
  console.log(errors.join('\n'));
  process.exit(1);
}
console.log('QRCODE IMPORT GRAPH ALL PASS');
