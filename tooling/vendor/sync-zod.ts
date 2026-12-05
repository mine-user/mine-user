import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';

const OUT = resolve('src/vendor/zod');
const SRC = resolve('node_modules/zod');
const json = JSON.parse(readFileSync(join(SRC, 'package.json'), 'utf8')) as { name: string; version: string; license?: string };
const isFile = (file: string) => existsSync(file) && statSync(file).isFile();
const relativeImport = (from: string, to: string) => {
  const value = relative(dirname(from), to).replace(/\\/g, '/');
  return value.startsWith('.') ? value : `./${value}`;
};
const resolveType = (from: string, specifier: string) => {
  const base = resolve(dirname(from), specifier);
  const ext = base.match(/\.([^.]+)$/)?.[1];
  const candidates = ext && ['js', 'mjs', 'cjs'].includes(ext)
    ? [base.replace(/\.(?:js|mjs|cjs)$/, '.d.ts'), base.replace(/\.(?:js|mjs|cjs)$/, '.d.mts'), base.replace(/\.(?:js|mjs|cjs)$/, '.d.cts')]
    : [base, `${base}.d.ts`, `${base}.d.cts`, join(base, 'index.d.ts'), join(base, 'index.d.cts')];
  const file = candidates.find(isFile);
  if (!file) throw new Error(`无法解析 Zod 类型 ${specifier}（位于 ${from}）`);
  return file;
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'package.json'), readFileSync(join(SRC, 'package.json')));
for (const file of readdirSync(SRC)) {
  if (/^LICEN[CS]E/i.test(file) && isFile(join(SRC, file))) writeFileSync(join(OUT, file), readFileSync(join(SRC, file)));
}

const runtimeFiles = new Set<string>();
const copyRuntime = (sourceFile: string) => {
  if (runtimeFiles.has(sourceFile)) return;
  runtimeFiles.add(sourceFile);
  const dest = join(OUT, relative(SRC, sourceFile));
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, readFileSync(sourceFile));
  const source = readFileSync(sourceFile, 'utf8');
  const parsed = ts.createSourceFile(sourceFile, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text.startsWith('.')) {
      const base = resolve(dirname(sourceFile), node.moduleSpecifier.text);
      const upstream = [base, `${base}.js`, `${base}.mjs`].find(isFile);
      if (!upstream) throw new Error(`无法解析 Zod 运行导入 ${node.moduleSpecifier.text}`);
      copyRuntime(upstream);
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0]) && node.arguments[0].text.startsWith('.')) {
      const base = resolve(dirname(sourceFile), node.arguments[0].text);
      const upstream = [base, `${base}.js`, `${base}.mjs`].find(isFile);
      if (!upstream) throw new Error(`无法解析 Zod 动态导入 ${node.arguments[0].text}`);
      copyRuntime(upstream);
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
};
copyRuntime(join(SRC, 'index.js'));

const typeFiles = new Map<string, string>();
const copyTypes = (sourceFile: string): string => {
  const cached = typeFiles.get(sourceFile);
  if (cached) return cached;
  const dest = join(OUT, relative(SRC, sourceFile));
  typeFiles.set(sourceFile, dest);
  mkdirSync(dirname(dest), { recursive: true });
  let source = readFileSync(sourceFile, 'utf8');
  const parsed = ts.createSourceFile(sourceFile, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits: Array<{ start: number; end: number; text: string }> = [];
  const replace = (literal: ts.StringLiteral, specifier: string) => {
    if (!specifier.startsWith('.')) throw new Error(`未登记的 Zod 类型导入 ${specifier}（位于 ${sourceFile}）`);
    edits.push({ start: literal.getStart(parsed) + 1, end: literal.getEnd() - 1, text: relativeImport(dest, copyTypes(resolveType(sourceFile, specifier))) });
  };
  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) replace(node.moduleSpecifier, node.moduleSpecifier.text);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) replace(node.argument.literal, node.argument.literal.text);
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  for (const change of edits.sort((a, b) => b.start - a.start)) source = source.slice(0, change.start) + change.text + source.slice(change.end);
  writeFileSync(dest, source);
  return dest;
};

const rootTypes = copyTypes(join(SRC, 'index.d.cts'));
writeFileSync(join(OUT, 'index.mjs'), "export * from './index.js';\nexport { default } from './index.js';\n");
writeFileSync(join(OUT, 'index.d.ts'), `export * from '${relativeImport(join(OUT, 'index.d.ts'), rootTypes)}';\nexport { default } from '${relativeImport(join(OUT, 'index.d.ts'), rootTypes)}';\n`);
writeFileSync(join(OUT, 'index.d.mts'), `export * from '${relativeImport(join(OUT, 'index.d.mts'), rootTypes)}';\nexport { default } from '${relativeImport(join(OUT, 'index.d.mts'), rootTypes)}';\n`);
for (const subpath of ['v3', 'v4/core']) {
  const dir = join(OUT, subpath);
  mkdirSync(dir, { recursive: true });
  const types = copyTypes(join(SRC, subpath, 'index.d.cts'));
  const rel = relativeImport(join(dir, 'index.d.ts'), types);
  writeFileSync(join(dir, 'index.d.ts'), `export * from '${rel}';\n`);
  writeFileSync(join(dir, 'index.d.mts'), `export * from '${rel}';\n`);
}
writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify([{ name: json.name, version: json.version, license: json.license ?? 'SEE LICENSE', directory: '.' }], null, 2)}\n`);
console.log('已内置 Zod 运行与类型闭包');
