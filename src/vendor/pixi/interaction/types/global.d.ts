declare namespace GlobalMixins
{
    type InteractiveTarget = import('../index.d.ts').InteractiveTarget;
    // eslint-disable-next-line @typescript-eslint/no-empty-interface
    interface DisplayObject extends InteractiveTarget
    {

    }
}
