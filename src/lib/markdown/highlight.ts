import { createLowlight } from "lowlight";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";
import json from "highlight.js/lib/languages/json";
import bash from "highlight.js/lib/languages/bash";
import css from "highlight.js/lib/languages/css";
import xml from "highlight.js/lib/languages/xml";
import python from "highlight.js/lib/languages/python";
import sql from "highlight.js/lib/languages/sql";
import yaml from "highlight.js/lib/languages/yaml";
import markdown from "highlight.js/lib/languages/markdown";
import diff from "highlight.js/lib/languages/diff";

const lowlight = createLowlight({
  javascript,
  typescript,
  json,
  bash,
  css,
  xml,
  python,
  sql,
  yaml,
  markdown,
  diff,
});

type HighlightNode = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HighlightNode[];
};

function nodeText(node: HighlightNode): string {
  if (node.type === "text") return node.value ?? "";
  return (node.children ?? []).map(nodeText).join("");
}

/** Register only common web and documentation languages instead of the full default set. */
export function rehypeSelectiveHighlight() {
  return (tree: unknown) => {
    const visit = (node: HighlightNode, parent?: HighlightNode) => {
      if (node.type === "element" && node.tagName === "code" && parent?.tagName === "pre") {
        const rawClassName = node.properties?.className;
        const classNames = Array.isArray(rawClassName)
          ? rawClassName.filter((value): value is string => typeof value === "string")
          : [];
        const languageClass = classNames.find(
          (value) => value.startsWith("language-") || value.startsWith("lang-")
        );
        const language = languageClass?.replace(/^(?:language|lang)-/, "");

        if (language && !classNames.includes("no-highlight") && lowlight.registered(language)) {
          const highlighted = lowlight.highlight(language, nodeText(node));
          node.children = highlighted.children as HighlightNode[];
          node.properties ??= {};
          node.properties.className = classNames.includes("hljs")
            ? classNames
            : [...classNames, "hljs"];
        }
      }

      for (const child of node.children ?? []) visit(child, node);
    };

    visit(tree as HighlightNode);
  };
}
