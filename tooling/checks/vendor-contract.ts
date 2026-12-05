/**
 * 内置工具函数的契约测试。
 *
 * 期望值是从 npm 上游实现里现场采集后冻结进本文件的，运行不依赖任何第三方包，
 * 所以删掉依赖之后仍然可以复跑；任何一条不一致都说明我们把行为改坏了。
 * 采集时的上游版本：clsx 2.1.1 /
 * class-variance-authority 0.7.1 /
 * tailwind-merge 3.7.1。
 *
 * 运行：bun run tooling/checks/vendor-contract.ts
 */
import { clsx } from '../../src/lib/clsx';
import { cva } from '../../src/lib/cva';
import { twMerge } from '../../src/vendor/tailwind-merge';

/* 用例数据：与上游采集期望值时使用的完全同一份，改动这里等于改动契约。 */
const clsxCases: unknown[][] = [
  [],
  ['a', 'b'],
  ['a', false, 'b', null, undefined, 0, '', 'x'],
  [1, 2, 3],
  [0],
  [false, true],
  [10n],
  [' ', 'a'],
  [{ a: 1, b: 0, c: 'x', d: '' }],
  [{}, []],
  [['a', ['b', { c: true }], 'd']],
  [['x', ['y', ['z']]]],
  [{ 'p-4': true, 'p-2': false }, 'text-sm'],
  [null, undefined, false, 0, ''],
  [{ a: 'ignored — value type does not matter' }, { b: 2 }],
];

const variantConfig = {
  variants: {
    variant: {
      default: 'bg-primary text-primary-foreground',
      destructive: 'bg-destructive text-white',
      outline: 'border bg-background',
      ghost: 'hover:bg-accent',
      link: 'text-primary underline-offset-4',
    },
    size: {
      default: 'h-9 px-4 py-2',
      sm: 'h-8 px-3',
      lg: 'h-10 px-6',
      icon: 'size-9',
    },
    flag: { true: 'is-on', false: 'is-off' },
    num: { 0: 'zero', 1: 'one' },
  },
  defaultVariants: { variant: 'default', size: 'default', flag: false, num: 0 },
} as const;

const compoundConfig = {
  variants: {
    variant: { default: 'a', ghost: 'b' },
    size: { default: 'c', sm: 'd' },
  },
  defaultVariants: { variant: 'default', size: 'default' },
  compoundVariants: [
    { variant: 'ghost', size: 'sm', class: 'compound-class' },
    { variant: ['default', 'ghost'], className: 'compound-array' },
    { variant: 'ghost', class: 'ghost-only' },
    { variant: 'default', size: 'lg', class: 'never-matches' },
  ],
} as const;

const cvaCases: Array<{ base?: unknown; config?: unknown; props: unknown }> = [
  { props: undefined },
  { base: 'base', props: undefined },
  { base: 'base', config: {}, props: { className: 'x' } },
  { base: 'base', config: variantConfig, props: undefined },
  { base: 'base', config: variantConfig, props: {} },
  { base: 'base', config: variantConfig, props: { variant: 'outline', size: 'lg' } },
  { base: 'base', config: variantConfig, props: { variant: null } },
  { base: 'base', config: variantConfig, props: { variant: undefined, size: null } },
  { base: 'base', config: variantConfig, props: { flag: true } },
  { base: 'base', config: variantConfig, props: { flag: false } },
  { base: 'base', config: variantConfig, props: { num: 1 } },
  { base: 'base', config: variantConfig, props: { num: 0 } },
  { base: 'base', config: variantConfig, props: { variant: 'nope' } },
  { base: 'base', config: variantConfig, props: { size: ['sm', 'lg'] } },
  { base: 'base', config: variantConfig, props: { className: 'extra', variant: 'ghost' } },
  { base: 'base', config: variantConfig, props: { class: 'legacy-class', variant: 'link' } },
  { base: 'base', config: variantConfig, props: { class: 'one', className: 'two' } },
  { base: ['b1', 'b2'], config: variantConfig, props: { variant: 'ghost' } },
  { config: compoundConfig, props: { variant: 'ghost', size: 'sm' } },
  { config: compoundConfig, props: { variant: 'ghost' } },
  { config: compoundConfig, props: { size: 'sm' } },
  { config: compoundConfig, props: {} },
  { base: 'base', config: compoundConfig, props: { variant: undefined, size: undefined } },
];

