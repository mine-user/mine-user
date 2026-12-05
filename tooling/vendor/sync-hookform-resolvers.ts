import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';

const OUT = resolve('src/vendor/hookform-resolvers');
const SRC = resolve('node_modules/@hookform/resolvers');
const RHF_TYPES = resolve('src/vendor/react-hook-form/index.d.ts');
const ZOD_TYPES = resolve('src/vendor/zod');
const json = JSON.parse(readFileSync(join(SRC, 'package.json'), 'utf8')) as { name: string; version: string; license?: string };
const isFile = (file: string) => existsSync(file) && statSync(file).isFile();
const relativeImport = (from: string, to: string) => {
  const value = relative(dirname(from), to).replace(/\\/g, '/');
  return value.startsWith('.') ? value : `./${value}`;
};
const resolveType = (from: string, specifier: string) => {
  const base = resolve(dirname(from), specifier);
  const file = [base, `${base}.d.ts`, join(base, 'index.d.ts')].find(isFile);
  if (!file) throw new Error(`无法解析解析器类型 ${specifier}（位于 ${from}）`);
  return file;
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'package.json'), readFileSync(join(SRC, 'package.json')));
for (const file of readdirSync(SRC)) {
  if (/^LICEN[CS]E/i.test(file) && isFile(join(SRC, file))) writeFileSync(join(OUT, file), readFileSync(join(SRC, file)));
}

const rewriteRuntime = (sourceFile: string) => {
  const dest = join(OUT, relative(SRC, sourceFile));
  mkdirSync(dirname(dest), { recursive: true });
  let source = readFileSync(sourceFile, 'utf8');
  const parsed = ts.createSourceFile(sourceFile, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const edits: Array<{ start: number; end: number; text: string }> = [];
  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const specifier = node.moduleSpecifier.text;
      let replacement: string | undefined;
      if (specifier === '@hookform/resolvers') replacement = relativeImport(dest, join(OUT, 'dist/resolvers.mjs'));
      if (specifier === 'react-hook-form') replacement = relativeImport(dest, resolve('src/vendor/react-hook-form/dist/index.esm.mjs'));
      if (replacement) edits.push({ start: node.moduleSpecifier.getStart(parsed) + 1, end: node.moduleSpecifier.getEnd() - 1, text: replacement });
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  for (const change of edits.sort((a, b) => b.start - a.start)) source = source.slice(0, change.start) + change.text + source.slice(change.end);
  writeFileSync(dest, source);
  return dest;
};
rewriteRuntime(join(SRC, 'dist/resolvers.mjs'));
const zodRuntime = rewriteRuntime(join(SRC, 'zod/dist/zod.mjs'));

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
    let target: string | undefined;
    if (specifier.startsWith('.')) target = copyTypes(resolveType(sourceFile, specifier));
    else if (specifier === 'react-hook-form') target = RHF_TYPES;
    else if (specifier === 'zod/v3') target = join(ZOD_TYPES, 'v3/index.d.ts');
    else if (specifier === 'zod/v4/core') target = join(ZOD_TYPES, 'v4/core/index.d.ts');
    else throw new Error(`未登记的解析器类型导入 ${specifier}（位于 ${sourceFile}）`);
    edits.push({ start: literal.getStart(parsed) + 1, end: literal.getEnd() - 1, text: relativeImport(dest, target) });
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
copyTypes(join(SRC, 'dist/index.d.ts'));
const zodTypes = copyTypes(join(SRC, 'zod/dist/index.d.ts'));
const runtimeRel = relativeImport(join(OUT, 'zod/index.mjs'), zodRuntime);
const typesRel = relativeImport(join(OUT, 'zod/index.d.ts'), zodTypes);
writeFileSync(join(OUT, 'zod/index.mjs'), `export * from '${runtimeRel}';\n`);
writeFileSync(join(OUT, 'zod/index.d.ts'), `export * from '${typesRel}';\n`);
writeFileSync(join(OUT, 'zod/index.d.mts'), `export * from '${typesRel}';\n`);
writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify([{ name: json.name, version: json.version, license: json.license ?? 'SEE LICENSE', directory: '.' }], null, 2)}\n`);
console.log('已内置 Hook Form Zod resolver');
