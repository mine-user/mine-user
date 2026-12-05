import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';

const ROOT = resolve('src/vendor/motion');
const ALLOWED = new Set(['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom']);
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const file = join(dir, entry.name);
  return entry.isDirectory() ? walk(file) : [file];
});
const isFile = (file: string) => existsSync(file) && statSync(file).isFile();
const resolveImport = (file: string, specifier: string, types: boolean) => {
  const base = resolve(dirname(file), specifier);
  const ext = base.match(/\.([^.]+)$/)?.[1];
  const candidates = ext && ['js', 'mjs', 'cjs'].includes(ext)
    ? types
      ? [base.replace(/\.(?:js|mjs|cjs)$/, '.d.ts'), base.replace(/\.(?:js|mjs|cjs)$/, '.d.mts'), base.replace(/\.(?:js|mjs|cjs)$/, '.d.cts'), base]
      : [base]
    : [base, ...(types ? ['.d.ts', '.d.mts'] : ['.mjs', '.js']).map((suffix) => `${base}${suffix}`), join(base, 'index.d.ts'), join(base, 'index.mjs'), join(base, 'index.js')];
  return candidates.some(isFile);
};

const files = walk(ROOT).filter((file) => /\.(?:m?js|d\.(?:ts|mts|cts))$/.test(file));
const errors: string[] = [];
let checked = 0;
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  const types = /\.d\.(?:ts|mts|cts)$/.test(file);
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, types ? ts.ScriptKind.TS : ts.ScriptKind.JS);
  const check = (specifier: string, typeImport = types) => {
    if (specifier.startsWith('.')) {
      checked += 1;
      if (!resolveImport(file, specifier, typeImport)) errors.push(`${file}: 相对导入不存在 ${specifier}`);
    } else if (!ALLOWED.has(specifier)) {
      errors.push(`${file}: 残留裸导入 ${specifier}`);
    }
  };
  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) check(node.moduleSpecifier.text);
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) check(node.arguments[0].text, false);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) check(node.argument.literal.text, true);
    ts.forEachChild(node, visit);
  };
  visit(parsed);
}
console.log(`检查 Motion ${files.length} 个文件、${checked} 个相对导入`);
if (errors.length) {
  console.log(errors.join('\n'));
  process.exit(1);
}
console.log('MOTION IMPORT GRAPH ALL PASS');
