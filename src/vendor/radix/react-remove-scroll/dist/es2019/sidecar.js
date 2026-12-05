import { exportSidecar } from '../../../use-sidecar/dist/es2015/index.js';
import { RemoveScrollSideCar } from './SideEffect';
import { effectCar } from './medium';
export default exportSidecar(effectCar, RemoveScrollSideCar);
