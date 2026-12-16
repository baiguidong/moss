"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export type SlashCommand = { name: string; description: string };

export const unavailableComposerCommands = new Set([
  "/clear", "/reset", "/new", "/model", "/help", "/cost", "/memory",
  "/status", "/skills", "/tasks", "/bashes", "/btw",
]);

export function filterSlashCommands(commands: SlashCommand[], filter: string) {
  const query = filter.toLowerCase().slice(1);
  return commands.filter(command =>
    command.name.toLowerCase().startsWith("/" + query) ||
    command.description.toLowerCase().includes(query)
  );
}

export function SlashCommandMenu({
  commands,
  onSelect,
  selectedIndex,
}: {
  commands: SlashCommand[];
  onSelect: (command: string) => void;
  selectedIndex: number;
}) {
  const selectedRef = React.useRef<HTMLButtonElement | null>(null);
  React.useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  return (
    <div className="absolute bottom-full left-0 right-0 mb-1 overflow-hidden rounded-xl border border-border/70 bg-card/95 shadow-[0_8px_30px_-8px_rgba(0,0,0,0.5)] backdrop-blur">
      <div className="max-h-60 overflow-y-auto py-1">
        {commands.map((cmd, i) => (
          <button
            key={cmd.name}
            ref={i === selectedIndex ? selectedRef : null}
            type="button"
            className={cn(
              "flex w-full items-center gap-3 px-3 py-2 text-left transition-colors",
              i === selectedIndex
                ? "bg-primary/10 text-foreground"
                : "text-muted-foreground hover:bg-muted/40 hover:text-foreground"
            )}
            onClick={() => onSelect(cmd.name)}
          >
            <span className="min-w-[80px] font-mono text-xs text-primary">{cmd.name}</span>
            <span className="text-xs">{cmd.description}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function getSlashCommandFilter(text: string, cursorPos: number): string | null {
  return /^\/\S*$/.test(text) && cursorPos === text.length ? text : null;
}
