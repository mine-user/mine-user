declare namespace GlobalMixins
{
    interface Application
    {
        ticker: import('../index.d.ts').Ticker;
        stop(): void;
        start(): void;
    }

    interface IApplicationOptions
    {
        autoStart?: boolean;
        sharedTicker?: boolean;
    }
}
