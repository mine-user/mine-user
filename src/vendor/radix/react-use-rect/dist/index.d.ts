import { Measurable } from '../../rect/dist/index.d.mts';

/**
 * Use this custom hook to get access to an element's rect (getBoundingClientRect)
 * and observe it along time.
 */
declare function useRect(measurable: Measurable | null): DOMRect | undefined;

export { useRect };
