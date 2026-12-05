import { clsx, type ClassValue } from './clsx';
import { twMerge } from '@/vendor/tailwind-merge';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
