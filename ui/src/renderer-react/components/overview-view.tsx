"use client";

import * as React from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  BookOpenText,
  ChartNoAxesCombined,
  Database,
  Flame,
  FolderKanban,
  Gauge,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { MemoryOverview, type MemoryScope } from "@/components/memory-overview";
import { ResourceMonitorView } from "@/components/resource-monitor-view";
import { StallRecords, useDiagnosticSetting } from "@/components/stall-diagnostics";
import { cn } from "@/lib/utils";
import type { UsageDailySummary, UsageOverview } from "../types";

type ActivityMode = "daily" | "weekly" | "cumulative";
type OverviewTab = "usage" | "resources" | "stalls" | MemoryScope;

type CalendarCell = UsageDailySummary & {
  date: Date;
  future: boolean;
  level: number;
};

const EMPTY_DAY: Omit<UsageDailySummary, "day"> = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  totalTokens: 0,
  requestCount: 0,
};

const ACTIVITY_CELL_CLASSES = [
  "bg-muted/70",
  "bg-primary/25",
  "bg-primary/45",
  "bg-primary/70",
  "bg-primary",
];

const ACTIVITY_MODES: Array<{ id: ActivityMode; label: string }> = [
  { id: "daily", label: "每日" },
  { id: "weekly", label: "每周" },
  { id: "cumulative", label: "累计" },
];

const OVERVIEW_TABS: Array<{
  id: OverviewTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "usage", label: "使用概览", icon: ChartNoAxesCombined },
  { id: "resources", label: "资源监控", icon: Gauge },
  { id: "stalls", label: "卡顿记录", icon: Activity },
  { id: "global", label: "全局记忆", icon: BookOpenText },
  { id: "project", label: "项目记忆", icon: FolderKanban },
];

export function OverviewTabs({
  activeTab,
  diagnosticsEnabled = false,
  onChange,
}: {
  activeTab: OverviewTab;
  diagnosticsEnabled?: boolean;
  onChange: (tab: OverviewTab) => void;
}) {
  return (
    <div className="mt-5 flex min-w-0 flex-wrap items-center gap-1 border-b border-border/70 sm:flex-nowrap sm:overflow-x-auto mobile:mt-1 mobile:flex-nowrap" role="tablist" aria-label="概览内容">
      {OVERVIEW_TABS.filter(tab => tab.id !== "stalls" || diagnosticsEnabled).map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={activeTab === id}
          aria-label={label}
          title={label}
          onClick={() => onChange(id)}
          className={cn(
            "relative flex h-10 shrink-0 mobile:h-11 mobile:flex-1 mobile:justify-center mobile:px-0 items-center gap-2 px-3 text-sm font-medium text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60",
            activeTab === id ? "text-foreground" : "hover:text-foreground",
          )}
        >
          <Icon className={cn("h-4 w-4 mobile:size-5", activeTab === id && "text-primary")} aria-hidden="true" />
          <span className="mobile:hidden">{label}</span>
          {activeTab === id ? <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary" /> : null}
        </button>
      ))}
    </div>
  );
}

