export type MarkdownHighlightPlugin = () => (tree: unknown) => void;

let highlightPlugin: MarkdownHighlightPlugin | null = null;

export function setMarkdownHighlightPlugin(plugin: MarkdownHighlightPlugin): void {
  highlightPlugin = plugin;
}

export function getMarkdownHighlightPlugin(): MarkdownHighlightPlugin | null {
  return highlightPlugin;
}
