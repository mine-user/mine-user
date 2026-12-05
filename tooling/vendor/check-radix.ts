/**
 * 校验内置 Radix 依赖树：相对导入必须落到真实文件，裸导入只允许 React 框架。
 * 运行：bun run tooling/vendor/check-radix.ts
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';

const ROOT = resolve('src/vendor/radix');
const FRAMEWORK = new Set(['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime']);

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });

const files = walk(ROOT).filter((file) => /\.(?:m?js|d\.(?:ts|mts))$/.test(file));
let relativeImports = 0;
let bareImports = 0;
const errors: string[] = [];

for (const file of files) {
  const source = readFileSync(file, 'utf8');
  const kind = /\.(?:mjs|js)$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind);

  const check = (literal: ts.StringLiteral) => {
    const specifier = literal.text;
    if (specifier.startsWith('.')) {
      relativeImports += 1;
      try {
        const resolved = createRequire(file).resolve(specifier);
        if (!existsSync(resolved)) errors.push(`${file}: 相对导入不存在 ${specifier}`);
      } catch {
        errors.push(`${file}: 相对导入无法解析 ${specifier}`);
      }
    } else {
      bareImports += 1;
      if (!FRAMEWORK.has(specifier)) errors.push(`${file}: 残留裸导入 ${specifier}`);
    }
  };

  const visit = (node: ts.Node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) check(node.moduleSpecifier);
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) check(node.arguments[0]);
    ts.forEachChild(node, visit);
  };
  visit(parsed);
}

console.log(`检查 ${files.length} 个文件：${relativeImports} 个相对导入，${bareImports} 个框架裸导入`);
if (errors.length) {
  console.log(errors.join('\n'));
  process.exit(1);
}
console.log('RADIX IMPORT GRAPH ALL PASS');
