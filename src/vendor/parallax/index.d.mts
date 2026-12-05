interface ParallaxInstance {
  destroy(): void;
  enable(): void;
  disable(): void;
}

interface ParallaxConstructor {
  new (element: HTMLElement, options?: Record<string, unknown>): ParallaxInstance;
}

declare const Parallax: ParallaxConstructor;
export default Parallax;
