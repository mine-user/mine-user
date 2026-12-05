import * as React from 'react';
import { Primitive } from '../../react-primitive/dist/index.d.mts';

type PrimitiveLabelProps = React.ComponentPropsWithoutRef<typeof Primitive.label>;
interface LabelProps extends PrimitiveLabelProps {
}
declare const Label: React.ForwardRefExoticComponent<LabelProps & React.RefAttributes<HTMLLabelElement>>;

export { Label, type LabelProps, Label as Root };
