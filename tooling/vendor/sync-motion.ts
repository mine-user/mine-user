import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

const OUT = resolve('src/vendor/motion');
const PACKAGES = ['motion', 'framer-motion', 'motion-dom', 'motion-utils'] as const;
const FLAT = (name: string) => name.replace(/^@/, '').replace('/', '-');

interface ConditionMap {
  [key: string]: Condition;
}
type Condition = string | ConditionMap | null;
type PackageJson = {
  name: string;
  version: string;
  license?: string;
  module?: string;
  main?: string;
  type?: string;
  exports?: Condition;
  types?: string;
};
type Target = { name: string; src: string; dest: string; json: PackageJson };

const readJson = <T,>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;
const isFile = (file: string) => existsSync(file) && statSync(file).isFile();
const targets = new Map<string, Target>();
for (const name of PACKAGES) {
  const src = resolve('node_modules', name);
  targets.set(name, {
    name,
    src,
    dest: name === 'motion' ? OUT : join(OUT, 'deps', FLAT(name)),
    json: readJson(join(src, 'package.json')),
  });
}

const packageNames = [...targets.keys()].sort((a, b) => b.length - a.length);
const findPackage = (specifier: string) =>
  packageNames.find((name) => specifier === name || specifier.startsWith(`${name}/`));
const findOwner = (file: string) =>
  [...targets.values()].find((target) => file === target.src || file.startsWith(`${target.src}${sep}`));
const relativeImport = (from: string, to: string) => {
  const value = relative(dirname(from), to).replace(/\\/g, '/');
  return value.startsWith('.') ? value : `./${value}`;
};
const runtimeCondition = (value: Condition | undefined): string | undefined => {
  if (typeof value === 'string') return value;
  if (!value) return undefined;
  for (const key of ['import', 'module', 'default']) {
    if (key in value) {
      const selected = runtimeCondition(value[key]);
      if (selected) return selected;
    }
  }
  return undefined;
};
const typeCondition = (value: Condition | undefined): string | undefined => {
  if (typeof value === 'string') return value;
  return value && 'types' in value ? typeCondition(value.types) : undefined;
};
const exported = (target: Target, subpath: string) => {
  const value = target.json.exports;
  if (!value || typeof value === 'string') return value;
  const key = subpath ? `./${subpath}` : '.';
  if (key in value) return value[key];
  if (!subpath && value['.']) return value['.'];
  throw new Error(`${target.name} 缺少子路径 ${subpath}`);
};
const runtimeEntry = (target: Target, subpath = '') => {
  const selected = runtimeCondition(exported(target, subpath)) ?? target.json.module ?? target.json.main;
  if (!selected) throw new Error(`${target.name} 缺少运行入口`);
  return resolve(target.src, selected);
};
const typeEntry = (target: Target, subpath = ''): string | undefined => {
  const selected = typeCondition(exported(target, subpath)) ?? target.json.types;
  if (selected) return resolve(target.src, selected);
  const runtime = runtimeEntry(target, subpath);
  const ext = runtime.match(/\.([^.]+)$/)?.[1];
  if (!ext) return undefined;
  const declaration = `${runtime.slice(0, -ext.length - 1)}.${ext === 'mjs' ? 'd.mts' : ext === 'cjs' ? 'd.cts' : 'd.ts'}`;
  return existsSync(declaration) ? declaration : undefined;
};
const resolveRelative = (from: string, specifier: string, types: boolean) => {
  const base = resolve(dirname(from), specifier);
  const ext = base.match(/\.([^.]+)$/)?.[1];
  const candidates = ext && ['js', 'mjs', 'cjs'].includes(ext)
    ? types
      ? [base.replace(/\.(?:js|mjs|cjs)$/, '.d.ts'), base.replace(/\.(?:js|mjs|cjs)$/, '.d.mts'), base.replace(/\.(?:js|mjs|cjs)$/, '.d.cts'), base]
      : [base, base.replace(/\.js$/, '.mjs'), base.replace(/\.js$/, '.cjs')]
    : [
        base,
        ...(types ? ['.d.ts', '.d.mts', '.d.cts'] : ['.mjs', '.js']).map((suffix) => `${base}${suffix}`),
        ...['index.d.ts', 'index.d.mts', 'index.mjs', 'index.js'].map((file) => join(base, file)),
      ];
  const file = candidates.find(isFile);
  if (!file) throw new Error(`无法解析 ${specifier}（位于 ${from}）`);
  return file;
};

