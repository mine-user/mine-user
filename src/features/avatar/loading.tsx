import React from 'react';

import type { DOMMotionComponents, MotionProps } from '@/vendor/motion/react/index.mjs';
import * as m from '@/vendor/motion/react-m/index.mjs';

import { AsComp, BasicsProps } from '@/components/ui/types';

import { cn } from '@/lib/utils';

type ILoadingProps = BasicsProps &
  MotionProps & {
    insideClassName?: string;
    as?: AsComp;
  };

export const Loading: React.FC<ILoadingProps> = ({ className, insideClassName, style, as: Element = m.div, ...rest }) => {
  Element = Element as DOMMotionComponents['div'];
  return (
    <Element className={cn('relative size-10 animate-spin rounded-full border-[3px] border-transparent border-t-[#0da7e9]', className)} style={style ?? {}} {...rest}>
      <div className={cn('absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-[#6e6e6e]/55 border-r-[#6e6e6e]/55', insideClassName)} />
    </Element>
  );
};
