/**
 * 把 Radix 组件树从 node_modules 同步到 src/vendor/radix。
 *
 * 仅用于升级/重同步：临时 bun add 回上游包，跑本脚本，再 bun remove。
 * 同步器会递归复制所有运行文件、保留各包许可证，并把包间裸导入改写成相对路径；
 * React / React DOM 属于框架，继续保留为普通依赖。
 *
 * 运行：bun run tooling/vendor/sync-radix.ts
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import ts from 'typescript';

const ROOTS = [
  '@radix-ui/react-dialog',
  '@radix-ui/react-tooltip',
  '@radix-ui/react-label',
  '@radix-ui/react-separator',
  '@radix-ui/react-slot',
] as const;

const FRAMEWORK = new Set(['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime']);
const OUT = 'src/vendor/radix';

type PackageJson = {
  name: string;
  version: string;
  license?: string;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  exports?: Record<string, unknown> | string;
  module?: string;
  main?: string;
  types?: string;
  typings?: string;
};

type Target = { name: string; flat: string; src: string; dest: string; json: PackageJson };

const readJson = <T,>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;
const flatName = (name: string) =>
  name.startsWith('@radix-ui/')
    ? name.slice('@radix-ui/'.length)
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
  const src = join('node_modules', name);
  const json = readJson<PackageJson>(join(src, 'package.json'));
  const flat = flatName(name);
  const target = { name, flat, src, dest: join(OUT, flat), json };
  packages.set(name, target);
  for (const dep of Object.keys(json.dependencies ?? {})) queue.push(dep);
}

const names = [...packages.keys()].sort((a, b) => b.length - a.length);
if (new Set([...packages.values()].map((p) => p.flat)).size !== packages.size) {
  throw new Error('扁平化后的目录名发生碰撞');
}

/** 按当前文件类型选择 exports 分支：声明文件取 types，运行文件取 import */
const pickExport = (value: unknown, types: boolean): string | undefined => {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  if (types && typeof record.types === 'string') return record.types;
  if (record.import !== undefined) return pickExport(record.import, types);
  if (typeof record.default === 'string') return record.default;
  if (record.default !== undefined) return pickExport(record.default, types);
  if (!types && typeof record.module === 'string') return record.module;
  if (!types && record.module !== undefined) return pickExport(record.module, types);
  return undefined;
};

const relativeImport = (fromFile: string, toFile: string) => {
  let rel = relative(dirname(fromFile), toFile).replace(/\\/g, '/');
  if (!rel.startsWith('.')) rel = `./${rel}`;
  return rel;
};

const resolveSpecifier = (specifier: string, fromFile: string, types: boolean): string => {
  if (FRAMEWORK.has(specifier)) return specifier;
  const name = names.find((candidate) =>
    specifier === candidate || specifier.startsWith(`${candidate}/`),
  );
  if (!name) throw new Error(`未登记的裸导入：${specifier}（位于 ${fromFile}）`);

  const target = packages.get(name)!;
  // primitive/is-development 的 exports 顶层是 development/production 条件分支，
  // 静态改写会丢掉打包器的环境替换。改写成同样语义的本地常量模块，保留 DEV 提示。
  if (specifier === '@radix-ui/primitive/is-development') {
    return relativeImport(
      fromFile,
      join(target.dest, types ? 'is-development.d.mts' : 'is-development.mjs'),
    );
  }

  const subpath = specifier.slice(name.length);
  const key = subpath ? `.${subpath}` : '.';
  const raw = target.json.exports;
  let sourceFile: string | undefined;

  if (raw) {
    const map = typeof raw === 'string' ? undefined : raw;
    let entry: unknown;
    let star: string | undefined;
    if (typeof raw === 'string') entry = raw;
    else if (map && Object.hasOwn(map, key)) entry = map[key];
    else if (map) {
      for (const [pattern, value] of Object.entries(map)) {
        if (!pattern.includes('*')) continue;
        const [prefix, suffix] = pattern.split('*');
        if (key.startsWith(prefix) && key.endsWith(suffix)) {
          star = key.slice(prefix.length, key.length - suffix.length);
          entry = value;
          break;
        }
      }
    }
    if (!entry && key === '.') entry = raw;
    if (!entry) throw new Error(`包 ${name} 没有子路径 ${key} 的 exports`);
    const exported = pickExport(entry, types);
    if (!exported) throw new Error(`包 ${name} 子路径 ${key} 没有${types ? '类型' : ' ESM '}入口`);
    sourceFile = star ? exported.replaceAll('*', star) : exported;
  } else if (key === '.') {
    sourceFile = types
      ? target.json.types ?? target.json.typings ?? target.json.module ?? target.json.main
      : target.json.module ?? target.json.main;
  } else {
    const base = join(target.src, subpath);
    const candidates = types ? [`${base}.d.ts`, `${base}.d.mts`, base] : [`${base}.js`, `${base}.mjs`, base];
    const found = candidates.find((candidate) => existsSync(candidate));
    sourceFile = found ? relative(target.src, found) : undefined;
  }

  if (!sourceFile) throw new Error(`无法解析 ${specifier}（位于 ${fromFile}）`);
  const upstreamFile = join(target.src, sourceFile);
  if (!existsSync(upstreamFile)) throw new Error(`上游目标文件不存在：${target.name}/${sourceFile}`);
  return relativeImport(fromFile, join(target.dest, relative(target.src, upstreamFile)));
};

