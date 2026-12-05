import { memo } from '../../../../../motion-utils/dist/es/index.mjs';
import { supportsFlags } from './flags.mjs';

function memoSupports(callback, supportsFlag) {
    const memoized = memo(callback);
    return () => supportsFlags[supportsFlag] ?? memoized();
}

export { memoSupports };
//# sourceMappingURL=memo.mjs.map
