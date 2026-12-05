import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

const OUT = resolve('src/vendor/qrcode');
const PACKAGES = ['qrcode', 'dijkstrajs', '@types/qrcode'] as const;
const FLAT = (name: string) => name.replace(/^@/, '').replace('/', '-');
type PackageJson = {
  name: string;
  version: string;
  license?: string;
  main?: string;
  module?: string;
  browser?: Record<string, string | false>;
  types?: string;
};
type Target = { name: string; src: string; dest: string; json: PackageJson };

const readJson = <T,>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;
const isFile = (file: string) => existsSync(file) && statSync(file).isFile();
const targets = new Map<string, Target>();
for (const name of PACKAGES) {
  const src = resolve('node_modules', name);
  targets.set(name, { name, src, dest: name === 'qrcode' ? OUT : join(OUT, 'deps', FLAT(name)), json: readJson(join(src, 'package.json')) });
}
const findOwner = (file: string) => [...targets.values()].find((target) => file === target.src || file.startsWith(`${target.src}${sep}`));
const relativeImport = (from: string, to: string) => {
  const value = relative(dirname(from), to).replace(/\\/g, '/');
  return value.startsWith('.') ? value : `./${value}`;
};
const resolveRelative = (from: string, specifier: string) => {
  const base = resolve(dirname(from), specifier);
  const file = [base, `${base}.js`, `${base}.mjs`, join(base, 'index.js')].find(isFile);
  if (!file) throw new Error(`无法解析 ${specifier}（位于 ${from}）`);
  return file;
};
const browserMapping = (target: Target, file: string) => {
  if (!target.json.browser) return undefined;
  return target.json.browser[`./${relative(target.src, file).replace(/\\/g, '/')}`];
};

const runtimeFiles = new Map<string, string>();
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
    if (isBuiltin(specifier)) return;
    let destFile: string;
    if (specifier.startsWith('.')) {
      const upstream = resolveRelative(sourceFile, specifier);
      const owner = findOwner(upstream);
      if (!owner) throw new Error(`二维码运行依赖越出闭包：${upstream}`);
      const mapped = browserMapping(owner, upstream);
      if (mapped === false) {
        destFile = join(owner.dest, 'browser-empty.js');
        writeFileSync(destFile, 'module.exports = {};\n');
      } else {
        destFile = copyRuntime(mapped ? resolve(owner.src, mapped) : upstream, owner);
      }
    } else {
      const dependency = targets.get(specifier);
      if (!dependency?.json.main) throw new Error(`未登记的二维码导入 ${specifier}（位于 ${sourceFile}）`);
      destFile = copyRuntime(resolve(dependency.src, dependency.json.main), dependency);
    }
    edits.push({ start: literal.getStart(parsed) + 1, end: literal.getEnd() - 1, text: relativeImport(dest, destFile) });
  };

  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'require' && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
      replace(node.arguments[0], node.arguments[0].text);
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

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const target of targets.values()) {
  mkdirSync(target.dest, { recursive: true });
  writeFileSync(join(target.dest, 'package.json'), readFileSync(join(target.src, 'package.json')));
  for (const file of readdirSync(target.src)) {
    if (/^LICEN[CS]E/i.test(file) && isFile(join(target.src, file))) writeFileSync(join(target.dest, file), readFileSync(join(target.src, file)));
  }
}

const qrcode = targets.get('qrcode')!;
if (!qrcode.json.main) throw new Error('qrcode 缺少主入口');
const mappedEntry = browserMapping(qrcode, resolve(qrcode.src, qrcode.json.main));
if (typeof mappedEntry !== 'string') throw new Error('qrcode 缺少浏览器入口映射');
const runtime = copyRuntime(resolve(qrcode.src, mappedEntry), qrcode);
const runtimeRel = relativeImport(join(OUT, 'index.mjs'), runtime);
writeFileSync(join(OUT, 'index.mjs'), [
  `import value from '${runtimeRel}';`,
  'export default value;',
  'export const create = value.create;',
  'export const toCanvas = value.toCanvas;',
  'export const toDataURL = value.toDataURL;',
  'export const toString = value.toString;',
  '',
].join('\n'));

const types = targets.get('@types/qrcode')!;
const typeDest = join(types.dest, 'index.d.ts');
writeFileSync(typeDest, readFileSync(join(types.src, 'index.d.ts')));
const typesRel = relativeImport(join(OUT, 'index.d.ts'), typeDest);
writeFileSync(join(OUT, 'index.d.ts'), `export * from '${typesRel}';\n`);
writeFileSync(join(OUT, 'index.d.mts'), `export * from '${typesRel}';\n`);

const manifest = [...targets.values()].map((target) => ({
  name: target.name,
  version: target.json.version,
  license: target.json.license ?? 'SEE LICENSE',
  directory: target.name === 'qrcode' ? '.' : `deps/${FLAT(target.name)}`,
}));
writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`已内置二维码闭包：${manifest.length} 个包`);
