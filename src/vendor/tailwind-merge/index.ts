/**
 * 内置 tailwind-merge 的导出面。
 *
 * lib/ 目录与上游 tailwind-merge 3.7.1 的 src/ 逐字节一致（见 ../PROVENANCE.md），只有这个入口是
 * 本项目改写的：原 index.ts 把 createTailwindMerge / extendTailwindMerge / validators
 * 等全部再导出一次，而 package.json 的 sideEffects 标记在内置后不再随包存在，
 * 打包器就无法安全 tree-shaking。这里只暴露全站真正用到的 twMerge，
 * 将来要定制主题类组时再按需从 lib/ 里补导出。
 */
export { twMerge } from './lib/tw-merge';
