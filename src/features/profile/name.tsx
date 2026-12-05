import React from 'react';

import type { MotionProps } from '@/vendor/motion/react/index.mjs';
import * as m from '@/vendor/motion/react-m/index.mjs';

import { Separator } from '@/components/ui/separator';

import { BasicsProps } from '@/components/ui/types';

import { SITE_AUTHOR_NAME } from '@/config/site';
import { cn } from '@/lib/utils';

type INameProps = BasicsProps & MotionProps;

export const Name: React.FC<INameProps> = ({ className, style, ...rest }) => (
  <m.div className={cn('flex h-[clamp(2.75rem,calc(var(--viewport-height)*0.07),3rem)] flex-col justify-center gap-2', className)} style={style} {...rest}>
    <h1 className="profile-title font-playful !m-0 my-0 px-4 font-light text-white/90">
      <span className="inline-block -mr-[0.3em] tracking-[0.3em]">{SITE_AUTHOR_NAME}</span>
    </h1>
    <Separator className="profile-line !h-[3px] w-full rounded shadow" />
  </m.div>
);
