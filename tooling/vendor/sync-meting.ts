import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const OUT = resolve('src/vendor/meting');
const SRC = resolve('node_modules/@meting/core');
const json = JSON.parse(readFileSync(join(SRC, 'package.json'), 'utf8')) as { name: string; version: string; license?: string };
const isFile = (file: string) => existsSync(file) && statSync(file).isFile();
const relativeImport = (from: string, to: string) => {
  const value = relative(dirname(from), to).replace(/\\/g, '/');
  return value.startsWith('.') ? value : `./${value}`;
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'package.json'), readFileSync(join(SRC, 'package.json')));
for (const file of readdirSync(SRC)) {
  if (/^LICEN[CS]E/i.test(file) && isFile(join(SRC, file))) writeFileSync(join(OUT, file), readFileSync(join(SRC, file)));
}
const runtime = join(OUT, 'lib/meting.esm.js');
mkdirSync(dirname(runtime), { recursive: true });
writeFileSync(runtime, readFileSync(join(SRC, 'lib/meting.esm.js')));
writeFileSync(join(OUT, 'index.mjs'), `export { default } from '${relativeImport(join(OUT, 'index.mjs'), runtime)}';\n`);
writeFileSync(join(OUT, 'index.d.ts'), `export interface MetingTrack {
  id?: string | number;
  name?: string;
  artist?: string | string[];
  album?: string;
  pic_id?: string | number;
  url_id?: string | number;
  lyric_id?: string | number;
  source?: string;
}

export interface MetingUrlInfo {
  url?: string;
  size?: number;
  br?: number;
}

export interface MetingPicInfo {
  url?: string;
}

export default class Meting {
  constructor(server?: string);
  site(server: string): this;
  cookie(cookie: string): this;
  format(enable?: boolean): this;
  search(keyword: string, options?: { type?: number; page?: number; limit?: number }): Promise<string>;
  song(id: string | number): Promise<string>;
  album(id: string | number): Promise<string>;
  artist(id: string | number, limit?: number): Promise<string>;
  playlist(id: string | number): Promise<string>;
  url(id: string | number, bitrate?: number): Promise<string>;
  lyric(id: string | number): Promise<string>;
  pic(id: string | number, size?: number): Promise<string>;
}
`);
writeFileSync(join(OUT, 'index.d.mts'), readFileSync(join(OUT, 'index.d.ts')));
writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify([{ name: json.name, version: json.version, license: json.license ?? 'SEE LICENSE', directory: '.' }], null, 2)}\n`);
console.log('已内置 Meting 服务端运行入口与类型');
