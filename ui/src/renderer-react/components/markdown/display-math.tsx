import * as React from "react";

const Formula = React.lazy(async () => {
  const { default: katex } = await import("katex");
  return { default: ({ raw, inline }: { raw: string; inline: boolean }) => {
    try {
      const markup = katex.renderToString((inline ? raw.slice(1, -1) : raw.slice(2, -2)).trim(), {
        displayMode: !inline, throwOnError: true, trust: false, maxExpand: 500, maxSize: 20,
      });
      if (inline) return <span dangerouslySetInnerHTML={{ __html: markup }} />;
      return <div className="overflow-x-auto" dangerouslySetInnerHTML={{ __html: markup }} />;
    } catch {
      return <>{raw}</>;
    }
  } };
});

export function DisplayMath({ raw, inline = false }: { raw: string; inline?: boolean }) {
  return <React.Suspense fallback={raw}><Formula raw={raw} inline={inline} /></React.Suspense>;
}

export function inlineMathText(text: string) {
  if (!text.includes("$")) return text;
  const parts = text.split(/((?<![\\$])\$(?![\s$])[^$\n]*?[^\s$\n\\]\$(?![$\d]))/g);
  return parts.map((value, index) => index % 2 && /[a-zA-Z\\=^_+]/.test(value)
    ? <DisplayMath key={index} raw={value} inline /> : value);
}
