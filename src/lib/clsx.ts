/**
 * 类名拼接器（本项目自研，行为对齐 clsx 2.x）。
 *
 * 语义约定：假值整体跳过，数组递归展平，对象按「值为真则保留键名」处理。
 * 与上游一致的两个反直觉点，改动前请先看 tooling/checks/vendor-parity.ts：
 *  - `0` 与 `false` / `true` 不会出现在结果里（先被假值判断过滤）；
 *  - `bigint` 因 `typeof` 判断落在 string/number 之外，同样被丢弃。
 */

export type ClassDictionary = Record<string, unknown>;
export type ClassArray = ClassValue[];
export type ClassValue =
  | ClassArray
  | ClassDictionary
  | string
  | number
  | bigint
  | null
  | boolean
  | undefined;

/** 用空格连接两段非空类名 */
const join = (acc: string, next: string) => (acc ? `${acc} ${next}` : next);

/** 把单个 ClassValue 归一成一段类名，无法表达时返回空串 */
const stringify = (value: ClassValue): string => {
  if (typeof value === 'string' || typeof value === 'number') return `${value}`;
  if (typeof value !== 'object' || value === null) return '';

  if (Array.isArray(value)) {
    let acc = '';
    for (const item of value) {
      if (!item) continue;
      const nested = stringify(item);
      if (!nested) continue;
      acc = join(acc, nested);
    }
    return acc;
  }

  let acc = '';
  for (const key in value) {
    if (!value[key]) continue;
    acc = join(acc, key);
  }
  return acc;
};

export function clsx(...inputs: ClassValue[]): string {
  let acc = '';
  for (const input of inputs) {
    if (!input) continue;
    const next = stringify(input);
    if (!next) continue;
    acc = join(acc, next);
  }
  return acc;
}

export default clsx;
