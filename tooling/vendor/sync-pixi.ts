/**
 * 把 PixiJS 及其运行时闭包同步到 src/vendor/pixi。
 *
 * 仅用于升级/重同步：临时 bun add 回 Pixi 包，运行本脚本，再 bun remove。
 * Pixi 发布文件使用 ESM；url / earcut / eventemitter3 及其传递依赖是 CJS，
 * 因此分别重写 import / export 与 require，避免依赖 node_modules 的入口约定。
 *
 * 运行：bun run tooling/vendor/sync-pixi.ts
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

const ROOTS = [
  '@pixi/app',
  '@pixi/core',
  '@pixi/display',
  '@pixi/interaction',
  '@pixi/math',
  '@pixi/ticker',
  '@pixi/utils',
] as const;

const OUT = 'src/vendor/pixi';
const CJS_WRAPPERS = new Set(['eventemitter3', 'earcut', 'url']);

type PackageJson = {
  name: string;
  version: string;
  license?: string;
  main?: string;
  module?: string;
  types?: string;
  typings?: string;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  browser?: Record<string, string | false>;
};

type Target = {
  name: string;
  flat: string;
  src: string;
  dest: string;
  json: PackageJson;
  kind: 'pixi' | 'runtime' | 'types';
};

const readJson = <T,>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;
const flatName = (name: string) =>
  name.startsWith('@pixi/')
    ? name.slice('@pixi/'.length)
    : name.replace(/^@/, '').replace('/', '-');
const files = (dir: string): string[] => {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? files(full) : [full];
  });
};

const packages = new Map<string, Target>();
const queue: string[] = [...ROOTS];
while (queue.length) {
  const name = queue.shift()!;
  if (packages.has(name)) continue;
  const src = resolve('node_modules', name);
  const json = readJson<PackageJson>(join(src, 'package.json'));
  const flat = flatName(name);
  const kind = name.startsWith('@pixi/') ? 'pixi' : name.startsWith('@types/') ? 'types' : 'runtime';
  packages.set(name, { name, flat, src, dest: resolve(OUT, flat), json, kind });
  for (const dep of Object.keys({ ...json.peerDependencies, ...json.dependencies })) queue.push(dep);
}

const names = [...packages.keys()].sort((a, b) => b.length - a.length);
if (new Set([...packages.values()].map((p) => p.flat)).size !== packages.size) {
  throw new Error('扁平化后的目录名发生碰撞');
}

const relativeImport = (fromFile: string, toFile: string) => {
  let rel = relative(dirname(fromFile), toFile).replace(/\\/g, '/');
  if (!rel.startsWith('.')) rel = `./${rel}`;
  return rel;
};

const findPackage = (specifier: string) =>
  names.find((name) => specifier === name || specifier.startsWith(`${name}/`));

const sourceRoots = [...packages.values()].sort((a, b) => b.src.length - a.src.length);
const findOwner = (file: string) =>
  sourceRoots.find((target) => file === target.src || file.startsWith(`${target.src}${sep}`));

const copiedRuntime = new Map<string, string>();

const copyRuntimeFile = (upstreamFile: string, target: Target): string => {
  const existing = copiedRuntime.get(upstreamFile);
  if (existing) return existing;

  const dest = join(target.dest, relative(target.src, upstreamFile));
  copiedRuntime.set(upstreamFile, dest);
  mkdirSync(dirname(dest), { recursive: true });

  let source = readFileSync(upstreamFile, 'utf8');
  const parsed = ts.createSourceFile(upstreamFile, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const edits: Array<{ start: number; end: number; text: string }> = [];

  const copyResolved = (specifier: string) => {
    const resolved = createRequire(upstreamFile).resolve(specifier);
    const owner = findOwner(resolved);
    if (!owner) throw new Error(`运行时依赖越出 Pixi 闭包：${specifier}（位于 ${upstreamFile}）`);
    const browserKey = `./${relative(owner.src, resolved).replace(/\\/g, '/')}`;
    if (owner.json.browser?.[browserKey] === false) {
      const empty = join(owner.dest, 'browser-empty.js');
      writeFileSync(empty, 'module.exports = {};\n');
      return empty;
    }
    return copyRuntimeFile(resolved, owner);
  };

  const addEdit = (literal: ts.StringLiteral, esm: boolean) => {
    const specifier = literal.text;
    if (specifier.startsWith('.')) {
      if (!esm) {
        const resolvedDest = copyResolved(specifier);
        edits.push({
          start: literal.getStart(parsed) + 1,
          end: literal.getEnd() - 1,
          text: relativeImport(dest, resolvedDest),
        });
      }
      return;
    }

    if (esm) {
      const name = findPackage(specifier);
      const dependency = name ? packages.get(name) : undefined;
      if (!dependency || (!dependency.name.startsWith('@pixi/') && !CJS_WRAPPERS.has(dependency.name))) {
        throw new Error(`未登记的 Pixi ESM 导入：${specifier}（位于 ${upstreamFile}）`);
      }
      const entry = join(dependency.dest, 'index.mjs');
      edits.push({
        start: literal.getStart(parsed) + 1,
        end: literal.getEnd() - 1,
        text: relativeImport(dest, entry),
      });
      return;
    }

    const resolvedDest = copyResolved(specifier);
    edits.push({
      start: literal.getStart(parsed) + 1,
      end: literal.getEnd() - 1,
      text: relativeImport(dest, resolvedDest),
    });
  };

  const visit = (node: ts.Node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      addEdit(node.moduleSpecifier, true);
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      addEdit(node.arguments[0], true);
    }
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'require' &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      addEdit(node.arguments[0], false);
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);

  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    source = source.slice(0, edit.start) + edit.text + source.slice(edit.end);
  }
  writeFileSync(dest, source);
  return dest;
};

const rewriteTypes = (source: string, file: string) => {
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits: Array<{ start: number; end: number; text: string }> = [];

  const addEdit = (literal: ts.StringLiteral) => {
    const specifier = literal.text;
    if (specifier.startsWith('.')) return;
    const name = findPackage(specifier);
    let target = name ? packages.get(name) : undefined;
    if (specifier === 'earcut') target = packages.get('@types/earcut');
    if (!target) throw new Error(`未登记的 Pixi 类型导入：${specifier}（位于 ${file}）`);
    const entry = join(target.dest, 'index.d.ts');
    edits.push({
      start: literal.getStart(parsed) + 1,
      end: literal.getEnd() - 1,
      text: relativeImport(file, entry),
    });
  };

  const visit = (node: ts.Node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      addEdit(node.moduleSpecifier);
    }
    if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    ) {
      addEdit(node.argument.literal);
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);

  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    source = source.slice(0, edit.start) + edit.text + source.slice(edit.end);
  }
  return source;
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

for (const target of packages.values()) {
  mkdirSync(target.dest, { recursive: true });
  writeFileSync(join(target.dest, 'package.json'), readFileSync(join(target.src, 'package.json')));
  for (const license of readdirSync(target.src)) {
    if (/^LICEN[CS]E/i.test(license) && existsSync(join(target.src, license))) {
      writeFileSync(join(target.dest, license), readFileSync(join(target.src, license)));
    }
  }
}

for (const target of packages.values()) {
  if (target.kind !== 'pixi') continue;
  if (!target.json.module || !target.json.types) throw new Error(`${target.name} 缺少 ESM 入口或类型`);
  copyRuntimeFile(join(target.src, target.json.module), target);

  const typesDir = join(target.dest, 'types');
  mkdirSync(typesDir, { recursive: true });
  const typeEntry = join(typesDir, 'index.d.ts');
  const upstreamTypes = rewriteTypes(readFileSync(join(target.src, target.json.types), 'utf8'), typeEntry);
  writeFileSync(
    typeEntry,
    target.name === '@pixi/core'
      ? `/// <reference path="../../types-offscreencanvas/index.d.ts" />\n${upstreamTypes}`
      : upstreamTypes,
  );
  const globalTypes = join(target.src, 'global.d.ts');
  if (existsSync(globalTypes)) {
    const globalDest = join(typesDir, 'global.d.ts');
    writeFileSync(
      globalDest,
      rewriteTypes(readFileSync(globalTypes, 'utf8'), globalDest),
    );
  }

  const esmRel = relativeImport(join(target.dest, 'index.mjs'), join(target.dest, target.json.module));
  const typesRel = relativeImport(join(target.dest, 'index.d.ts'), typeEntry);
  writeFileSync(join(target.dest, 'index.mjs'), `export * from '${esmRel}';\n`);
  writeFileSync(join(target.dest, 'index.d.ts'), `export * from '${typesRel}';\n`);
  writeFileSync(join(target.dest, 'index.d.mts'), `export * from '${typesRel}';\n`);
}

for (const name of CJS_WRAPPERS) {
  const target = packages.get(name)!;
  if (!target.json.main) throw new Error(`${name} 缺少 CJS 入口`);
  const main = copyRuntimeFile(join(target.src, target.json.main), target);
  const mainRel = relativeImport(join(target.dest, 'index.mjs'), main);
  const wrapper =
    name === 'url'
      ? `import value from '${mainRel}';\nexport default value;\nexport const parse = value.parse;\nexport const format = value.format;\nexport const resolve = value.resolve;\n`
      : `import value from '${mainRel}';\nexport default value;\n`;
  writeFileSync(join(target.dest, 'index.mjs'), wrapper);
}

const eventEmitterTypes = packages.get('eventemitter3')!;
writeFileSync(
  join(eventEmitterTypes.dest, 'index.d.ts'),
  rewriteTypes(readFileSync(join(eventEmitterTypes.src, 'index.d.ts'), 'utf8'), join(eventEmitterTypes.dest, 'index.d.ts')),
);

for (const name of ['@types/earcut', '@types/offscreencanvas']) {
  const target = packages.get(name)!;
  writeFileSync(
    join(target.dest, 'index.d.ts'),
    rewriteTypes(readFileSync(join(target.src, 'index.d.ts'), 'utf8'), join(target.dest, 'index.d.ts')),
  );
}

const manifest = [...packages.values()]
  .sort((a, b) => a.name.localeCompare(b.name))
  .map(({ name, json, flat, kind }) => ({
    name,
    version: json.version,
    license: json.license ?? 'SEE LICENSE',
    flat,
    kind,
  }));
writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`已内置 ${manifest.length} 个包到 ${OUT}/`);
console.log(manifest.map((p) => `${p.name}@${p.version}`).join('\n'));
