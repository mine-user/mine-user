import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';

const OUT = resolve('src/vendor/react-hook-form');
const SRC = resolve('node_modules/react-hook-form');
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
    : [base, `${base}.d.ts`, join(base, 'index.d.ts')];
  const file = candidates.find(isFile);
  if (!file) throw new Error(`无法解析 React Hook Form 类型 ${specifier}（位于 ${from}）`);
  return file;
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'package.json'), readFileSync(join(SRC, 'package.json')));
for (const file of readdirSync(SRC)) {
  if (/^LICEN[CS]E/i.test(file) && isFile(join(SRC, file))) writeFileSync(join(OUT, file), readFileSync(join(SRC, file)));
}

const runtime = join(OUT, 'dist/index.esm.mjs');
mkdirSync(dirname(runtime), { recursive: true });
writeFileSync(runtime, readFileSync(join(SRC, 'dist/index.esm.mjs')));

const copied = new Map<string, string>();
const copyTypes = (sourceFile: string): string => {
  const cached = copied.get(sourceFile);
  if (cached) return cached;
  const dest = join(OUT, relative(SRC, sourceFile));
  copied.set(sourceFile, dest);
  mkdirSync(dirname(dest), { recursive: true });
  let source = readFileSync(sourceFile, 'utf8');
  const parsed = ts.createSourceFile(sourceFile, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits: Array<{ start: number; end: number; text: string }> = [];
  const replace = (literal: ts.StringLiteral, specifier: string) => {
    if (!specifier.startsWith('.')) {
      if (specifier !== 'react' && specifier !== 'react/jsx-runtime') throw new Error(`未登记的 React Hook Form 类型导入 ${specifier}`);
      return;
    }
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

const types = copyTypes(join(SRC, 'dist/index.d.ts'));
const runtimeRel = relativeImport(join(OUT, 'index.mjs'), runtime);
const typesRel = relativeImport(join(OUT, 'index.d.ts'), types);
writeFileSync(join(OUT, 'index.mjs'), `export * from '${runtimeRel}';\n`);
writeFileSync(join(OUT, 'index.d.ts'), `export * from '${typesRel}';\n`);
writeFileSync(join(OUT, 'index.d.mts'), `export * from '${typesRel}';\n`);
writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify([{ name: json.name, version: json.version, license: json.license ?? 'SEE LICENSE', directory: '.' }], null, 2)}\n`);
console.log('已内置 React Hook Form');
