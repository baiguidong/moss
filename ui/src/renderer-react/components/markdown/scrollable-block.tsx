import * as React from "react";
import { readingPositions } from "@/components/preview/viewers/reading-position";

const positions = readingPositions<{ top: number; left: number }>();

export function ScrollableBlock({ positionKey, ...props }: React.ComponentProps<"div"> & { positionKey?: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const node = ref.current!;
    const saved = positionKey && positions.get(positionKey);
    if (saved) node.scrollTo(saved.left, saved.top);
    const update = () => {
      const right = node.scrollWidth - node.clientWidth - node.scrollLeft;
      node.toggleAttribute("data-more-right", right > 1);
      node.toggleAttribute("data-more-left", node.scrollLeft > 1);
      node.tabIndex = node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1 ? 0 : -1;
    };
    const observer = new ResizeObserver(update);
    observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    node.addEventListener("scroll", update);
    update();
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", update);
      if (positionKey) positions.put(positionKey, { left: node.scrollLeft, top: node.scrollTop });
    };
  }, [positionKey]);
  return <div key={positionKey} ref={ref} data-scrollable-block {...props} />;
}
