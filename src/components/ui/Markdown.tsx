import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import { createLowlight } from "lowlight";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";
import jsx from "highlight.js/lib/languages/xml";
import tsx from "highlight.js/lib/languages/typescript";
import json from "highlight.js/lib/languages/json";
import bash from "highlight.js/lib/languages/bash";
import css from "highlight.js/lib/languages/css";
import xml from "highlight.js/lib/languages/xml";
import python from "highlight.js/lib/languages/python";
import sql from "highlight.js/lib/languages/sql";
import yaml from "highlight.js/lib/languages/yaml";
import markdown from "highlight.js/lib/languages/markdown";
import diff from "highlight.js/lib/languages/diff";
import type { ComponentPropsWithoutRef } from "react";
import { MencaImage } from "./MencaImage";

const lowlight = createLowlight({
  javascript,
  typescript,
  jsx,
  tsx,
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
function rehypeSelectiveHighlight() {
  return (tree: HighlightNode) => {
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

    visit(tree);
  };
}

function normalizeImgSrc(src: unknown): string {
  const value = String(src ?? "");
  if (/^(https?:|data:|\/)/i.test(value)) return value;
  const cleaned = value.replace(/^\.?\//, "").replace(/^images\//, "");
  return `/images/${cleaned}`;
}

export function Markdown({
  children,
  className = "post__content",
}: {
  children: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, rehypeSelectiveHighlight]}
        components={{
          img: ({ src, alt, ...props }: ComponentPropsWithoutRef<"img">) => (
            <MencaImage src={normalizeImgSrc(src)} alt={alt ?? ""} {...props} />
          ),
          a: ({ href, children, ...props }: ComponentPropsWithoutRef<"a">) => {
            const external = /^https?:\/\//i.test(String(href ?? ""));
            return (
              <a
                href={href}
                {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                {...props}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