const runtimeFiles = new Map<string, string>();
const typeFiles = new Map<string, string>();
const copyRuntime = (sourceFile: string, target: Target): string => {
  const cached = runtimeFiles.get(sourceFile);
  if (cached) return cached;
  const dest = join(target.dest, relative(target.src, sourceFile));
  runtimeFiles.set(sourceFile, dest);
  mkdirSync(dirname(dest), { recursive: true });
  let source = readFileSync(sourceFile, 'utf8');
  const parsed = ts.createSourceFile(sourceFile, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const edits: Array<{ start: number; end: number; text: string }> = [];

  const replace = (literal: ts.StringLiteral, specifier: string) => {
    if (specifier.startsWith('.')) {
      const upstream = resolveRelative(sourceFile, specifier, false);
      const owner = findOwner(upstream);
      if (!owner) throw new Error(`Motion 运行依赖越出闭包：${upstream}`);
      copyRuntime(upstream, owner);
      return;
    }
    if (specifier === 'react' || specifier === 'react/jsx-runtime' || specifier === 'react/jsx-dev-runtime' || specifier === 'react-dom') return;
    const name = findPackage(specifier);
    const dependency = name ? targets.get(name) : undefined;
    if (!dependency) throw new Error(`未登记的 Motion 导入 ${specifier}（位于 ${sourceFile}）`);
    const subpath = name === specifier ? '' : specifier.slice(name!.length + 1);
    const upstream = runtimeEntry(dependency, subpath);
    edits.push({
      start: literal.getStart(parsed) + 1,
      end: literal.getEnd() - 1,
      text: relativeImport(dest, copyRuntime(upstream, dependency)),
    });
  };

  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      replace(node.moduleSpecifier, node.moduleSpecifier.text);
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
      replace(node.arguments[0], node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  for (const change of edits.sort((a, b) => b.start - a.start)) source = source.slice(0, change.start) + change.text + source.slice(change.end);
  writeFileSync(dest, source);
  return dest;
};

const copyTypes = (sourceFile: string, target: Target): string => {
  const cached = typeFiles.get(sourceFile);
  if (cached) return cached;
  const dest = join(target.dest, relative(target.src, sourceFile));
  typeFiles.set(sourceFile, dest);
  mkdirSync(dirname(dest), { recursive: true });
  let source = readFileSync(sourceFile, 'utf8');
  const parsed = ts.createSourceFile(sourceFile, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits: Array<{ start: number; end: number; text: string }> = [];

  const replace = (literal: ts.StringLiteral, specifier: string) => {
    let dependency: Target | undefined;
    let subpath = '';
    if (specifier.startsWith('.')) {
      const upstream = resolveRelative(sourceFile, specifier, true);
      const owner = findOwner(upstream);
      if (!owner) throw new Error(`Motion 类型越出闭包：${upstream}`);
      dependency = owner;
    } else {
      if (specifier === 'react' || specifier === 'react/jsx-runtime' || specifier === 'react-dom') return;
      const name = findPackage(specifier);
      dependency = name ? targets.get(name) : undefined;
      if (!dependency) throw new Error(`未登记的 Motion 类型导入 ${specifier}（位于 ${sourceFile}）`);
      subpath = name === specifier ? '' : specifier.slice(name!.length + 1);
    }
    const upstream = dependency === findOwner(sourceFile) && specifier.startsWith('.')
      ? resolveRelative(sourceFile, specifier, true)
      : typeEntry(dependency, subpath);
    if (!upstream) throw new Error(`${dependency.name} 缺少类型入口`);
    edits.push({
      start: literal.getStart(parsed) + 1,
      end: literal.getEnd() - 1,
      text: relativeImport(dest, copyTypes(upstream, dependency)),
    });
  };

  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      replace(node.moduleSpecifier, node.moduleSpecifier.text);
    }
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
      replace(node.argument.literal, node.argument.literal.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  for (const change of edits.sort((a, b) => b.start - a.start)) source = source.slice(0, change.start) + change.text + source.slice(change.end);
  writeFileSync(dest, source);
  return dest;
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const target of targets.values()) {
  mkdirSync(target.dest, { recursive: true });
  writeFileSync(join(target.dest, 'package.json'), readFileSync(join(target.src, 'package.json')));
  for (const file of readdirSync(target.src)) {
    if (/^LICEN[CS]E/i.test(file) && isFile(join(target.src, file))) writeFileSync(join(target.dest, file), readFileSync(join(target.src, file)));
  }
}

const motion = targets.get('motion')!;
for (const subpath of ['react', 'react-m']) {
  const dir = join(OUT, subpath);
  mkdirSync(dir, { recursive: true });
  const runtime = runtimeEntry(motion, subpath);
  const types = typeEntry(motion, subpath);
  if (!types) throw new Error(`motion/${subpath} 缺少类型`);
  const runtimeRel = relativeImport(join(dir, 'index.mjs'), copyRuntime(runtime, motion));
  const typesRel = relativeImport(join(dir, 'index.d.ts'), copyTypes(types, motion));
  writeFileSync(join(dir, 'index.mjs'), `export * from '${runtimeRel}';\n`);
  writeFileSync(join(dir, 'index.d.ts'), `export * from '${typesRel}';\n`);
  writeFileSync(join(dir, 'index.d.mts'), `export * from '${typesRel}';\n`);
}

const manifest = [...targets.values()].map((target) => ({
  name: target.name,
  version: target.json.version,
  license: target.json.license ?? 'SEE LICENSE',
  directory: target.name === 'motion' ? '.' : `deps/${FLAT(target.name)}`,
}));
writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`已内置 Motion 闭包：${manifest.length} 个包`);
