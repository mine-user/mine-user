import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';

const ROOT = resolve('src/vendor/parallax');
const wrapper = resolve(ROOT, 'index.mjs');
const runtime = resolve(ROOT, 'dist/parallax.js');
const errors: string[] = [];
if (!existsSync(runtime) || !statSync(runtime).isFile()) errors.push('Parallax bundle 不存在');
const source = readFileSync(wrapper, 'utf8');
const parsed = ts.createSourceFile(wrapper, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const visit = (node: ts.Node) => {
  if (ts.isImportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
    const specifier = node.moduleSpecifier.text;
    if (!specifier.startsWith('.') || !existsSync(resolve(dirname(wrapper), specifier))) errors.push(`Parallax 入口无法解析 ${specifier}`);
  }
  ts.forEachChild(node, visit);
};
visit(parsed);
if (errors.length) {
  console.log(errors.join('\n'));
  process.exit(1);
}
console.log('PARALLAX IMPORT GRAPH ALL PASS');
