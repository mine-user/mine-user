/**
 * 校验内置 Pixi 依赖树：ESM、CJS require、类型导入与三斜线引用都必须解析到真实文件。
 * 运行：bun run tooling/vendor/check-pixi.ts
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';

const ROOT = resolve('src/vendor/pixi');
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });

const files = walk(ROOT).filter((file) => /\.(?:m?js|d\.(?:ts|mts))$/.test(file));
let relativeImports = 0;
const errors: string[] = [];

for (const file of files) {
  const source = readFileSync(file, 'utf8');
  const kind = /\.(?:mjs|js)$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind);

  const check = (specifier: string) => {
    relativeImports += 1;
    try {
      const resolved = createRequire(file).resolve(specifier);
      if (!existsSync(resolved)) errors.push(`${file}: 相对导入不存在 ${specifier}`);
    } catch {
      errors.push(`${file}: 相对导入无法解析 ${specifier}`);
    }
  };

  const visit = (node: ts.Node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      if (!node.moduleSpecifier.text.startsWith('.')) {
        errors.push(`${file}: 残留裸导入 ${node.moduleSpecifier.text}`);
      } else {
        check(node.moduleSpecifier.text);
      }
    }
    if (
      ts.isCallExpression(node) &&
      ((node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments[0] &&
        ts.isStringLiteral(node.arguments[0])) ||
        (ts.isIdentifier(node.expression) &&
          node.expression.text === 'require' &&
          node.arguments[0] &&
          ts.isStringLiteral(node.arguments[0])))
    ) {
      const specifier = (node.arguments[0] as ts.StringLiteral).text;
      if (!specifier.startsWith('.')) errors.push(`${file}: 残留裸导入 ${specifier}`);
      else check(specifier);
    }
    if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    ) {
      const specifier = node.argument.literal.text;
      if (!specifier.startsWith('.')) errors.push(`${file}: 残留裸类型导入 ${specifier}`);
      else check(specifier);
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);

  for (const match of source.matchAll(/\/\/\/\s*<reference\s+path=["']([^"']+)["']\s*\/>/g)) {
    const target = resolve(dirname(file), match[1]);
    relativeImports += 1;
    if (!existsSync(target)) errors.push(`${file}: 类型引用不存在 ${match[1]}`);
  }
}

console.log(`检查 ${files.length} 个文件：${relativeImports} 个相对导入与类型引用`);
if (errors.length) {
  console.log(errors.join('\n'));
  process.exit(1);
}
console.log('PIXI IMPORT GRAPH ALL PASS');
