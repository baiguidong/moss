import * as React from "react";
import { createPortal } from "react-dom";
import { Search } from "lucide-react";
import { TextViewer } from "./TextViewer";

export function logLines(content: string) {
  return content.split(/\r?\n/).flatMap((raw, index) => {
    if (!raw.trim()) return [];
    const line = index + 1;
    try {
      const value = JSON.parse(raw);
      const fields = value && typeof value === "object" ? value : {};
      const label = [fields.event_id ?? fields.id ?? fields.key ?? fields.pier, fields.level, fields.message ?? fields.status ?? fields.event, fields.timestamp]
        .filter(item => typeof item === "string" || typeof item === "number").join(" · ");
      return [{ line, raw, label: label || raw, invalid: false }];
    } catch {
      return [{ line, raw, label: "JSON 格式错误", invalid: true }];
    }
  });
}

function Log({ content }: { content: string }) {
  const [search, setSearch] = React.useState("");
  const [limit, setLimit] = React.useState(100);
  const entries = React.useMemo(() => logLines(content), [content]);
  const query = search.toLowerCase().trim();
  const matches = query ? entries.filter(item => item.raw.toLowerCase().includes(query)) : entries;
  return <div className="flex h-full flex-col text-sm">
    {entries.length > 10 && <label className="flex items-center gap-2 border-b px-3 py-1 text-muted-foreground">
      <Search size={14}/><input value={search} type="search" placeholder="搜索日志" aria-label="搜索日志"
        className="h-7 min-w-0 flex-1 bg-transparent text-foreground" onChange={e => { setSearch(e.target.value); setLimit(100); }}/>
      <span className="text-xs tabular-nums">{matches.length} / {entries.length}</span>
    </label>}
    <div className="min-h-0 flex-1 overflow-auto">
      {matches.slice(0, limit).map(item => <details key={item.line} className="border-b border-border/60">
        <summary className="cursor-pointer truncate px-3 py-2 hover:bg-muted" title={item.label}>
          <span className="mr-2 text-xs tabular-nums text-muted-foreground">{item.line} </span>
          <span className={item.invalid ? "text-destructive" : undefined}>{item.label}</span>
        </summary>
        <pre className="whitespace-pre-wrap break-all bg-muted/50 px-4 py-2 text-xs leading-5">
          {item.invalid ? item.raw : JSON.stringify(JSON.parse(item.raw), null, 2)}
        </pre>
      </details>)}
      {!matches.length && <p className="p-4 text-muted-foreground">没有匹配记录</p>}
      {limit < matches.length && <button className="p-3 text-primary" onClick={() => setLimit(limit + 100)}>加载更多</button>}
    </div>
  </div>;
}

export async function calendarEvents(content: string) {
  const { default: ICAL } = await import("ical.js");
  const root = new ICAL.Component(ICAL.parse(content));
  return root.getAllSubcomponents("vevent").map(component => {
    const event = new ICAL.Event(component);
    const time = (name: string) => {
      const property = component.getFirstProperty(name);
      if (!property) return "";
      const value = property.getFirstValue();
      if (!(value instanceof ICAL.Time)) return "";
      const zone = property.getFirstParameter("tzid") || (value.zone.tzid === "UTC" ? "UTC" : "");
      return [value.toString().replace("T", " ").replace(/Z$/, ""), zone].filter(Boolean).join(" ");
    };
    return { title: event.summary || "未命名日程", start: time("dtstart"), end: time("dtend"), location: event.location };
  });
}

function Calendar({ content }: { content: string }) {
  const [events, setEvents] = React.useState<Awaited<ReturnType<typeof calendarEvents>>>();
  React.useEffect(() => {
    let live = true;
    void calendarEvents(content).then(rows => { if (live) setEvents(rows); }, () => { if (live) setEvents([]); });
    return () => { live = false; };
  }, [content]);
  if (!events?.length) return <TextViewer content={content} />;
  return <div className="h-full overflow-auto px-4">
    {events.map((event, index) => <section key={index} className="border-b py-3 text-sm leading-6">
      <h3 className="font-medium">{event.title}</h3>
      <p>{[event.start, event.end].filter(Boolean).join(" 至 ")}</p>
      {event.location && <p className="text-muted-foreground">{event.location}</p>}
    </section>)}
  </div>;
}

export function RecordViewer({ content, calendar, toolbar }: { content: string; calendar: boolean; toolbar?: HTMLElement | null }) {
  const [source, setSource] = React.useState(false);
  const toggle = <button type="button" aria-pressed={source} className="shrink-0 rounded px-2 py-1 text-xs hover:bg-muted"
    onClick={() => setSource(!source)}>{source ? "预览" : "原文"}</button>;
  return <div className="flex h-full min-h-0 flex-col">
    {toolbar ? createPortal(toggle, toolbar) : <div className="flex justify-end">{toggle}</div>}
    <div className="min-h-0 flex-1">{source ? <TextViewer content={content} /> : calendar ? <Calendar content={content} /> : <Log content={content} />}</div>
  </div>;
}
