import * as React from "react";

const Formula = React.lazy(async () => {
  const { default: katex } = await import("katex");
  return { default: ({ raw }: { raw: string }) => {
    try {
      const markup = katex.renderToString(raw.slice(2, -2).trim(), {
        displayMode: true, throwOnError: true, trust: false, maxExpand: 500, maxSize: 20,
      });
      return <div className="overflow-x-auto" dangerouslySetInnerHTML={{ __html: markup }} />;
    } catch {
      return <code>{raw}</code>;
    }
  } };
});

export function DisplayMath({ raw }: { raw: string }) {
  return <React.Suspense fallback={<code>{raw}</code>}><Formula raw={raw} /></React.Suspense>;
}