const twMergeCases: unknown[][] = [
  ['p-2 p-4'],
  ['text-red-500 text-blue-500 text-sm'],
  ['px-4 py-2', 'p-6'],
  ['bg-red-500 hover:bg-blue-500 hover:bg-green-500'],
  ['absolute relative'],
  ['w-1/2 w-full'],
  ['grid grid-cols-3', 'block'],
  ['border-2 border-b-0'],
  ['inset-x-0 top-0'],
  ['[&_svg]:size-4', '[&_svg]:pointer-events-none'],
  ['h-9 px-4 py-2', 'size-9'],
  ['not-a-real-class foo-bar', 'p-4'],
  [[['a'], 'p-2 p-3']],
];

const EXPECTED = {
  "clsx": [
    "",
    "a b",
    "a b x",
    "1 2 3",
    "",
    "",
    "",
    "  a",
    "a c",
    "",
    "a b c d",
    "x y z",
    "p-4 text-sm",
    "",
    "a b"
  ],
  "cva": [
    "",
    "base",
    "base x",
    "base bg-primary text-primary-foreground h-9 px-4 py-2 is-off zero",
    "base bg-primary text-primary-foreground h-9 px-4 py-2 is-off zero",
    "base border bg-background h-10 px-6 is-off zero",
    "base h-9 px-4 py-2 is-off zero",
    "base bg-primary text-primary-foreground is-off zero",
    "base bg-primary text-primary-foreground h-9 px-4 py-2 is-on zero",
    "base bg-primary text-primary-foreground h-9 px-4 py-2 is-off zero",
    "base bg-primary text-primary-foreground h-9 px-4 py-2 is-off one",
    "base bg-primary text-primary-foreground h-9 px-4 py-2 is-off zero",
    "base h-9 px-4 py-2 is-off zero",
    "base bg-primary text-primary-foreground is-off zero",
    "base hover:bg-accent h-9 px-4 py-2 is-off zero extra",
    "base text-primary underline-offset-4 h-9 px-4 py-2 is-off zero legacy-class",
    "base bg-primary text-primary-foreground h-9 px-4 py-2 is-off zero one two",
    "b1 b2 hover:bg-accent h-9 px-4 py-2 is-off zero",
    "b d compound-class compound-array ghost-only",
    "b c compound-array ghost-only",
    "a d compound-array",
    "a c compound-array",
    "base a c compound-array"
  ],
  "twMerge": [
    "p-4",
    "text-blue-500 text-sm",
    "p-6",
    "bg-red-500 hover:bg-green-500",
    "relative",
    "w-full",
    "grid-cols-3 block",
    "border-2 border-b-0",
    "inset-x-0 top-0",
    "[&_svg]:size-4 [&_svg]:pointer-events-none",
    "px-4 py-2 size-9",
    "not-a-real-class foo-bar p-4",
    "a p-3"
  ]
};

const localCva = cva as unknown as (base?: unknown, config?: unknown) => (props?: unknown) => string;

const actual = {
  clsx: clsxCases.map((args) => clsx(...(args as never[]))),
  cva: cvaCases.map(({ base, config, props }) => localCva(base, config)(props)),
  twMerge: twMergeCases.map((args) => twMerge(...(args as never[]))),
};

let failed = 0;
for (const group of Object.keys(EXPECTED) as Array<keyof typeof EXPECTED>) {
  EXPECTED[group].forEach((value, index) => {
    if (actual[group][index] !== value) {
      failed += 1;
      console.log(
        `FAIL ${group}[${index}] got=${JSON.stringify(actual[group][index])} want=${JSON.stringify(value)}`,
      );
    }
  });
}

const total = EXPECTED.clsx.length + EXPECTED.cva.length + EXPECTED.twMerge.length;
console.log(
  failed === 0
    ? `ALL PASS: ${total}/${total} 条内置实现行为符合冻结契约`
    : `FAILED: ${failed}/${total} 条不一致`,
);
process.exit(failed === 0 ? 0 : 1);