function formatLocalDay(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatCompactTokens(value: number): string {
  const count = Math.max(0, Number(value) || 0);
  if (count < 1_000) return String(Math.round(count));
  if (count < 1_000_000) return `${trimDecimal(count / 1_000)}K`;
  if (count < 1_000_000_000) return `${trimDecimal(count / 1_000_000)}M`;
  return `${trimDecimal(count / 1_000_000_000)}B`;
}

function trimDecimal(value: number): string {
  return value >= 100 ? value.toFixed(0) : value.toFixed(1).replace(/\.0$/, "");
}

function formatFullTokens(value: number): string {
  return new Intl.NumberFormat("zh-CN").format(Math.max(0, Number(value) || 0));
}

function formatDay(day: string | null): string {
  if (!day) return "暂无记录";
  const [year, month, date] = day.split("-").map(Number);
  return `${year}年${month}月${date}日`;
}

function buildCalendarCells(data: UsageDailySummary[], now: number): CalendarCell[] {
  const byDay = new Map(data.map((row) => [row.day, row]));
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const start = new Date(today);
  start.setDate(start.getDate() - start.getDay() - 52 * 7);

  const values = data.map((row) => row.totalTokens).filter((value) => value > 0);
  const max = Math.max(...values, 0);

  return Array.from({ length: 53 * 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const day = formatLocalDay(date);
    const row = byDay.get(day) ?? { day, ...EMPTY_DAY };
    const ratio = max > 0 && row.totalTokens > 0
      ? Math.log1p(row.totalTokens) / Math.log1p(max)
      : 0;
    return {
      ...row,
      date,
      future: date.getTime() > today.getTime(),
      level: ratio > 0 ? Math.max(1, Math.ceil(ratio * 4)) : 0,
    };
  });
}

function buildMonthLabels(cells: CalendarCell[]) {
  let previousMonth = -1;
  return Array.from({ length: 53 }, (_, week) => {
    const date = cells[week * 7]?.date;
    if (!date) return "";
    const month = date.getMonth();
    if (month === previousMonth) return "";
    previousMonth = month;
    return `${month + 1}月`;
  });
}

function aggregateWeeks(cells: CalendarCell[]) {
  return Array.from({ length: 53 }, (_, week) => {
    const weekCells = cells.slice(week * 7, week * 7 + 7);
    return weekCells.reduce((sum, cell) => sum + (cell.future ? 0 : cell.totalTokens), 0);
  });
}

function StatCard({
  label,
  value,
  detail,
  icon: Icon,
}: {
  label: string;
  value: string;
  detail: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <section className="min-w-0 rounded-md border border-border/80 bg-card p-4 shadow-sm mobile:px-3 mobile:py-2 mobile:shadow-none">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <Icon className="h-4 w-4 shrink-0 text-muted-foreground/75" aria-hidden="true" />
      </div>
      <p className="mt-4 min-h-9 truncate text-3xl mobile:mt-1 mobile:min-h-0 mobile:text-xl font-semibold tabular-nums text-foreground" title={value}>
        {value}
      </p>
      <p className="mt-2 break-words text-xs text-muted-foreground sm:truncate mobile:mt-0.5 mobile:whitespace-normal" title={detail}>{detail}</p>
    </section>
  );
}

function ActivityChart({ data, now, description }: { data: UsageDailySummary[]; now: number; description: string }) {
  const [mode, setMode] = React.useState<ActivityMode>("daily");
  const cells = React.useMemo(() => buildCalendarCells(data, now), [data, now]);
  const monthLabels = React.useMemo(() => buildMonthLabels(cells), [cells]);
  const weekly = React.useMemo(() => aggregateWeeks(cells), [cells]);
  const values = mode === "cumulative"
    ? weekly.reduce<number[]>((result, value) => {
        result.push(value + (result.at(-1) ?? 0));
        return result;
      }, [])
    : weekly;
  const chartMax = Math.max(...values, 0);

  return (
    <section className="mt-8 border-t border-border/70 pt-6 mobile:mt-4 mobile:pt-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Token 活动</h2>
          <p className="mt-1 text-xs text-muted-foreground">{description} · 最近 53 周</p>
        </div>
        <div className="inline-flex rounded-md bg-muted p-1" role="tablist" aria-label="Token 活动统计方式">
          {ACTIVITY_MODES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={mode === item.id}
              className={cn(
                "h-7 rounded-sm px-3 text-xs font-medium text-muted-foreground transition-colors",
                mode === item.id && "bg-background text-foreground shadow-sm",
              )}
              onClick={() => setMode(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 overflow-x-auto pb-2 mobile:mt-3 mobile:[direction:rtl]">
        <div className="min-w-[774px] mobile:min-w-[790px] mobile:pr-4 mobile:[direction:ltr]">
          <div
            className="ml-8 grid h-5 gap-[3px] text-[10px] text-muted-foreground"
            style={{ gridTemplateColumns: "repeat(53, 11px)" }}
            aria-hidden="true"
          >
            {monthLabels.map((label, index) => (
              <span key={`${label}-${index}`} className="whitespace-nowrap">{label}</span>
            ))}
          </div>

          {mode === "daily" ? (
            <div className="flex gap-2">
              <div className="grid h-[95px] w-6 shrink-0 mobile:sticky mobile:left-0 mobile:bg-background grid-rows-7 gap-[3px] text-[10px] leading-[11px] text-muted-foreground" aria-hidden="true">
                <span />
                <span>一</span>
                <span />
                <span>三</span>
                <span />
                <span>五</span>
                <span />
              </div>
              <div
                className="grid grid-flow-col grid-rows-7 gap-[3px]"
                style={{ gridAutoColumns: "11px" }}
                aria-label="每日 Token 活动热力图"
              >
                {cells.map((cell) => (
                  <span
                    key={cell.day}
                    className={cn(
                      "h-[11px] w-[11px] rounded-[2px]",
                      cell.future ? "invisible" : ACTIVITY_CELL_CLASSES[cell.level],
                    )}
                    title={`${formatDay(cell.day)} · ${formatFullTokens(cell.totalTokens)} Token · ${cell.requestCount} 次请求`}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div
              className="ml-8 grid h-[95px] items-end gap-[3px] border-b border-border/70"
              style={{ gridTemplateColumns: "repeat(53, 11px)" }}
              aria-label={mode === "weekly" ? "每周 Token 活动" : "累计 Token 活动"}
            >
              {values.map((value, index) => (
                <span
                  key={index}
                  className="w-[11px] rounded-t-[2px] bg-primary/75"
                  style={{ height: value > 0 && chartMax > 0 ? `${Math.max(4, (value / chartMax) * 95)}px` : 0 }}
                  title={`${formatCompactTokens(value)} Token`}
                />
              ))}
            </div>
          )}

          {mode === "daily" && (
            <div className="mt-3 flex items-center justify-end gap-1.5 text-[10px] text-muted-foreground">
              <span>少</span>
              {ACTIVITY_CELL_CLASSES.map((className, index) => (
                <span key={index} className={cn("h-[11px] w-[11px] rounded-[2px]", className)} />
              ))}
              <span>多</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

type UsageSource<T> = { data: T | null; loading: boolean; error: string };

function UsageStatsRow({
  title,
  totalLabel,
  source,
  onRefresh,
}: {
  title: string;
  totalLabel: string;
  source: UsageSource<UsageOverview>;
  onRefresh: () => void;
}) {
  const totals = source.data?.totals;
  const tokens = (value: number | undefined) => value === undefined ? "—" : formatCompactTokens(value);
  const cards = [
    {
      label: totalLabel,
      value: tokens(totals?.totalTokens),
      detail: totals ? `${totals.activeDays} 个活跃日 · ${totals.requestCount} 次请求` : "—",
      icon: Gauge,
    },
    {
      label: "单日峰值",
      value: tokens(totals?.peakTokens),
      detail: totals ? formatDay(totals.peakDay) : "—",
      icon: Flame,
    },
    {
      label: "输入 Token",
      value: tokens(totals?.inputTokens),
      detail: totals ? `${formatFullTokens(totals.inputTokens)} Token` : "—",
      icon: ArrowDownToLine,
    },
    {
      label: "输出 Token",
      value: tokens(totals?.outputTokens),
      detail: totals ? `${formatFullTokens(totals.outputTokens)} Token` : "—",
      icon: ArrowUpFromLine,
    },
    {
      label: "缓存 Token",
      value: tokens(totals ? totals.cacheReadTokens + totals.cacheWriteTokens : undefined),
      detail: totals ? `读取 ${formatCompactTokens(totals.cacheReadTokens)} · 写入 ${formatCompactTokens(totals.cacheWriteTokens)}` : "—",
      icon: Database,
    },
  ];

  const gridClass = "grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 mobile:grid-cols-2 mobile:gap-2 mobile:[&>:first-child]:col-span-2";

  return (
    <section className="mt-6 mobile:mt-3" aria-label={`${title}用量`}>
      <div className="mb-3 flex mobile:mb-2 flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {source.error ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground" role="alert">
            <span>{title}用量暂时不可用</span>
            <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" disabled={source.loading} onClick={onRefresh}>重试</Button>
          </div>
        ) : null}
      </div>
      {source.loading && !source.data ? (
        <div className={gridClass} aria-label={`正在加载${title}用量`}>
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="h-[142px] mobile:h-20 animate-pulse rounded-md border border-border/70 bg-muted/50" />
          ))}
        </div>
      ) : (
        <div className={gridClass}>
          {cards.map((card) => <StatCard key={card.label} {...card} />)}
        </div>
      )}
    </section>
  );
}

export function UsageOverviewContent({ local, onRefresh }: {
  local: UsageSource<UsageOverview>;
  onRefresh: () => void;
}) {
  return (
    <>
      <UsageStatsRow title="本地电脑" totalLabel="本机累计 Token" source={local} onRefresh={onRefresh} />
      {local.data && <ActivityChart data={local.data.daily} now={local.data.generatedAt} description="本机" />}
    </>
  );
}

export function OverviewView() {
  const { enabled } = useDiagnosticSetting();
  const [activeTab, setActiveTab] = React.useState<OverviewTab>("usage");
  const [local, setLocal] = React.useState<UsageSource<UsageOverview>>({ data: null, loading: true, error: "" });
  const requestVersion = React.useRef(0);

  if (activeTab === "stalls" && !enabled) setActiveTab("resources");

  const loadOverview = React.useCallback(async () => {
    const version = ++requestVersion.current;
    setLocal(previous => ({ ...previous, loading: true, error: "" }));
    try {
      const data = await window.agentDesktop.usage.getOverview();
      if (version === requestVersion.current) setLocal({ data, loading: false, error: "" });
    } catch (error) {
      if (version === requestVersion.current) setLocal({ data: null, loading: false, error: error instanceof Error ? error.message : String(error) });
    }
  }, []);

  React.useEffect(() => {
    if (activeTab !== 'usage') return;
    void loadOverview();
    const interval = window.setInterval(() => void loadOverview(), 60_000);
    const offSettingsChanged = window.agentDesktop.onSettingsChanged(() => void loadOverview());
    return () => {
      requestVersion.current += 1;
      window.clearInterval(interval);
      offSettingsChanged();
    };
  }, [activeTab, loadOverview]);

  const loading = local.loading;
  const generatedAt = local.data?.generatedAt ?? 0;

  return (
    <main className="h-full min-h-0 min-w-0 overflow-y-auto bg-background">
      <div className="mx-auto w-full max-w-[1440px] px-5 py-6 sm:px-7 lg:px-10 mobile:px-3 mobile:py-2">
        <header className="flex items-center justify-between gap-4 mobile:min-h-8">
          <div className={activeTab === "usage" ? "flex min-w-0 items-baseline gap-3" : undefined}>
            <h1 className="text-xl font-semibold text-foreground mobile:text-base">
              <span className="mobile:hidden">概览</span>
              <span className="hidden mobile:inline">{OVERVIEW_TABS.find(tab => tab.id === activeTab)?.label}</span>
            </h1>
            {activeTab === "usage" && generatedAt > 0 ? (
              <p className="truncate text-xs text-muted-foreground">
                更新于 {new Date(generatedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}
              </p>
            ) : activeTab === "resources" ? (
              <p className="mt-1 text-xs text-muted-foreground mobile:hidden">进程、CPU 与内存</p>
            ) : activeTab === "global" || activeTab === "project" ? (
              <p className="mt-1 text-xs text-muted-foreground mobile:hidden">本机 Moss 记忆</p>
            ) : null}
          </div>
          {activeTab === "usage" ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              title="刷新"
              aria-label="刷新概览"
              disabled={loading}
              onClick={() => void loadOverview()}
            >
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            </Button>
          ) : null}
        </header>

        <OverviewTabs diagnosticsEnabled={enabled === true} activeTab={activeTab} onChange={setActiveTab} />

        {activeTab === "resources" ? <ResourceMonitorView /> : activeTab === "stalls" ? <StallRecords /> : activeTab !== "usage" ? (
          <MemoryOverview scope={activeTab} />
        ) : <UsageOverviewContent local={local} onRefresh={() => void loadOverview()} />}
      </div>
    </main>
  );
}
