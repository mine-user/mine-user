/**
 * 变体样式构造函数（本项目自研，行为对齐 class-variance-authority 0.7）。
 *
 * 类型契约沿用上游公开声明（Apache-2.0），这样 `VariantProps<typeof xxxVariants>`
 * 在 shadcn 风格组件里的推导结果与换包前完全一致；运行时按可读写法重写。
 * 布尔值与 0 的键名转换、compoundVariants 只认「显式传入 + 默认值」这两条
 * 边界由 tooling/checks/vendor-parity.ts 与上游逐用例比对锁定。
 */
import { clsx, type ClassValue } from './clsx';

export type { ClassValue } from './clsx';

export type OmitUndefined<T> = T extends undefined ? never : T;
export type StringToBoolean<T> = T extends 'true' | 'false' ? boolean : T;

type ClassProp =
  | { class: ClassValue; className?: never }
  | { class?: never; className: ClassValue }
  | { class?: never; className?: never };

type VariantPropsInput = Record<string, string | number | bigint | boolean | null | undefined>;
type ConfigSchema = Record<string, Record<string, ClassValue>>;

type ConfigVariants<T extends ConfigSchema> = {
  [Variant in keyof T]?: StringToBoolean<keyof T[Variant]> | null | undefined;
};

type ConfigVariantsMulti<T extends ConfigSchema> = {
  [Variant in keyof T]?:
    | StringToBoolean<keyof T[Variant]>
    | StringToBoolean<keyof T[Variant]>[]
    | undefined;
};

type Config<T> = T extends ConfigSchema
  ? {
      variants?: T;
      defaultVariants?: ConfigVariants<T>;
      compoundVariants?: (T extends ConfigSchema
        ? (ConfigVariants<T> | ConfigVariantsMulti<T>) & ClassProp
        : ClassProp)[];
    }
  : never;

type Props<T> = T extends ConfigSchema ? ConfigVariants<T> & ClassProp : ClassProp;

export type VariantProps<Component extends (...args: never[]) => unknown> = Omit<
  OmitUndefined<Parameters<Component>[0]>,
  'class' | 'className'
>;

export const cx = clsx;

/**
 * 变体值转成配置里的键名。`true` / `false` → `"true"` / `"false"`、`0` → `"0"`，
 * 否则会被后面的 `||` 当成假值而错误回落到 defaultVariants。
 */
const toVariantKey = (value: string | number | bigint | boolean | null | undefined) =>
  typeof value === 'boolean' ? `${value}` : value === 0 ? '0' : value;

export const cva = <T>(base?: ClassValue, config?: Config<T>) => {
  return (props?: Props<T>) => {
    const input = props as VariantPropsInput & ClassProp | undefined;

    if (config?.variants == null) {
      return clsx(base, input?.class, input?.className);
    }

    const { variants, defaultVariants } = config as unknown as {
      variants: ConfigSchema;
      defaultVariants?: VariantPropsInput;
    };

    const variantClassNames = Object.keys(variants).map((variant) => {
      const selected = input?.[variant];
      // null 表示「这一组变体彻底不输出」，与 undefined 的「回落到默认值」不同
      if (selected === null) return null;
      const key = toVariantKey(selected) || toVariantKey(defaultVariants?.[variant]);
      return variants[variant][`${key}`];
    });

    // class / className 也在 props 上，值域比变体键宽，所以这里用 unknown 收住
    const overrides = input
      ? Object.entries(input).reduce<Record<string, unknown>>((acc, [key, value]) => {
          if (value !== undefined) acc[key] = value;
          return acc;
        }, {})
      : {};

    const resolved: Record<string, unknown> = { ...defaultVariants, ...overrides };

    const compoundClassNames = (config as unknown as { compoundVariants?: (ClassProp & VariantPropsInput)[] })
      .compoundVariants
      ?.reduce<ClassValue[]>((acc, { class: cvClass, className: cvClassName, ...options }) => {
        const matched = Object.entries(options).every(([key, value]) =>
          Array.isArray(value) ? value.includes(resolved[key]) : resolved[key] === value,
        );
        return matched ? [...acc, cvClass, cvClassName] : acc;
      }, []);

    return clsx(base, variantClassNames, compoundClassNames, input?.class, input?.className);
  };
};