const rewrite = (source: string, file: string): string => {
  const scriptKind = /\.(?:mjs|js)$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, scriptKind);
  const edits: Array<{ start: number; end: number; text: string }> = [];

  const addEdit = (literal: ts.StringLiteral) => {
    const specifier = literal.text;
    if (specifier.startsWith('.')) return;
    const resolved = resolveSpecifier(specifier, file, /\.d\.(?:ts|mts)$/.test(file));
    edits.push({ start: literal.getStart(parsed) + 1, end: literal.getEnd() - 1, text: resolved });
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
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      addEdit(node.arguments[0]);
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

const manifest: Array<{ name: string; version: string; license: string; flat: string }> = [];
for (const target of [...packages.values()].sort((a, b) => a.name.localeCompare(b.name))) {
  mkdirSync(target.dest, { recursive: true });
  const candidates = [
    ...files(join(target.src, 'dist')),
    ...files(join(target.src, 'esm')),
    ...files(join(target.src, 'modules')),
    // 嵌套 package.json 是运行入口的一部分（如 react-remove-scroll-bar/constants），
    // 少了它，包内原有的 ../../../xxx/constants 相对导入就无法解析
    ...files(target.src).filter(
      (file) => file.endsWith('package.json') && dirname(file) !== target.src,
    ),
    ...files(target.src).filter((file) => dirname(file) === target.src),
  ];

  let copied = 0;
  for (const file of candidates) {
    if ((!file.endsWith('package.json') && !/\.(?:m?js|d\.(?:ts|mts)|ts)$/.test(file)) || file.endsWith('.map')) continue;
    const rel = relative(target.src, file);
    const dest = join(target.dest, rel);
    mkdirSync(dirname(dest), { recursive: true });
    const source = readFileSync(file, 'utf8');
    writeFileSync(dest, rewrite(source, dest));
    copied += 1;
  }
  if (copied === 0) throw new Error(`${target.name} 没有可复制的运行文件`);

  for (const license of readdirSync(target.src)) {
    if (/^LICEN[CS]E/i.test(license) && existsSync(join(target.src, license))) {
      writeFileSync(join(target.dest, license), readFileSync(join(target.src, license)));
    }
  }
  manifest.push({
    name: target.name,
    version: target.json.version,
    license: typeof target.json.license === 'string' ? target.json.license : 'SEE LICENSE',
    flat: target.flat,
  });
}

const primitive = packages.get('@radix-ui/primitive')!;
writeFileSync(
  join(primitive.dest, 'is-development.mjs'),
  'export const IS_DEVELOPMENT = process.env.NODE_ENV !== "production";\n',
);
writeFileSync(
  join(primitive.dest, 'is-development.d.mts'),
  'export declare const IS_DEVELOPMENT: boolean;\n',
);

// 五个直接入口各加一层薄壳，业务代码只写 @/vendor/radix/react-dialog，不碰 dist 布局
for (const root of ROOTS) {
  const target = packages.get(root)!;
  const raw = target.json.exports as Record<string, unknown> | undefined;
  const entry = raw?.['.'] ?? target.json.module ?? target.json.main;
  const esm = pickExport(entry, false);
  const types = pickExport(entry, true);
  if (!esm || !types) throw new Error(`${root} 缺少入口或类型`);
  const esmRel = relative(target.dest, join(target.dest, esm)).replace(/\\/g, '/');
  const typesRel = relative(target.dest, join(target.dest, types)).replace(/\\/g, '/');
  writeFileSync(
    join(target.dest, 'index.mjs'),
    `export * from '${esmRel.startsWith('.') ? esmRel : `./${esmRel}`}';\n`,
  );
  writeFileSync(
    join(target.dest, 'index.d.mts'),
    `export * from '${typesRel.startsWith('.') ? typesRel : `./${typesRel}`}';\n`,
  );
  // TypeScript 的 bundler 解析对显式 index.mjs 会先找同名 index.d.ts，
  // 不会自动配到 index.d.mts；补这一层让 @/vendor/radix/xxx/index.mjs 的类型查找稳定
  writeFileSync(
    join(target.dest, 'index.d.ts'),
    `export * from '${typesRel.startsWith('.') ? typesRel : `./${typesRel}`}';\n`,
  );
}

writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`已内置 ${manifest.length} 个包到 ${OUT}/`);
console.log(manifest.map((p) => `${p.name}@${p.version}`).join('\n'));
