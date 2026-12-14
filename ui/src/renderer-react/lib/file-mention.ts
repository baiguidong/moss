export function pendingFileMention(text: string, caret: number) {
  const match = /(?:^|[\s。、？！])(@(?:"([^"\r\n]*)|([^\s@"]*)))$/.exec(text.slice(0, caret));
  return match ? { start: caret - match[1].length, query: match[2] ?? match[3] } : null;
}

export function encodeFileMention(path: string, lines = ""): string | null {
  if (!path || /["#\r\n]|[\s。、？！]@|@terminal:|@browser(?=[:\s]|$)/.test(path)
    || /^\s|\s$/.test(path) || path === "~" || path.startsWith("~/") || path.endsWith(" (agent)")) return null;
  const name = path + (lines ? "#L" + lines : "");
  const bare = !/[\s:]/.test(path) && !path.startsWith("agent-") && path !== "browser"
    && /[A-Za-z0-9_]$/.test(name.replace(/\/+$/, ""));
  return bare ? "@" + name : '@"' + name + '"';
}
