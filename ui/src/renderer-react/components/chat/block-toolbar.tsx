import * as React from "react";
import { Maximize2, MoreHorizontal } from "lucide-react";
import { CopyButton } from "@/components/shared/copy-button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type Action = { label: string; run: () => void };

export function BlockToolbar({ label, detail, code, toggle, expand, actions }: {
  label: string;
  detail?: string;
  code: string;
  toggle?: Action;
  expand: () => void;
  actions: Action[];
}) {
  const more = label === "Mermaid" ? "图表操作" : label + " 操作";
  const tool = "inline-flex size-7 shrink-0 items-center justify-center rounded border-0 bg-transparent p-0 hover:bg-muted hover:text-foreground";
  return (
    <div data-block-toolbar={label} className="flex h-8 items-center gap-0.5 whitespace-nowrap border-b border-border/60 bg-background pl-2.5 pr-1 text-xs text-muted-foreground">
      <span className="mr-auto truncate">{label}{detail && <span className="ml-2">{detail}</span>}</span>
      {toggle && <button type="button" onClick={toggle.run} className="h-7 shrink-0 rounded px-1.5 hover:bg-muted hover:text-foreground">{toggle.label}</button>}
      <button type="button" aria-label="放大" title="放大" onClick={expand} className={tool}><Maximize2 size={14} /></button>
      <CopyButton text={code} showLabel={false} className={tool} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className={tool} aria-label={more} title={more}><MoreHorizontal size={15} /></button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {actions.map(action => <DropdownMenuItem key={action.label} onSelect={action.run}>{action.label}</DropdownMenuItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
