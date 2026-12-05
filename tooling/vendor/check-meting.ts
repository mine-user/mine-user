import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';

const ROOT = resolve('src/vendor/meting');
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const file = join(dir, entry.name);
  return entry.isDirectory() ? walk(file) : [file];
});
const isFile = (file: string) => existsSync(file) && statSync(file).isFile();
const errors: string[] = [];
for (const file of walk(ROOT).filter((file) => /\.(?:m?js|d\.ts)$/.test(file))) {
  const source = readFileSync(file, 'utf8');
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('.d.ts') ? ts.ScriptKind.TS : ts.ScriptKind.JS);
  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const specifier = node.moduleSpecifier.text;
      if (specifier.startsWith('.')) {
        if (!isFile(resolve(dirname(file), specifier))) errors.push(`${file}: 相对导入不存在 ${specifier}`);
      } else if (!isBuiltin(specifier)) errors.push(`${file}: 残留裸导入 ${specifier}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
}
if (errors.length) {
  console.log(errors.join('\n'));
  process.exit(1);
}
console.log('METING IMPORT GRAPH ALL PASS');
