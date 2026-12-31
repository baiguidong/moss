import { ServerLoginDialog } from './server-login-dialog';
import { useServerAuthentication, type ServerAuthentication } from '@/lib/server-authentication';
import { CloudSnapshots } from './cloud-snapshots';
import { StorageSettings } from './storage-settings';
import { VoiceInputSettings } from './voice-input-settings';
import './settings-view.css';
import * as React from 'react';
import { SessionToolSettings } from './session-tools';
import { AppMcpToolRows } from '@/components/app-mcp-tool-rows';
import { AppIcon } from '@/components/app-icon';
import { EmbeddedAppView } from '@/components/embedded-app-view';
import { AppToolbarActions } from '@/components/app-settings';
import { getVisibleAppSettingsEntries, type AppSettingsEntry } from '@/lib/app-navigation';
import { ToolDescription } from '@/components/tool-description';
import { MemoryDreamControl } from '@/components/memory-dream-control';
import {
  Blocks,
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  HardDrive,
  LogIn,
  Monitor,
  Palette,
  RefreshCw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TriangleAlert,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import { UserAvatarSetting } from '@/components/user-avatar-setting';
import { AgentManager } from '@/components/agent-manager';
import { ModelConnectionTest } from '@/components/model-connection-test';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { cleanIpcErrorMessage } from '@/lib/app-notifications';
import { AppearanceSettings } from './appearance-settings';
import { SettingsToggle } from './settings-toggle';
import { PermissionModeSelector } from '@/components/permission-mode-selector';
import { DEFAULT_NEW_SESSION_PERMISSION_MODE } from '../../permission-modes.mjs';
import { isWebUI, supportsHostFeature } from '@/lib/host-environment';
import { getServerAccountMode, isServerAccountSignedIn } from '../../shared/server-account-mode.mjs';
import {
  DEFAULT_MOSS_TOOL_LOADING,
  MOSS_TOOL_GROUPS,
  type MossToolLoadingMode,
} from '../../tool-loading-settings.mjs';
import type { DesktopSettings, ManagedRuntimeStatus, StoredApp } from '../types';
import {
  DEFAULT_DECLARED_CONTEXT_WINDOW,
  DECLARED_CONTEXT_WINDOW_CHOICES,
} from '../../../../shared/model-context-options.mjs';
import { DEFAULT_RUNTIME_LIFECYCLE, type RuntimeLifecycleSettings } from '../../runtime-lifecycle-settings.mjs';
import { DEFAULT_WORKSPACE_VERSION_LIMITS } from '../../workspace-versions/workspace-version-limits.mjs';
import { AssistantMessage } from '@/components/chat/assistant-message';
import { UserMessage } from '@/components/chat/user-message';
import { getChatAppearanceStyle } from '@/components/chat/chat-appearance';

import { StallSetting } from './stall-diagnostics';

import { WorkModeManager } from './work-modes';

type ThemeMode = 'dark' | 'light' | 'system';
type NavigationGroupId = 'work-modes' | 'basic' | 'appearance' | 'ai' | 'agents' | 'tools' | 'memory' | 'storage' | 'advanced' | 'apps';
type SectionId = 'work-modes' | 'basic-info' | 'model' | 'conversation' | 'web-search' | 'agents' | 'tools' | 'appearance' | 'session-tools' | 'permission' | 'memory' | 'storage' | 'agent-execution' | 'tool-performance' | 'prompt' | 'diagnostics' | 'service-address';

type SettingsViewProps = {
  serverAuthentication?: ServerAuthentication;
  hostAccount?: { userName: string; userEmail: string } | null;
  settingsDraft: DesktopSettings | null;
  setSettingsDraft: React.Dispatch<React.SetStateAction<DesktopSettings | null>>;
  settingsNotice: string;
  autoSaveSettings: (key: keyof DesktopSettings, value: DesktopSettings[keyof DesktopSettings]) => Promise<void>;
  autoSaveImageSettings: (image: DesktopSettings['image']) => Promise<void>;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  cssThemeId: string;
  setCssThemeId: (id: string) => void;
  onToolDisplayModeChange: (mode: DesktopSettings['appearance']['toolDisplayMode']) => void;
  onAppearancePreview: (patch: Partial<DesktopSettings['appearance']>) => void;
  onAppearanceCommit: (patch: Partial<DesktopSettings['appearance']>) => void;
  apps?: StoredApp[];
  workspace?: string;
  initialSection?: SectionId;
  initialAppSettingId?: string | null;
  onOpenAppManagement?: (appName: string) => void;
};

type SettingsSectionDefinition = {
  id: SectionId;
  title: string;
  keywords: string[];
};

type SettingsNavigationGroup = {
  id: NavigationGroupId;
  title: string;
  icon: LucideIcon;
  keywords: string[];
  sections: SettingsSectionDefinition[];
};

type SettingsSectionProps = {
  id: SectionId;
  title?: string;
  children: React.ReactNode;
  sectionRef: (element: HTMLElement | null) => void;
};

type SettingsGroupProps = {
  children: React.ReactNode;
  className?: string;
};

type SettingsRowProps = {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  stacked?: boolean;
  inline?: boolean;
  controlClassName?: string;
  className?: string;
};

type NavigationGroupButtonProps = {
  group: SettingsNavigationGroup;
  active: boolean;
  onClick: () => void;
  compact?: boolean;
};

const DEFAULT_IMAGE_SETTINGS: DesktopSettings['image'] = {
  model: 'gpt-image-2',
};
const MODEL_LIST_OPTION_CLASS_NAME = 'block rounded-md px-3 py-1.5 text-xs whitespace-nowrap text-muted-foreground peer-hover:text-foreground peer-checked:bg-background peer-checked:font-medium peer-checked:text-foreground peer-checked:shadow-sm peer-focus-visible:ring-2 peer-focus-visible:ring-ring';

const DEFAULT_WEB_SEARCH_SETTINGS: NonNullable<DesktopSettings['webSearch']> = {
  mode: 'auto',
  tavilyApiKey: '',
  braveApiKey: '',
  tavilyConfigured: false,
  braveConfigured: false,
  nativeCapability: {
    status: 'unknown',
    format: null,
    checkedAt: null,
    reasonCode: 'not-detected',
  },
  activeProvider: null,
};

const DEFAULT_AUTO_MEMORY_SETTINGS: NonNullable<DesktopSettings['autoMemory']> = {
  enabled: true,
  extractionEnabled: false,
  extractionIntervalTurns: 5,
  pastContextSearchEnabled: false,
  dreamEnabled: false,
  dreamMinHours: 24,
  dreamMinSessions: 5,
};

const DEFAULT_ADVANCED_SETTINGS: NonNullable<DesktopSettings['advanced']> = {
  moss_auto_background_agents: false,
  moss_bash_ast_permissions: false,
  moss_hive_evidence: false,
  moss_scratchpad: false,
  moss_idle_session_cleanup: false,
  moss_streaming_tool_execution: false,
  moss_disable_nonstreaming_fallback: false,
  moss_plan_mode_interview: true,
  moss_fast_web_search: false,
  moss_memory_learn_from_corrections: false,
  moss_large_tool_result_protection: false,
  moss_tool_result_budget_chars: 200_000,
  moss_mcp_output_token_limit: 25_000,
  moss_file_read_max_size_bytes: 256 * 1024,
  moss_file_read_max_tokens: 25_000,
  moss_request_attribution_enabled: true,
  moss_context_compaction_strategy: 'proactive',
  moss_session_debug_logging: false,
};

const SETTINGS_NAVIGATION_GROUPS: SettingsNavigationGroup[] = [
  {
    id: 'basic', title: '通用', icon: Monitor,
    keywords: ['通用', '自动下载增量更新', 'general', '基础', '基本', '常规', '自动回顾会话', '会话回顾', 'recap', '语音输入', '系统听写', '麦克风', '离线包', 'x-asr', 'xasr', 'voice'],
    sections: [
      { id: 'basic-info', title: '基本信息', keywords: ['更新', '自动下载', '用户', '头像', 'avatar', '回复语言', '中文', 'language', '连接', 'connection', 'remote', 'server', 'workspace', '认证', '运行环境', 'runtime', 'node', 'python', 'git', 'bash', '终端', 'terminal', 'codex', '滚动历史', '新会话默认权限', '权限模式', 'permission', 'bypass', '上下文压缩策略', '主动压缩', '响应式压缩', '超限后压缩', 'compact'] },
    ],
  },
  {
    id: 'work-modes', title: '工作模式', icon: SlidersHorizontal,
    keywords: ['模式', 'work mode'], sections: [{ id: 'work-modes', title: '工作模式', keywords: ['开发', '办公', '指令', '专家', '技能', 'App'] }],
  },
  {
    id: 'appearance', title: '外观', icon: Palette,
    keywords: ['外观', 'appearance', 'theme'],
    sections: [
      { id: 'appearance', title: '外观', keywords: ['appearance', 'theme', 'background', 'collapse', 'density', 'font', 'spacing', '主题', '工具', '折叠', '字体', '行间距', '消息间距', 'AI', '回复', '边框', '图标', '头像', 'border', 'avatar'] },
      { id: 'session-tools', title: '右侧工具', keywords: ['会话工具', '快捷入口', '右栏', '侧问', '工作区', 'session tools'] },
    ],
  },
  {
    id: 'ai', title: '模型与搜索', icon: Sparkles,
    keywords: ['模型', '搜索', 'model', 'web search', 'ai', 'provider', 'api', 'key'],
    sections: [
      { id: 'model', title: '模型', keywords: ['文本模型', '快速模型', '图片模型', '模型列表', '自动跟随', '手动筛选', 'model', 'fast', 'image', 'provider', 'api', 'key', 'anthropic', 'claude', 'url', '测试'] },
      { id: 'conversation', title: '会话', keywords: ['会话', '上下文上限', '上下文窗口', 'context window', 'thinking', '思考模式', '思考预算'] },
      { id: 'web-search', title: '网页搜索', keywords: ['websearch', 'web search', '网页搜索', '搜索', 'tavily', 'brave', '原生搜索', 'endpoint'] },
    ],
  },
  {
    id: 'agents', title: 'Agents', icon: Bot,
    keywords: ['agent', 'agents', '智能体', 'worker', 'verification', '验证'],
    sections: [
      { id: 'agents', title: 'Agents', keywords: ['agent', 'agents', '智能体', 'worker', 'verification', '验证', '启用', '停用', 'agent teams', '智能体团队'] },
      { id: 'agent-execution', title: 'Agent 与执行', keywords: ['agent', 'scratchpad', 'plan', '后台', '临时工作区', '网页搜索', '最大轮次', '回收', '空闲', '运行时', '进程', 'mcp'] },
    ],
  },
  {
    id: 'tools', title: '工具与性能', icon: Wrench,
    keywords: ['工具', 'tool', 'performance', '权限', 'permission', 'streaming', '结果', 'mcp', 'read'],
    sections: [
      { id: 'tools', title: '工具', keywords: ['tool', '工具', 'browser', 'app', 'connector', 'image', '常驻', '按需', 'computer', 'cua', '电脑', '控制', '权限', '截图'] },
      { id: 'permission', title: '权限', keywords: ['permission', 'allow', '权限确认', 'bash', 'ast', '命令解析'] },
      { id: 'tool-performance', title: '工具与性能', keywords: ['tool', 'performance', 'streaming', 'fallback', '禁止失败恢复', '流式工具执行', '工具结果', 'mcp', 'read', '文件读取', '闲置', '性能'] },
    ],
  },
  {
    id: 'memory', title: '记忆与上下文', icon: Bot,
    keywords: ['memory', '记忆', 'session', 'summary', '摘要', '上下文', 'dream', '提取', '纠正'],
    sections: [{ id: 'memory', title: '记忆与上下文', keywords: ['memory', 'session', 'summary', '摘要', '上下文', 'dream', '提取', '纠正'] }],
  },
  {
    id: 'storage', title: '存储', icon: HardDrive,
    keywords: ['storage', '存储', '空间', '磁盘', '数据', '清理'],
    sections: [{ id: 'storage', title: '存储', keywords: ['storage', '空间', '磁盘', '数据', '清理', '目录', '工作区版本', '文件数量上限', '总大小上限'] }],
  },
  {
    id: 'advanced', title: '系统与服务', icon: SlidersHorizontal,
    keywords: ['高级', 'advanced', 'prompt', '系统提示', 'service', '服务', 'skillhub', 'expert'],
    sections: [
      { id: 'diagnostics', title: '卡顿诊断', keywords: ['高级', '卡顿', '诊断', '性能', '导出'] },
      { id: 'prompt', title: '系统提示', keywords: ['prompt', '系统提示', 'append', 'instruction', '归因', 'attribution'] },
      { id: 'service-address', title: '服务地址', keywords: ['skillhub', 'skill', '专家中心', 'expert', 'experthub', 'market', 'api', '公网', '根地址'] },
    ],
  },
];

const SECTION_GROUP_IDS = Object.fromEntries(
  SETTINGS_NAVIGATION_GROUPS.flatMap((group) => group.sections.map((section) => [section.id, group.id])),
) as Record<SectionId, NavigationGroupId>;

const FIELD_CLASS_NAME =
  'h-9 rounded-lg border-border bg-background text-[13px] text-foreground shadow-none placeholder:text-muted-foreground';
const SELECT_CLASS_NAME =
  'h-9 w-full rounded-lg border border-border bg-background px-3 text-[13px] text-foreground shadow-none outline-none transition focus:border-ring focus:ring-2 focus:ring-ring/15';

function Surface({ children, className }: SettingsGroupProps) {
  return (
    <div
      className={cn(
        'overflow-hidden rounded-lg border border-border bg-background text-foreground shadow-none',
        className,
      )}
    >
      {children}
    </div>
  );
}

function SettingsSection({ id, title, children, sectionRef }: SettingsSectionProps) {
  return (
    <section id={id} ref={sectionRef} className="scroll-mt-6 settings-section">
      {title && <div className="settings-section-heading mb-1">
        <h2 className="text-sm font-semibold text-foreground">
          {title}
        </h2>
      </div>}
      {children}
    </section>
  );
}

function SettingsGroup({ children, className }: SettingsGroupProps) {
  return (
    <div className={cn('divide-y divide-border', className)}>
      {children}
    </div>
  );
}

function groupAppSettingsEntries(entries: AppSettingsEntry[]) {
  const groups = new Map<string, { appId: string; title: string; icon?: string; entries: AppSettingsEntry[] }>();
  for (const entry of entries) {
    let group = groups.get(entry.appId);
    if (!group) {
      group = { appId: entry.appId, title: entry.appTitle, icon: entry.appIcon, entries: [] };
      groups.set(entry.appId, group);
    }
    group.entries.push(entry);
  }
  return [...groups.values()];
}

function AppSettingsNavigationButton({ app, active, onClick, compact = false }: {
  app: ReturnType<typeof groupAppSettingsEntries>[number];
  active: boolean;
  onClick: () => void;
  compact?: boolean;
}) {
  return (
    <button type="button" data-app-settings-nav={app.appId} aria-current={active ? 'page' : undefined}
      onClick={onClick} title={app.title}
      className={cn(
        'flex items-center gap-2.5 rounded-lg px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
        compact ? 'min-w-max flex-none' : 'w-full min-w-0',
        active
          ? 'bg-sidebar-accent text-sidebar-foreground'
          : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/80 hover:text-sidebar-foreground',
      )}
    >
      <AppIcon icon={app.icon} className="h-5 w-5 rounded-md" />
      <span className="truncate text-[13px]">{app.title}</span>
    </button>
  );
}

function AppSettingsGroups({ entries, onSelect }: {
  entries: AppSettingsEntry[];
  onSelect: (entry: AppSettingsEntry) => void;
}) {
  return (
    <div className="space-y-5" aria-label="应用设置">
      {groupAppSettingsEntries(entries).map(app => (
        <section key={app.appId} data-app-settings-group={app.appId} aria-label={app.title}>
          <div className="mb-3 flex items-center gap-2.5 px-1">
            <AppIcon icon={app.icon} className="h-8 w-8 rounded-xl" />
            <h2 className="min-w-0 break-words text-[15px] font-semibold text-foreground">{app.title}</h2>
          </div>
          <SettingsGroup>
            {app.entries.map(entry => (
              <button key={entry.id} type="button" data-app-setting={entry.id}
                aria-label={`${app.title} · ${entry.title}`} onClick={() => onSelect(entry)}
                className="group flex w-full items-center justify-between gap-4 px-4 py-4 text-left transition-colors hover:bg-sidebar-accent/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sidebar-ring"
              >
                <span className="min-w-0 break-words text-[13px] font-medium text-foreground">{entry.title}</span>
                <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-sidebar-foreground" />
              </button>
            ))}
          </SettingsGroup>
        </section>
      ))}
    </div>
  );
}

export function ToolLoadingSettingsTable({
  value,
  onChange,
  featureEnabled = {},
}: {
  value: Record<string, MossToolLoadingMode>;
  onChange: (name: string, mode: MossToolLoadingMode) => void;
  featureEnabled?: Record<string, boolean>;
}) {
  return (
    <Surface>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] table-fixed text-left">
          <colgroup>
            <col className="w-24" />
            <col className="w-[190px]" />
            <col />
            <col className="w-14" />
            <col className="w-14" />
            <col className="w-14" />
          </colgroup>
          <thead>
            <tr className="border-b border-sidebar-border bg-sidebar-accent/45 text-xs font-medium text-muted-foreground">
              <th className="px-4 py-3 font-medium">分组</th>
              <th className="px-4 py-3 font-medium">工具</th>
              <th className="px-4 py-3 font-medium">简短说明</th>
              <th className="px-2 py-3 text-center font-medium">关闭</th>
              <th className="px-2 py-3 text-center font-medium">常驻</th>
              <th className="px-2 py-3 text-center font-medium">按需</th>
            </tr>
          </thead>
          {MOSS_TOOL_GROUPS.map((group) => (
            <tbody key={group.id} className="border-b border-sidebar-border last:border-b-0">
              {group.tools.map((tool, toolIndex) => {
                const selectedMode = value[tool.name] ?? tool.defaultMode;
                const closed = group.feature
                  ? featureEnabled[group.feature] !== true
                  : false;
                return (
                  <tr
                    key={tool.name}
                    className="border-t border-sidebar-border first:border-t-0"
                  >
                    {toolIndex === 0 ? (
                      <th
                        scope="rowgroup"
                        rowSpan={group.tools.length}
                        className="border-r border-sidebar-border bg-sidebar/45 px-4 py-3 align-middle text-xs font-semibold text-foreground"
                      >
                        {group.label}
                      </th>
                    ) : null}
                    <td className="px-4 py-3 align-middle">
                      <code className="block [overflow-wrap:anywhere] text-[12px] font-medium text-foreground">
                        {tool.name}
                      </code>
                    </td>
                    <td className="px-4 py-3 align-middle text-xs leading-5 text-muted-foreground">
                      <ToolDescription description={tool.description} toolName={tool.name} />
                    </td>
                    <td className="px-2 py-3 text-center align-middle">
                      <input
                        type="radio"
                        name={`tool-loading-${tool.name}`}
                        value="disabled"
                        checked={closed}
                        disabled
                        aria-label={`${tool.name} 关闭`}
                        className="h-4 w-4 accent-muted-foreground"
                      />
                    </td>
                    {(['always', 'deferred'] as const).map((mode) => (
                      <td key={mode} className="px-2 py-3 text-center align-middle">
                        <label className={cn(
                          'inline-flex items-center justify-center',
                          closed ? 'cursor-not-allowed opacity-45' : 'cursor-pointer',
                        )}>
                          <input
                            type="radio"
                            name={`tool-loading-${tool.name}`}
                            value={mode}
                            checked={!closed && selectedMode === mode}
                            disabled={closed}
                            onChange={() => onChange(tool.name, mode)}
                            aria-label={`${tool.name} ${mode === 'always' ? '常驻' : '按需'}`}
                            className="h-4 w-4 accent-primary"
                          />
                        </label>
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
    </Surface>
  );
}

export function AppToolSettingsTable({ apps }: { apps: StoredApp[] }) {
  const groups = apps.filter(app => app.enabled && (app.agentTools?.length || app.mcpServices?.length || app.contributes?.skills?.length));
  const hasServices = groups.some(app => app.mcpServices?.length);
  return (
    <Surface>
      {groups.length === 0 ? (
        <p className="px-4 py-5 text-xs text-muted-foreground">已启用的 App 暂未提供 AI 工具。</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] table-fixed text-left" aria-label="App 提供的工具">
            <colgroup>
              <col className={hasServices ? 'w-40' : 'w-32'} />
              <col className="w-[180px]" />
              <col />
              <col className="w-20" />
              <col className="w-20" />
            </colgroup>
            <thead>
              <tr className="border-b border-sidebar-border bg-sidebar-accent/45 text-xs text-muted-foreground">
                <th className="px-4 py-3 text-center font-medium">来源</th>
                <th className="px-4 py-3 font-medium">工具</th>
                <th className="px-4 py-3 font-medium">简短说明</th>
                <th className="px-3 py-3 font-medium">加载方式</th>
                <th className="px-3 py-3 font-medium">状态</th>
              </tr>
            </thead>
            {groups.map(app => (
              <React.Fragment key={app.id || app.name}>
                {Boolean(app.agentTools?.length) && <tbody className="border-b border-sidebar-border last:border-b-0">
                  {app.agentTools!.map((tool, index) => (
                    <tr key={tool.id} className="border-t border-sidebar-border first:border-t-0">
                      {index === 0 && <th scope="rowgroup" rowSpan={app.agentTools!.length} className="border-r border-sidebar-border bg-sidebar/45 px-4 py-3 text-center align-middle text-xs font-semibold text-foreground">
                        <span className="block break-words">{app.displayName || app.title || app.name} · App</span>
                        <code className="mt-1 block break-all text-[11px] font-normal text-muted-foreground">{app.id || app.name}</code>
                      </th>}
                      <td className="px-4 py-3 text-xs">
                        <span className="block break-words font-medium text-foreground">{tool.title}</span>
                        <code className="mt-1 block break-all text-[11px] text-muted-foreground">工具名称：{tool.name || tool.id}</code>
                      </td>
                      <td className="break-words px-4 py-3 text-xs leading-5 text-muted-foreground">
                        <ToolDescription description={tool.description} toolName={tool.id} />
                      </td>
                      <td className="px-3 py-3 text-xs text-muted-foreground">{app.toolScope === 'global' ? app.toolLoading === 'always' ? '全局常驻' : '全局按需' : '指定 · 选择后常驻'}</td>
                      <td className="px-3 py-3 text-xs text-muted-foreground">{tool.permission && !app.grants?.includes(tool.permission) ? '未授权' : '已注册'}</td>
                    </tr>
                  ))}
                </tbody>}
                {!!app.contributes?.skills?.length && <tbody className="border-b border-sidebar-border">{app.contributes.skills.map((skill,index)=><tr key={skill.id} className="border-t border-sidebar-border">
                  {index===0&&<th scope="rowgroup" rowSpan={app.contributes!.skills!.length} className="border-r border-sidebar-border px-4 py-3 text-center text-xs">{app.displayName||app.name}</th>}
                  <td className="px-4 py-3 text-xs"><span className="block font-medium">{skill.title}</span><code>{skill.cli ? 'CLI skill' : '技能'} · {skill.id}</code></td><td className="px-4 py-3 text-xs text-muted-foreground">{skill.description}</td><td className="px-3 py-3 text-xs text-muted-foreground">{app.toolScope==='global'?'全局 · 按需':'指定 · 选择后常驻'}</td><td className="px-3 py-3 text-xs text-muted-foreground">已注册</td>
                </tr>)}</tbody>}
                {app.mcpServices?.map(service => <AppMcpToolRows key={`${service.instanceId}/${service.name}/${service.revision}`} app={app} service={service} />)}
              </React.Fragment>
            ))}
          </table>
        </div>
      )}
    </Surface>
  );
}

function IntegerSettingInput({ value, maximum, label, onCommit }: { value: number; maximum: number; label: string; onCommit(value: number): void }) {
  const [draft, setDraft] = React.useState(String(value));
  React.useEffect(() => setDraft(String(value)), [value]);
  return <Input type="number" min={1} max={maximum} step={1} aria-label={label} className={FIELD_CLASS_NAME}
    value={draft} onChange={event => setDraft(event.target.value)}
    onBlur={() => {
      const next = Number(draft);
      if (Number.isInteger(next) && next >= 1 && next <= maximum) { if (next !== value) onCommit(next); }
      else setDraft(String(value));
    }} />;
}

export function RuntimeLifecycleSettingsRows({ value, onChange }: { value: RuntimeLifecycleSettings; onChange(value: RuntimeLifecycleSettings): void }) {
  const fields = [
    { key: 'sessionIdleMinutes' as const, label: '会话运行时空闲回收', maximum: 1440, unit: '分钟', description: '默认 60 分钟。空闲后释放运行资源，聊天记录保留，下次发送消息自动恢复。执行中或等待确认的会话不会回收。' },
    { key: 'maxSessionRuntimes' as const, label: '最多保留会话运行时', maximum: 100, unit: '个', description: '默认 15 个。达到上限时优先释放空闲最久的会话；全部正在工作或保留服务状态时，新请求等待，超时后可重试。' },
    { key: 'mcpIdleMinutes' as const, label: 'MCP 服务空闲回收', maximum: 1440, unit: '分钟', description: '默认 60 分钟。可安全重启的服务在空闲后关闭，下次工具调用自动连接。未声明可安全重启的服务保留连接并占用配额。' },
  ];
  return <>{fields.map(field => <SettingsRow key={field.key} title={field.label} description={field.description} controlClassName="sm:w-[160px]">
    <div className="flex items-center gap-2"><IntegerSettingInput value={value[field.key]} maximum={field.maximum} label={field.label}
      onCommit={next => onChange({ ...value, [field.key]: next })} /><span className="shrink-0 text-xs text-muted-foreground">{field.unit}</span></div>
  </SettingsRow>)}</>;
}

function SettingsRow({
  title,
  description,
  children,
  stacked = false,
  inline = false,
  controlClassName,
  className,
}: SettingsRowProps) {
  if (stacked) {
    return (
      <div className={cn('py-3.5', className)}>
        <div className="space-y-3">
          <div>
            <div className="text-[13px] font-medium text-foreground">{title}</div>
            {description ? (
              <div className="mt-1 text-xs leading-6 text-muted-foreground">{description}</div>
            ) : null}
          </div>
          {children}
        </div>
      </div>
    );
  }

  return (
    <div className={cn('py-3.5', className)}>
      <div className={cn('flex gap-3 sm:gap-6', inline ? 'items-center justify-between' : 'flex-col sm:flex-row sm:items-center sm:justify-between')}>
        <div className={cn('min-w-0 [overflow-wrap:anywhere]', inline ? 'flex-1' : 'sm:flex-1')}>
          <div className="text-[13px] font-medium text-foreground">{title}</div>
          {description ? (
            <div className="mt-1 text-xs leading-5 text-muted-foreground">{description}</div>
          ) : null}
        </div>
        <div className={cn(inline ? 'flex shrink-0' : 'min-w-0 w-full sm:w-[220px] sm:max-w-[50%] sm:shrink-0', controlClassName)}>{children}</div>
      </div>
    </div>
  );
}

function BackgroundUpdateSetting() {
  const [enabled, setEnabled] = React.useState<boolean>();
  const [error, setError] = React.useState('');
  React.useEffect(() => {
    const api = window.agentDesktop?.update;
    if (!api) return;
    let mounted = true;
    const accept = (state: { capabilities: { mode: string }; backgroundUpdates?: boolean }) => {
      if (mounted && state.capabilities.mode === 'nativeUpdater') setEnabled(state.backgroundUpdates !== false);
    };
    const off = api.onState(accept);
    void api.getState().then(result => { if (result.data) accept(result.data); });
    return () => { mounted = false; off(); };
  }, []);
  if (enabled === undefined) return null;
  return (
    <SettingsGroup>
      <SettingsRow
        title="自动下载增量更新"
        description={error || '新版准备好后，可在待处理中重启更新，或下次打开时自动切换。'}
        inline
      >
        <SettingsToggle
          label="自动下载增量更新"
          checked={enabled}
          onCheckedChange={async checked => {
            const result = await window.agentDesktop.update.setBackground({ enabled: checked });
            setError(result.success ? '' : result.msg || '无法保存更新设置');
          }}
        />
      </SettingsRow>
    </SettingsGroup>
  );
}

function NavigationGroupButton({ group, active, onClick, compact = false }: NavigationGroupButtonProps) {
  const Icon = group.icon;
  return (
    <button
      type="button"
      data-settings-nav={group.id}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
      className={cn(
        'group flex items-center gap-2.5 rounded-lg px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        compact ? 'min-w-max flex-none' : 'w-full',
        active
          ? 'bg-sidebar-accent text-sidebar-foreground'
          : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/80 hover:text-sidebar-foreground',
      )}
    >
      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.6} />
      <span className="text-[13px] font-medium">{group.title}</span>
    </button>
  );
}

function RuntimeStatusBadge({ runtime }: { runtime: { installed?: boolean; skipped?: boolean; resourceAvailable?: boolean } }) {
  if (runtime.skipped) {
    return (
      <span className="rounded-full bg-sidebar-accent px-2.5 py-1 text-xs font-medium text-muted-foreground">
        不适用
      </span>
    );
  }
  if (runtime.installed) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-300">
        <Check className="h-3.5 w-3.5" />
        已安装
      </span>
    );
  }
  if (runtime.resourceAvailable === false) {
    return (
      <span className="rounded-full bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-700 dark:text-rose-300">
        资源缺失
      </span>
    );
  }
  return (
    <span className="rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-300">
      未安装
    </span>
  );
}

function RuntimeRow({
  name,
  runtime,
  enabled,
  busy,
  onEnabledChange,
}: {
  name: string;
  runtime: { installed?: boolean; skipped?: boolean; resourceAvailable?: boolean };
  enabled: boolean;
  busy: boolean;
  onEnabledChange: (enabled: boolean) => void;
}) {
  return (
    <div className="py-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[13px] font-medium text-foreground">{name}</p>
            <RuntimeStatusBadge runtime={runtime} />
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {busy ? <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" /> : null}
          <SettingsToggle
            checked={enabled}
            onCheckedChange={onEnabledChange}
            label={name}
          />
        </div>
      </div>
    </div>
  );
}

function RuntimeSettings({
  settingsDraft,
  updateSetting,
}: {
  settingsDraft: DesktopSettings;
  updateSetting: <K extends keyof DesktopSettings>(key: K, value: DesktopSettings[K]) => void;
}) {
  const [status, setStatus] = React.useState<ManagedRuntimeStatus | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [installingRuntime, setInstallingRuntime] = React.useState<'node' | 'python' | 'git' | null>(null);
  const [notice, setNotice] = React.useState('');
  const [error, setError] = React.useState('');

  const refreshStatus = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setStatus(await window.agentDesktop.getManagedRuntimeStatus());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  React.useEffect(() => {
    if (!status?.installing) return undefined;
    const timer = window.setTimeout(() => {
      void refreshStatus();
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [refreshStatus, status?.installing]);

  const runtimeSettings = {
    node: settingsDraft.managedRuntimes?.node !== false,
    python: settingsDraft.managedRuntimes?.python !== false,
    git: settingsDraft.managedRuntimes?.git !== false,
  };

  const updateRuntimeEnabled = async (name: 'node' | 'python' | 'git', enabled: boolean) => {
    const nextManagedRuntimes = {
      ...runtimeSettings,
      [name]: enabled,
    };
    updateSetting('managedRuntimes', nextManagedRuntimes);
    setNotice('');
    setError('');
    if (!enabled) {
      setNotice(`${name} 已关闭，agent 不会使用该运行环境`);
      return;
    }
    setInstallingRuntime(name);
    try {
      await window.agentDesktop.ensureManagedRuntimes({
        node: name === 'node',
        python: name === 'python',
        git: name === 'git',
      });
      const nextStatus = await window.agentDesktop.getManagedRuntimeStatus();
      setStatus(nextStatus);
      const runtime = nextStatus[name];
      setNotice(runtime.installed || runtime.skipped ? `${name} 已启用` : `${name} 已打开，等待运行环境安装`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setInstallingRuntime(null);
    }
  };

  const node = status?.node ?? {};
  const python = status?.python ?? {};
  const git = status?.git ?? {};

  return (
    <div className="space-y-3">
      <SettingsGroup>
        <div className="grid divide-y divide-sidebar-border sm:grid-cols-2 sm:divide-x sm:divide-y-0 sm:[&>:first-child]:pr-4 sm:[&>:last-child]:pl-4">
          <RuntimeRow
            name="Node.js"
            runtime={node}
            enabled={runtimeSettings.node}
            busy={installingRuntime === 'node' || Boolean(status?.installing)}
            onEnabledChange={(enabled) => void updateRuntimeEnabled('node', enabled)}
          />
          <RuntimeRow
            name="Python"
            runtime={python}
            enabled={runtimeSettings.python}
            busy={installingRuntime === 'python' || Boolean(status?.installing)}
            onEnabledChange={(enabled) => void updateRuntimeEnabled('python', enabled)}
          />
        </div>
        {!git.skipped ? (
          <RuntimeRow
            name="Git Bash"
            runtime={git}
            enabled={runtimeSettings.git}
            busy={installingRuntime === 'git' || Boolean(status?.installing)}
            onEnabledChange={(enabled) => void updateRuntimeEnabled('git', enabled)}
          />
        ) : null}
      </SettingsGroup>

      {notice || error ? (
        <div className={cn(
          'rounded-lg border px-4 py-3 text-xs leading-6',
          error
            ? 'border-rose-200/80 bg-rose-50/90 text-rose-950 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-100'
            : 'border-emerald-200/80 bg-emerald-50/90 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100',
        )}>
          {error || notice}
        </div>
      ) : null}
    </div>
  );
}

export function SettingsView({
  serverAuthentication,
  hostAccount,
  settingsDraft,
  setSettingsDraft,
  settingsNotice,
  autoSaveSettings,
  autoSaveImageSettings,
  themeMode,
  setThemeMode,
  cssThemeId,
  setCssThemeId,
  onToolDisplayModeChange,
  onAppearancePreview,
  onAppearanceCommit,
  apps = [],
  workspace,
  initialSection,
  initialAppSettingId = null,
  onOpenAppManagement,
}: SettingsViewProps) {
  const initialSectionValue = initialSection ?? 'basic-info';
  const mobile = typeof document !== 'undefined' && document.documentElement.classList.contains('moss-mobile');
  const [mobileSettingsList, setMobileSettingsList] = React.useState(mobile && initialSectionValue === 'basic-info' && !initialAppSettingId);
  const [searchQuery, setSearchQuery] = React.useState('');
  const ownAuthentication = useServerAuthentication(setSettingsDraft);
  const authentication = serverAuthentication || ownAuthentication;
  const remoteAuthState = authentication.state;
  const remoteAuthError = authentication.error;
  const web = typeof window !== 'undefined' ? window.mossWeb : undefined;
  const accountMode = getServerAccountMode(web);
  const tunnelMode = accountMode === 'tunnel';
  const accountAuthenticated = isServerAccountSignedIn(accountMode, settingsDraft, hostAccount);
  const [tavilyApiKeyDraft, setTavilyApiKeyDraft] = React.useState('');
  const [braveApiKeyDraft, setBraveApiKeyDraft] = React.useState('');
  const [webSearchAction, setWebSearchAction] = React.useState<'idle' | 'tavily' | 'brave' | 'probe'>('idle');
  const [webSearchError, setWebSearchError] = React.useState('');
  const [availableModels, setAvailableModels] = React.useState<string[]>([]);
  const [modelListState, setModelListState] = React.useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [modelListError, setModelListError] = React.useState('');
  const modelListRequest = React.useRef(0);
  const deferredSearchQuery = React.useDeferredValue(searchQuery.trim().toLowerCase());
  const [activeGroupId, setActiveGroupId] = React.useState<NavigationGroupId>(SECTION_GROUP_IDS[initialSectionValue]);
  const [activeSection, setActiveSection] = React.useState<SectionId>(initialSectionValue);
  const [selectedAppSettingId, setSelectedAppSettingId] = React.useState(initialAppSettingId);
  const [appRefreshKey, setAppRefreshKey] = React.useState(0);
  const appSettingsEntries = React.useMemo(() => getVisibleAppSettingsEntries(apps), [apps]);
  const selectedAppSetting = appSettingsEntries.find(entry => entry.id === selectedAppSettingId);
  const selectedApp = apps.find(app => (app.id || app.name) === selectedAppSetting?.appId);
  const appGroupMatches = 'apps 应用设置'.includes(deferredSearchQuery);
  const visibleAppEntries = deferredSearchQuery && !appGroupMatches ? appSettingsEntries.filter(entry =>
    [entry.appTitle, entry.title, ...entry.keywords].join(' ').toLowerCase().includes(deferredSearchQuery)) : appSettingsEntries;
  const appNavigationItems = groupAppSettingsEntries(visibleAppEntries);
  const selectedAppEntries = appSettingsEntries.filter(entry => entry.appId === selectedAppSetting?.appId);
  const navigationGroups: SettingsNavigationGroup[] = [...SETTINGS_NAVIGATION_GROUPS];
  if (appSettingsEntries.length) navigationGroups.push({
    id: 'apps', title: 'Apps', icon: Blocks,
    keywords: ['apps', '应用设置'], sections: [],
  });
  const mobileNavigationRef = React.useRef<HTMLDivElement | null>(null);
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const pendingNavigationSection = React.useRef<SectionId | null>(null);
  const sectionRefs = React.useRef<Partial<Record<SectionId, HTMLElement | null>>>({
    'basic-info': null,
    model: null,
    conversation: null,
    'web-search': null,
    agents: null,
    tools: null,
    appearance: null,
    'session-tools': null,
    permission: null,
    memory: null,
    storage: null,
    'agent-execution': null,
    'tool-performance': null,
    prompt: null,
    'service-address': null,
  });

  const visibleNavigationGroups = navigationGroups.flatMap((group) => {
    if (!deferredSearchQuery) return [group];
    if (group.id === 'apps') return visibleAppEntries.length ? [group] : [];
    const groupMatches = [group.title, ...group.keywords]
      .join(' ')
      .toLowerCase()
      .includes(deferredSearchQuery);
    const sections = groupMatches
      ? group.sections
      : group.sections.filter((section) => (
          [section.title, ...section.keywords]
            .join(' ')
            .toLowerCase()
            .includes(deferredSearchQuery)
        ));
    return sections.length ? [{ ...group, sections }] : [];
  });
  const activeGroup = navigationGroups.find((group) => group.id === (selectedAppSetting ? 'apps' : activeGroupId))
    ?? SETTINGS_NAVIGATION_GROUPS[0];
  const visibleSections = selectedAppSetting ? [] : deferredSearchQuery
    ? visibleNavigationGroups.flatMap((group) => group.sections)
    : activeGroup.sections;
  const visibleSectionKey = visibleSections.map((section) => section.id).join('|');
  const firstVisibleSectionId = visibleSections[0]?.id;
  const activeSectionVisible = visibleSections.some((section) => section.id === activeSection);
  const modelSectionVisible = visibleSections.some(section => section.id === 'model');
  const localModelUrl = settingsDraft?.url?.trim() || '';
  const localModelApiKey = settingsDraft?.apiKey?.trim() || '';
  const runtimeModel = settingsDraft?.runtimeModel;
  const useLocalModel = settingsDraft?.localModelEnabled === true;
  const managedModel = !useLocalModel && runtimeModel?.managed && accountAuthenticated
    ? runtimeModel : undefined;
  const followsApiCatalog = settingsDraft?.modelListMode !== 'manual';
  const runtimeCatalogModels = runtimeModel?.managed === false && followsApiCatalog &&
    runtimeModel.url?.trim() === localModelUrl && (runtimeModel.apiKey?.trim() || '') === localModelApiKey
    ? runtimeModel.availableModels : undefined;
  const imageDraft = settingsDraft?.image || DEFAULT_IMAGE_SETTINGS;
  const versionLimits = settingsDraft?.workspaceVersionLimits || DEFAULT_WORKSPACE_VERSION_LIMITS;
  const webSearchDraft = {
    ...DEFAULT_WEB_SEARCH_SETTINGS,
    ...(settingsDraft?.webSearch || {}),
  };
  const autoMemoryDraft = {
    ...DEFAULT_AUTO_MEMORY_SETTINGS,
    ...(settingsDraft?.autoMemory || {}),
  };
  const advancedDraft = {
    ...DEFAULT_ADVANCED_SETTINGS,
    ...(settingsDraft?.advanced || {}),
  };
  const toolLoadingDraft = {
    ...DEFAULT_MOSS_TOOL_LOADING,
    ...(settingsDraft?.toolLoading || {}),
  };

  const modelOptions = React.useMemo(() => {
    const values = [
      ...availableModels,
      ...(runtimeCatalogModels || []),
      ...(managedModel?.availableModels || []),
      managedModel?.model || '',
      managedModel?.fastModel || '',
      ...(settingsDraft?.availableModels || []),
      settingsDraft?.model || '',
      settingsDraft?.fastModel || '',
      imageDraft.model || '',
    ];
    return [...new Set(values.map(value => value.trim()).filter(Boolean))];
  }, [availableModels, runtimeCatalogModels, managedModel, imageDraft.model, settingsDraft?.availableModels, settingsDraft?.fastModel, settingsDraft?.model]);

  const sessionModelOptions = React.useMemo(() => {
    const values = [
      settingsDraft?.model || '',
      ...availableModels,
      ...(settingsDraft?.availableModels || []),
      settingsDraft?.fastModel || '',
    ];
    return [...new Set(values.map(value => value.trim()).filter(Boolean))];
  }, [availableModels, settingsDraft?.availableModels, settingsDraft?.fastModel, settingsDraft?.model]);

  const fetchModels = React.useCallback(async (refresh: boolean) => {
    if (!useLocalModel || !localModelUrl) return;
    const request = ++modelListRequest.current;
    setModelListState('loading');
    setModelListError('');
    try {
      const catalog = await window.agentDesktop.listModels({
        url: localModelUrl,
        apiKey: localModelApiKey,
        refresh,
      });
      if (request !== modelListRequest.current) return;
      setAvailableModels(catalog.models || []);
      setModelListState('success');
    } catch (error) {
      if (request !== modelListRequest.current) return;
      setModelListState('error');
      setModelListError(cleanIpcErrorMessage(error));
    }
  }, [localModelApiKey, localModelUrl, useLocalModel]);

  React.useEffect(() => {
    setAvailableModels([]);
    setModelListState('idle');
    setModelListError('');
    return () => { modelListRequest.current += 1; };
  }, [localModelApiKey, localModelUrl, useLocalModel]);

  React.useEffect(() => {
    if (!modelSectionVisible || !useLocalModel || !followsApiCatalog || !localModelUrl) return;
    const timer = window.setTimeout(() => { void fetchModels(false); }, 400);
    return () => window.clearTimeout(timer);
  }, [fetchModels, followsApiCatalog, localModelUrl, modelSectionVisible, useLocalModel]);

  React.useEffect(() => {
    if (initialAppSettingId) return;
    setSelectedAppSettingId(null);
    setActiveSection(initialSectionValue);
    setActiveGroupId(SECTION_GROUP_IDS[initialSectionValue]);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [initialSection, initialSectionValue, initialAppSettingId]);

  React.useEffect(() => {
    setSelectedAppSettingId(initialAppSettingId);
    setSearchQuery('');
  }, [initialAppSettingId]);

  React.useEffect(() => {
    if (selectedAppSettingId && !selectedAppSetting) {
      setSelectedAppSettingId(null);
      setActiveGroupId(appSettingsEntries.length ? 'apps' : 'basic');
      setActiveSection('basic-info');
    }
  }, [selectedAppSettingId, selectedAppSetting, appSettingsEntries.length]);

  React.useEffect(() => {
    if (!activeSectionVisible && firstVisibleSectionId) {
      setActiveSection(firstVisibleSectionId);
      setActiveGroupId(SECTION_GROUP_IDS[firstVisibleSectionId]);
    }
  }, [activeSectionVisible, firstVisibleSectionId]);

  React.useLayoutEffect(() => {
    const targetSection = pendingNavigationSection.current;
    if (deferredSearchQuery || mobileSettingsList || !targetSection) return;
    const section = sectionRefs.current[targetSection];
    if (!section) return;
    pendingNavigationSection.current = null;
    section.scrollIntoView({ block: 'start' });
  }, [deferredSearchQuery, mobileSettingsList, visibleSectionKey]);

  React.useEffect(() => {
    const container = mobileNavigationRef.current;
    if (!container) return;
    const revealSelection = () => {
      if (container.clientWidth) {
        container.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    };
    revealSelection();
    const observer = new ResizeObserver(revealSelection);
    observer.observe(container);
    return () => observer.disconnect();
  }, [selectedAppSetting?.id, activeGroupId]);

  React.useEffect(() => {
    const container = scrollRef.current;
    if (!container || !firstVisibleSectionId) return;

    const updateActive = () => {
      const threshold = container.scrollTop + 108;
      let nextSection = firstVisibleSectionId || 'basic-info';

      const positionedSections = visibleSections
        .map((section) => ({ section, element: sectionRefs.current[section.id] }))
        .filter((entry): entry is { section: SettingsSectionDefinition; element: HTMLElement } => Boolean(entry.element))
        .sort((left, right) => left.element.offsetTop - right.element.offsetTop);

      for (const { section, element } of positionedSections) {
        if (element.offsetTop <= threshold) {
          nextSection = section.id;
        }
      }

      setActiveSection((current) => (current === nextSection ? current : nextSection));
      if (deferredSearchQuery) {
        setActiveGroupId(SECTION_GROUP_IDS[nextSection]);
      }
    };

    const raf = window.requestAnimationFrame(updateActive);
    container.addEventListener('scroll', updateActive, { passive: true });
    window.addEventListener('resize', updateActive);

    return () => {
      window.cancelAnimationFrame(raf);
      container.removeEventListener('scroll', updateActive);
      window.removeEventListener('resize', updateActive);
    };
  }, [
    firstVisibleSectionId,
    deferredSearchQuery,
    visibleSectionKey,
    settingsDraft?.thinkingMode,
    settingsDraft?.autoMemory,
    settingsDraft?.advanced,
  ]);

  const selectNavigationGroup = (group: SettingsNavigationGroup) => {
    const targetSection = group.sections[0]?.id;
    const groupFirstSection = navigationGroups.find((entry) => entry.id === group.id)?.sections[0]?.id;
    pendingNavigationSection.current = targetSection && targetSection !== groupFirstSection ? targetSection : null;
    setSearchQuery('');
    setSelectedAppSettingId(null);
    setActiveGroupId(group.id);
    if (mobile) setMobileSettingsList(false);
    if (targetSection) setActiveSection(targetSection);
    if (!pendingNavigationSection.current) {
      window.requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' }));
    }
  };

  const selectAppSetting = (entry: AppSettingsEntry) => {
    setSelectedAppSettingId(entry.id);
    setActiveGroupId('apps');
    setSearchQuery('');
    if (mobile) setMobileSettingsList(false);
  };

  const selectApp = (item: ReturnType<typeof groupAppSettingsEntries>[number]) => {
    const app = apps.find(app => (app.id || app.name) === item.appId);
    selectAppSetting(item.entries.find(entry => entry.viewId === app?.navigation?.viewId) || item.entries[0]);
  };

  const updateSetting = <K extends keyof DesktopSettings>(key: K, value: DesktopSettings[K]) => {
    setSettingsDraft((current) => (current ? { ...current, [key]: value } : current));
    void autoSaveSettings(key, value);
  };

  const toggleConfiguredModel = (model: string) => {
    const current = new Set(settingsDraft?.availableModels || []);
    if (model === settingsDraft?.model) current.add(model);
    else if (current.has(model)) current.delete(model);
    else current.add(model);
    updateSetting('availableModels', [...current]);
  };

  const selectConfiguredModels = (models: string[]) => {
    updateSetting('availableModels', [...new Set([settingsDraft?.model || '', ...models].filter(Boolean))]);
  };

  const updateToolLoading = (name: string, mode: MossToolLoadingMode) => {
    updateSetting('toolLoading', {
      ...toolLoadingDraft,
      [name]: mode,
    });
  };

  const updateWebSearchMode = (mode: NonNullable<DesktopSettings['webSearch']>['mode']) => {
    setWebSearchError('');
    updateSetting('webSearch', {
      ...webSearchDraft,
      mode,
      tavilyApiKey: '',
      braveApiKey: '',
    });
  };

  const saveWebSearchApiKey = async (provider: 'tavily' | 'brave') => {
    const value = provider === 'tavily'
      ? tavilyApiKeyDraft.trim()
      : braveApiKeyDraft.trim();
    if (!value) return;
    setWebSearchAction(provider);
    setWebSearchError('');
    try {
      const saved = await window.agentDesktop.updateSettings({
        webSearch: provider === 'tavily'
          ? { tavilyApiKey: value }
          : { braveApiKey: value },
      });
      setSettingsDraft(saved);
      if (provider === 'tavily') setTavilyApiKeyDraft('');
      else setBraveApiKeyDraft('');
    } catch (error) {
      setWebSearchError(cleanIpcErrorMessage(error));
    } finally {
      setWebSearchAction('idle');
    }
  };

  const clearWebSearchApiKey = async (provider: 'tavily' | 'brave') => {
    setWebSearchAction(provider);
    setWebSearchError('');
    try {
      const saved = await window.agentDesktop.updateSettings({
        webSearch: provider === 'tavily'
          ? { clearTavilyApiKey: true }
          : { clearBraveApiKey: true },
      });
      setSettingsDraft(saved);
      if (provider === 'tavily') setTavilyApiKeyDraft('');
      else setBraveApiKeyDraft('');
    } catch (error) {
      setWebSearchError(cleanIpcErrorMessage(error));
    } finally {
      setWebSearchAction('idle');
    }
  };

  const probeNativeWebSearch = async () => {
    setWebSearchAction('probe');
    setWebSearchError('');
    try {
      const saved = await window.agentDesktop.probeWebSearch();
      setSettingsDraft(saved);
    } catch (error) {
      setWebSearchError(cleanIpcErrorMessage(error));
    } finally {
      setWebSearchAction('idle');
    }
  };

  const authenticateRemoteServer = () => authentication.open(settingsDraft?.enterpriseAccountServerUrl || '');
  const cancelRemoteServerAuthentication = authentication.cancel;

  const updateImageSettings = (patch: Partial<DesktopSettings['image']>) => {
    const nextImage = {
      ...imageDraft,
      ...patch,
    };
    setSettingsDraft((current) => (current ? { ...current, image: nextImage } : current));
    void autoSaveImageSettings(nextImage);
  };

  const updateAutoMemorySettings = (patch: Partial<NonNullable<DesktopSettings['autoMemory']>>) => {
    updateSetting('autoMemory', {
      ...autoMemoryDraft,
      ...patch,
    });
  };

  const updateAdvancedSettings = (patch: Partial<NonNullable<DesktopSettings['advanced']>>) => {
    updateSetting('advanced', {
      ...advancedDraft,
      ...patch,
    });
  };

  const copyText = (value: string) => {
    if (!value) return;
    void navigator.clipboard.writeText(value);
  };

  const nativeWebSearchStatus = webSearchDraft.nativeCapability?.status || 'unknown';
  const nativeWebSearchStatusLabel = nativeWebSearchStatus === 'supported'
    ? '已检测到当前 endpoint 原生搜索可用'
    : nativeWebSearchStatus === 'compatible'
      ? '已检测到当前 endpoint 原生搜索可用（兼容模式）'
      : nativeWebSearchStatus === 'unsupported'
        ? '当前 endpoint 不支持原生搜索'
        : nativeWebSearchStatus === 'detecting'
          ? '正在检测当前 endpoint'
          : webSearchDraft.nativeCapability?.reasonCode === 'not-detected'
            ? '尚未检测当前 endpoint'
            : '检测结果不确定，可重新检测';
  const activeWebSearchProviderLabel = webSearchDraft.activeProvider === 'tavily'
    ? 'Tavily'
    : webSearchDraft.activeProvider === 'brave'
      ? 'Brave Search'
      : webSearchDraft.activeProvider === 'native'
        ? '当前 endpoint 原生搜索'
        : nativeWebSearchStatus === 'detecting'
          ? '检测中，暂不暴露 WebSearch'
          : '未向模型暴露 WebSearch';

  if (!settingsDraft) {
    return (
      <div className="h-full overflow-auto p-6">
        <Surface className="p-8">
          <p className="text-sm font-medium text-foreground">正在读取设置…</p>
          <p className="mt-2 text-sm leading-7 text-muted-foreground">
            设置文件和当前主题配置加载后会显示完整的设置界面。
          </p>
        </Surface>
      </div>
    );
  }

  return (
    <>
    {!serverAuthentication && <ServerLoginDialog authentication={authentication} />}
    <div className="moss-settings h-full overflow-hidden bg-background text-foreground">
      <div className="flex h-full">
          <aside className="hidden h-full min-h-0 w-[200px] shrink-0 flex-col border-r border-border bg-sidebar/50 lg:flex">
            <div className="shrink-0 p-4 pb-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(event) => { setSearchQuery(event.target.value); setSelectedAppSettingId(null); }}
                  className={cn(FIELD_CLASS_NAME, 'h-9 pl-9')}
                  placeholder="搜索设置"
                />
              </div>
            </div>
            <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-3 pb-4 [scrollbar-gutter:stable]">
              {visibleNavigationGroups.map((group) => {
                const groupActive = group.id === activeGroup.id;
                return (
                  <div key={group.id}>
                  <NavigationGroupButton
                    group={group}
                    active={groupActive}
                    onClick={() => selectNavigationGroup(group)}
                  />
                  {group.id === 'apps' && (groupActive || deferredSearchQuery) && (
                    <div className="ml-4 mt-1 space-y-1 border-l border-sidebar-border pl-2">
                      {appNavigationItems.map(app => <AppSettingsNavigationButton key={app.appId} app={app}
                        active={app.appId === selectedAppSetting?.appId} onClick={() => selectApp(app)} />)}
                    </div>
                  )}
                  </div>
                );
              })}
            </nav>
          </aside>

          <div className="min-w-0 flex-1 overflow-hidden bg-background">
            <div className="flex h-full flex-col">
              {mobile ? (mobileSettingsList ? <div className="moss-mobile-settings-index min-h-0 flex-1 overflow-y-auto px-4 py-3" data-mobile-settings-index>
                <label className="moss-mobile-search flex w-full items-center gap-2 focus-within:ring-2 focus-within:ring-ring">
                  <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <input type="search" value={searchQuery} aria-label="搜索设置" placeholder="搜索设置" className="min-w-0 flex-1 bg-transparent outline-none"
                    onChange={event => setSearchQuery(event.target.value)} />
                </label>
                <nav className="mt-3" aria-label="设置分类">
                  {navigator.userAgent.includes('MossAndroid/') && <a href="/m/android-settings" data-settings-nav="android-server"
                    className="flex min-h-12 items-center gap-2.5 rounded-lg px-3 text-[13px] font-medium focus-visible:ring-2 focus-visible:ring-ring">
                    <Monitor className="size-4 shrink-0" aria-hidden="true" />服务器地址
                  </a>}
                  {visibleNavigationGroups.map(group => <NavigationGroupButton key={group.id} group={group} active={false} onClick={() => selectNavigationGroup(group)} />)}
                </nav>
                {!visibleNavigationGroups.length && <p role="status" className="p-4 text-sm text-muted-foreground">没有找到匹配的设置项</p>}
              </div> : <div className="flex shrink-0 border-b border-border px-3 py-1">
                <Button type="button" variant="ghost" size="sm" className="min-h-10" onClick={() => { setSearchQuery(''); setMobileSettingsList(true); }}>
                  <ChevronLeft aria-hidden="true" />设置分类
                </Button>
              </div>) : <div className="border-b border-border bg-background px-4 py-3 lg:hidden">
                <div className="space-y-3">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={searchQuery}
                      onChange={(event) => { setSearchQuery(event.target.value); setSelectedAppSettingId(null); }}
                      className={cn(FIELD_CLASS_NAME, 'h-9 pl-9')}
                      placeholder="搜索设置"
                    />
                  </div>
                  <div ref={mobileNavigationRef} className="-mx-1 overflow-x-auto pb-1">
                    <div className="flex gap-2 px-1">
                      {visibleNavigationGroups.map((group) => (
                        <NavigationGroupButton
                          key={group.id}
                          group={group}
                          compact
                          active={group.id === activeGroup.id}
                          onClick={() => selectNavigationGroup(group)}
                        />
                      ))}
                    </div>
                  </div>
                  {activeGroup.id === 'apps' && selectedAppSetting && (
                    <div className="flex gap-1 overflow-x-auto pb-1">
                      {appNavigationItems.map(app => <AppSettingsNavigationButton key={app.appId} app={app} compact
                        active={app.appId === selectedAppSetting.appId} onClick={() => selectApp(app)} />)}
                    </div>
                  )}
                </div>
              </div>}

              {!mobileSettingsList && (selectedAppSetting ? <section className="flex min-h-0 flex-1 flex-col" data-selected-app-setting={selectedAppSetting.id}>
                <div data-app-settings-header className="shrink-0 space-y-3 border-b border-sidebar-border px-4 py-3 sm:px-5 lg:px-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 rounded-xl" aria-label="返回 Apps 设置"
                        onClick={() => selectNavigationGroup(activeGroup)}><ChevronLeft aria-hidden="true" className="h-4 w-4" /></Button>
                      <AppIcon icon={selectedAppSetting.appIcon} className="h-8 w-8 rounded-xl" />
                      <h1 className="min-w-0 truncate text-base font-semibold text-foreground" title={selectedAppSetting.appTitle}>{selectedAppSetting.appTitle}</h1>
                    </div>
                    <div className="ml-auto flex flex-wrap items-center gap-2">
                      <AppToolbarActions onRefresh={() => setAppRefreshKey(value => value + 1)} />
                      {onOpenAppManagement && <Button variant="outline" size="sm" className="h-8 shrink-0 rounded-xl text-xs" onClick={() => onOpenAppManagement(selectedAppSetting.appName)}>应用管理</Button>}
                    </div>
                  </div>
                  {selectedAppEntries.length > 1 && <nav className="flex gap-1 overflow-x-auto" aria-label={`${selectedAppSetting.appTitle} 设置页面`}>
                    {selectedAppEntries.map(entry => <button key={entry.id} type="button" data-app-setting={entry.id}
                      aria-current={entry.id === selectedAppSetting.id ? 'page' : undefined} onClick={() => selectAppSetting(entry)}
                      className={cn('shrink-0 rounded-xl px-3 py-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sidebar-ring',
                        entry.id === selectedAppSetting.id ? 'bg-sidebar-accent font-medium text-sidebar-foreground' : 'text-muted-foreground hover:bg-sidebar-accent/80')}>
                      {entry.title}
                    </button>)}
                  </nav>}
                </div>
                <div className="min-h-0 flex-1"><EmbeddedAppView key={`${selectedAppSetting.id}:${selectedAppSetting.version}:${selectedAppSetting.route}:${appRefreshKey}`} appName={selectedAppSetting.appName} app={selectedApp} route={selectedAppSetting.route} compact /></div>
              </section> : <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
                <div className={cn("settings-detail mx-auto max-w-3xl space-y-6 px-5 py-7 pb-16 sm:px-8 lg:px-10", !deferredSearchQuery && visibleSections.length === 1 && "[&_.settings-section-heading]:hidden")}>
                  {(deferredSearchQuery || activeGroup.id !== 'work-modes') && <div>
                    <h1 className="text-xl font-semibold tracking-tight text-foreground">
                      {deferredSearchQuery ? '搜索设置' : activeGroup.title}
                    </h1>
                  </div>}

                  {isWebUI() && activeGroup.id === 'basic' && (window.mossWeb?.managed ? <CloudSnapshots /> : <Surface className="p-4 text-sm">当前 Web Host 未接入 Docker 环境控制器，无法创建环境快照。其他功能可正常使用。</Surface>)}

                  {settingsDraft.settingsParseError ? (
                    <Surface className="border-amber-200/80 bg-amber-50/90 p-4 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                      <div className="flex items-start gap-3">
                        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium">设置文件解析失败</p>
                          <p className="mt-1 text-xs leading-6 opacity-90">{settingsDraft.settingsParseError}</p>
                        </div>
                      </div>
                    </Surface>
                  ) : null}

                  {settingsNotice ? (
                    <Surface className="border-rose-200/80 bg-rose-50/90 p-4 text-rose-950 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-100">
                      <div className="flex items-start gap-3">
                        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium">保存设置时发生错误</p>
                          <p className="mt-1 text-xs leading-6 opacity-90">{settingsNotice}</p>
                        </div>
                      </div>
                    </Surface>
                  ) : null}

                  {visibleSections.length === 0 && visibleAppEntries.length === 0 ? (
                    <Surface className="p-6">
                      <p className="text-sm font-medium text-foreground">没有找到匹配的设置项</p>
                      <p className="mt-2 text-sm leading-7 text-muted-foreground">
                        当前搜索词没有命中任何分组，可以清空搜索后查看全部设置。
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-4 rounded-xl"
                        onClick={() => setSearchQuery('')}
                      >
                        清空搜索
                      </Button>
                    </Surface>
                  ) : null}


                {visibleSections.some(section => section.id === 'work-modes') && <section id="work-modes" ref={element => { sectionRefs.current['work-modes'] = element; }}>
                  <WorkModeManager searchResult={Boolean(deferredSearchQuery)} />
                </section>}
                {visibleSections.some((section) => section.id === 'basic-info') ? (
                  <SettingsSection
                    id="basic-info"
                    title="基本信息"
                    sectionRef={(element) => {
                      sectionRefs.current['basic-info'] = element;
                    }}
                  >
                    {!isWebUI() && <BackgroundUpdateSetting />}
                    <div className="mb-1 text-[13px] font-medium text-muted-foreground">
                      对话
                    </div>
                    <SettingsGroup>
                      <SettingsRow
                        title="用户头像"
                        description="用于对话中的用户消息；未设置时显示默认人形头像。支持常见图片格式，最大 5 MB。"
                        controlClassName="sm:w-auto"
                      >
                        <UserAvatarSetting
                          value={settingsDraft.userAvatar}
                          onChange={(avatar) => autoSaveSettings('userAvatar', avatar)}
                        />
                      </SettingsRow>
                      <SettingsRow
                        title="回复语言"
                        description="同时用于新回复和新生成的会话、项目与全局记忆；已有记忆保持原文。"
                        controlClassName="sm:w-[220px]"
                      >
                        <select
                          className={SELECT_CLASS_NAME}
                          value={settingsDraft.language || 'chinese'}
                          aria-label="回复语言"
                          onChange={(event) => updateSetting('language', event.target.value)}
                        >
                          <option value="chinese">中文</option>
                          <option value="english">English</option>
                          <option value="japanese">日本語</option>
                          <option value="korean">한국어</option>
                          <option value="spanish">Español</option>
                          <option value="french">Français</option>
                          <option value="german">Deutsch</option>
                        </select>
                      </SettingsRow>
                      {!isWebUI() && !mobile && <VoiceInputSettings />}
                      <SettingsRow
                        title="新会话默认权限"
                        description="新建会话会继承此模式，之后可在发送框中单独调整。"
                        inline
                      >
                        <PermissionModeSelector
                          value={settingsDraft.permissionMode ?? DEFAULT_NEW_SESSION_PERMISSION_MODE}
                          onChange={(mode) => updateSetting('permissionMode', mode)}
                          compact={false}
                        />
                      </SettingsRow>
                      <SettingsRow title="自动回顾会话" description="会话空闲满 30 分钟后，在模型缓存仍有效时自动生成简短回顾。" inline>
                        <SettingsToggle checked={settingsDraft.automaticSessionRecap !== false} label="自动回顾会话"
                          onCheckedChange={enabled => updateSetting('automaticSessionRecap', enabled)} />
                      </SettingsRow>
                      {!isWebUI() && <SettingsRow title="共享打开的文件" description="允许本地 Agent 查看本会话已打开的文件名和预览状态。" inline>
                        <SettingsToggle checked={settingsDraft.shareOpenEditors !== false} label="共享打开的文件"
                          onCheckedChange={enabled => updateSetting('shareOpenEditors', enabled)} />
                      </SettingsRow>}
                      {!isWebUI() && <>
                        <SettingsRow title="默认终端" description="系统终端不向 Moss 分享命令记录。"
                          controlClassName="sm:w-[220px]">
                          <select className={SELECT_CLASS_NAME} aria-label="默认终端"
                            value={settingsDraft.terminalHost === 'iterm2' && !/Mac/.test(navigator.platform) ? 'system' : settingsDraft.terminalHost || 'system'}
                            onChange={event => updateSetting('terminalHost', event.target.value as DesktopSettings['terminalHost'])}>
                            <option value="system">系统终端（默认）</option>
                            {/Mac/.test(navigator.platform) && <option value="iterm2">iTerm2</option>}
                            <option value="builtin">Moss 内置终端</option>
                          </select>
                        </SettingsRow>
                        <SettingsRow title="保留 Codex 滚动历史" description="关闭后，新启动的 Codex 使用全屏模式。" inline>
                          <SettingsToggle checked={settingsDraft.codexScrollback !== false} label="保留 Codex 滚动历史"
                            onCheckedChange={enabled => updateSetting('codexScrollback', enabled)} />
                        </SettingsRow>
                      </>}
                      <SettingsRow
                        title="上下文压缩策略"
                        description="主动压缩更稳定；响应式压缩会尽量使用完整上下文，仅在接口返回超限后恢复。"
                        controlClassName="sm:w-[220px]"
                      >
                        <select
                          className={SELECT_CLASS_NAME}
                          value={advancedDraft.moss_context_compaction_strategy ?? DEFAULT_ADVANCED_SETTINGS.moss_context_compaction_strategy}
                          onChange={(event) => updateAdvancedSettings({
                            moss_context_compaction_strategy: event.target.value as 'proactive' | 'reactive',
                          })}
                        >
                          <option value="proactive">主动压缩（推荐）</option>
                          <option value="reactive">超限后压缩</option>
                        </select>
                      </SettingsRow>
                    </SettingsGroup>

                    <div className="mb-1 mt-8 text-[13px] font-medium text-muted-foreground">
                      企业账号与策略
                    </div>
                    {settingsDraft.managedPolicy?.useEnterpriseModel && <p className="my-3 text-sm text-muted-foreground">当前执行使用企业模型。你的个人模型设置会保留，退出企业账号后恢复使用。</p>}
                    <div className="divide-y divide-border">
                      <SettingsGroup>
                        <SettingsRow
                          title="协作邮箱"
                          description="登录后自动开启，由企业管理中指定的电脑接收邮件。"
                          controlClassName="sm:w-[220px]"
                        >
                          <select
                            className={SELECT_CLASS_NAME}
                            value={settingsDraft.agentMail?.sessionMode ?? 'fixed'}
                            aria-label="协作邮箱会话模式"
                            onChange={(event) => updateSetting('agentMail', {
                              ...settingsDraft.agentMail,
                              sessionMode: event.target.value === 'new' ? 'new' : 'fixed',
                            })}
                          >
                            <option value="fixed">按发件人固定会话</option>
                            <option value="new">新会话</option>
                          </select>
                        </SettingsRow>

                        {accountMode === 'web-session' ? (
                          <SettingsRow title="Moss Server 账号">
                            <span className="text-sm [overflow-wrap:anywhere]">
                              {web.account?.userName || web.account?.userEmail} 已登录
                            </span>
                          </SettingsRow>
                        ) : (
                          <>
                            <SettingsRow
                              title="服务器地址"
                              controlClassName="sm:w-[420px]"
                            >
                              <Input
                                className={FIELD_CLASS_NAME}
                                value={settingsDraft.enterpriseAccountServerUrl || ''}
                                disabled={remoteAuthState === 'loading'}
                                onChange={(event) => {
                                  authentication.reset();
                                  updateSetting('enterpriseAccountServerUrl', event.target.value);
                                }}
                                placeholder="https://moss.example.com 或 http://127.0.0.1:43127"
                              />
                            </SettingsRow>

                            <SettingsRow
                              title="OAuth 认证"
                              description={tunnelMode ? '请在运行 FRP 的电脑上完成登录。' : isWebUI() ? (supportsHostFeature('remoteOAuth') ? '在当前浏览器完成授权，凭据保存在云电脑。' : '此 Host 尚未配置公开 HTTPS 登录回调。') : undefined}
                              controlClassName="sm:w-[320px]"
                            >
                              <div className="space-y-2">
                                <div className="flex flex-wrap items-center justify-end gap-3">
                                  <span className="min-w-0 [overflow-wrap:anywhere] text-xs text-muted-foreground">
                                    {accountAuthenticated
                                      ? (hostAccount?.userName || hostAccount?.userEmail || settingsDraft.enterpriseAccountUserName || settingsDraft.enterpriseAccountUserEmail
                                          || '已认证')
                                      : '未认证'}
                                  </span>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    className="h-9 shrink-0 gap-2 rounded-lg px-3"
                                    disabled={!tunnelMode && !supportsHostFeature('remoteOAuth')}
                                    onClick={() => {
                                      if (remoteAuthState === 'loading') {
                                        void cancelRemoteServerAuthentication();
                                      } else {
                                        void authenticateRemoteServer();
                                      }
                                    }}
                                  >
                                    {remoteAuthState === 'loading' ? (
                                      <X className="h-4 w-4" />
                                    ) : remoteAuthState === 'success' ? (
                                      <Check className="h-4 w-4" />
                                    ) : (
                                      <LogIn className="h-4 w-4" />
                                    )}
                                    {remoteAuthState === 'loading'
                                      ? '取消'
                                      : accountAuthenticated
                                        ? '重新认证'
                                        : '开始认证'}
                                  </Button>
                                </div>
                                {remoteAuthError ? (
                                  <p className="text-right text-xs text-destructive">{remoteAuthError}</p>
                                ) : null}
                              </div>
                            </SettingsRow>
                          </>
                        )}
                      </SettingsGroup>
                    </div>

                    <div className="mb-3 mt-6 px-1 text-[13px] font-medium text-muted-foreground">
                      运行环境
                    </div>
                    <RuntimeSettings
                      settingsDraft={settingsDraft}
                      updateSetting={updateSetting}
                    />
                  </SettingsSection>
                ) : null}

                {visibleSections.some((section) => section.id === 'permission') ? (
                  <SettingsSection
                    id="permission"
                    title="权限"
                    sectionRef={(element) => {
                      sectionRefs.current.permission = element;
                    }}
                  >
                    <SettingsGroup>
                      <SettingsRow
                        title="实验性 Bash AST 权限解析"
                        description="使用结构化 Bash 解析器判定子命令、重定向和权限规则；复杂命令可能需要更多确认，新会话生效。"
                        controlClassName="sm:w-[56px]"
                      >
                        <div className="flex justify-start sm:justify-end">
                          <SettingsToggle
                            checked={Boolean(advancedDraft.moss_bash_ast_permissions)}
                            onCheckedChange={(checked) => updateAdvancedSettings({ moss_bash_ast_permissions: checked })}
                            label="实验性 Bash AST 权限解析"
                          />
                        </div>
                      </SettingsRow>

                    </SettingsGroup>
                  </SettingsSection>
                ) : null}

                {visibleSections.some((section) => section.id === 'agent-execution') ? (
                  <SettingsSection
                    id="agent-execution"
                    title="Agent 与执行"
                    sectionRef={(element) => {
                      sectionRefs.current['agent-execution'] = element;
                    }}
                  >
                    <SettingsGroup>
                      <SettingsRow
                        title="最大轮次"
                        controlClassName="sm:w-[112px]"
                      >
                        <Input
                          type="number"
                          min={1}
                          max={10000}
                          className={FIELD_CLASS_NAME}
                          value={settingsDraft.maxTurns ?? 100}
                          onChange={(event) => {
                            const value = Number.parseInt(event.target.value || '1', 10);
                            updateSetting('maxTurns', value);
                          }}
                        />
                      </SettingsRow>
                      <RuntimeLifecycleSettingsRows
                        value={settingsDraft.runtimeLifecycle || DEFAULT_RUNTIME_LIFECYCLE}
                        onChange={(runtimeLifecycle) => updateSetting('runtimeLifecycle', runtimeLifecycle)}
                      />

                      <SettingsRow
                        title="Boss 长任务自动转后台"
                        description="仅在 Boss 模式下，worker 运行超过 120 秒后自动转为后台任务。"
                        controlClassName="sm:w-[56px]"
                      >
                        <div className="flex justify-start sm:justify-end">
                          <SettingsToggle
                            checked={Boolean(advancedDraft.moss_auto_background_agents)}
                            onCheckedChange={(checked) => updateAdvancedSettings({ moss_auto_background_agents: checked })}
                            label="Boss 长任务自动转后台"
                          />
                        </div>
                      </SettingsRow>

                      <SettingsRow
                        title="会话临时工作区"
                        description="为 Agent 和 Coordinator Worker 提供隔离的临时文件目录。"
                        controlClassName="sm:w-[56px]"
                      >
                        <div className="flex justify-start sm:justify-end">
                          <SettingsToggle
                            checked={Boolean(advancedDraft.moss_scratchpad)}
                            onCheckedChange={(checked) => updateAdvancedSettings({ moss_scratchpad: checked })}
                            label="会话临时工作区"
                          />
                        </div>
                      </SettingsRow>

                      <SettingsRow
                        title="Plan 引导访谈"
                        description="Plan Mode 使用分阶段澄清、探索和计划生成流程。"
                        controlClassName="sm:w-[56px]"
                      >
                        <div className="flex justify-start sm:justify-end">
                          <SettingsToggle
                            checked={Boolean(advancedDraft.moss_plan_mode_interview)}
                            onCheckedChange={(checked) => updateAdvancedSettings({ moss_plan_mode_interview: checked })}
                            label="Plan 引导访谈"
                          />
                        </div>
                      </SettingsRow>

                      <SettingsRow
                        title="快速网页搜索"
                        description="使用快速模型并关闭 thinking，降低搜索延迟和成本。"
                        controlClassName="sm:w-[56px]"
                      >
                        <div className="flex justify-start sm:justify-end">
                          <SettingsToggle
                            checked={Boolean(advancedDraft.moss_fast_web_search)}
                            onCheckedChange={(checked) => updateAdvancedSettings({ moss_fast_web_search: checked })}
                            label="快速网页搜索"
                          />
                        </div>
                      </SettingsRow>

                    </SettingsGroup>
                  </SettingsSection>
                ) : null}

                {visibleSections.some((section) => section.id === 'agents') ? (
                  <SettingsSection
                    id="agents"
                    title="Agents"
                    sectionRef={(element) => {
                      sectionRefs.current.agents = element;
                    }}
                  >
                    <SettingsGroup>
                      <SettingsRow
                        title="Agent Teams 智能体团队"
                        description="允许本地 Agent 创建协作团队、共享任务依赖并通过消息协调。新运行时生效。"
                        inline
                      >
                        <SettingsToggle
                          checked={settingsDraft.agentTeamsEnabled === true}
                          disabled={settingsDraft.managedPolicy?.agentTeamsEnabled !== undefined}
                          onCheckedChange={(checked) => updateSetting('agentTeamsEnabled', checked)}
                          label="启用 Agent Teams"
                        />
                      </SettingsRow>
                    </SettingsGroup>
                    <AgentManager workspace={workspace} />
                  </SettingsSection>
                ) : null}



                {visibleSections.some((section) => section.id === 'tool-performance') ? (
                  <SettingsSection
                    id="tool-performance"
                    title="工具与性能"
                    sectionRef={(element) => {
                      sectionRefs.current['tool-performance'] = element;
                    }}
                  >
                    <SettingsGroup>
                      <SettingsRow
                        title="闲置会话优化"
                        description="会话闲置超过 60 分钟后清理较早的工具结果，降低恢复时的上下文开销。"
                        controlClassName="sm:w-[56px]"
                      >
                        <div className="flex justify-start sm:justify-end">
                          <SettingsToggle
                            checked={Boolean(advancedDraft.moss_idle_session_cleanup)}
                            onCheckedChange={(checked) => updateAdvancedSettings({ moss_idle_session_cleanup: checked })}
                            label="闲置会话优化"
                          />
                        </div>
                      </SettingsRow>

                      <SettingsRow
                        title="流式工具执行"
                        description="工具参数生成完成后提前开始执行，减少多工具任务的等待时间。"
                        controlClassName="sm:w-[56px]"
                      >
                        <div className="flex justify-start sm:justify-end">
                          <SettingsToggle
                            checked={Boolean(advancedDraft.moss_streaming_tool_execution)}
                            onCheckedChange={(checked) => updateAdvancedSettings({ moss_streaming_tool_execution: checked })}
                            label="流式工具执行"
                          />
                        </div>
                      </SettingsRow>

                      <SettingsRow
                        title="禁止失败恢复"
                        description="默认关闭，允许模型流式请求失败后尝试非流式恢复。开启后禁用此恢复方式；不影响普通工具调用失败后的继续处理。"
                        controlClassName="sm:w-[56px]"
                      >
                        <div className="flex justify-start sm:justify-end">
                          <SettingsToggle
                            checked={Boolean(advancedDraft.moss_disable_nonstreaming_fallback)}
                            onCheckedChange={(checked) => updateAdvancedSettings({ moss_disable_nonstreaming_fallback: checked })}
                            label="禁止失败恢复"
                          />
                        </div>
                      </SettingsRow>

                      <SettingsRow
                        title="会话调试日志"
                        description="将新会话首轮发送给模型的 skill 提示等诊断信息写入 ~/.moss/logs/moss.log，便于按会话过滤排查。"
                        controlClassName="sm:w-[56px]"
                      >
                        <div className="flex justify-start sm:justify-end">
                          <SettingsToggle
                            checked={Boolean(advancedDraft.moss_session_debug_logging)}
                            onCheckedChange={(checked) => updateAdvancedSettings({ moss_session_debug_logging: checked })}
                            label="会话调试日志"
                          />
                        </div>
                      </SettingsRow>

                      <SettingsRow
                        title="大型工具结果保护"
                        description="单轮工具结果过大时保存到会话目录，仅向模型提供预览和文件路径。"
                        controlClassName="sm:w-[56px]"
                      >
                        <div className="flex justify-start sm:justify-end">
                          <SettingsToggle
                            checked={Boolean(advancedDraft.moss_large_tool_result_protection)}
                            onCheckedChange={(checked) => updateAdvancedSettings({ moss_large_tool_result_protection: checked })}
                            label="大型工具结果保护"
                          />
                        </div>
                      </SettingsRow>

                      <SettingsRow
                        title="单轮工具结果上限"
                        description="一轮中可直接发送给模型的工具结果字符数；超出的较大结果将保存到文件。"
                        controlClassName="sm:w-[160px]"
                      >
                        <Input
                          type="number"
                          min={1}
                          max={10_000_000}
                          step={10_000}
                          disabled={!Boolean(advancedDraft.moss_large_tool_result_protection)}
                          className={FIELD_CLASS_NAME}
                          value={advancedDraft.moss_tool_result_budget_chars ?? DEFAULT_ADVANCED_SETTINGS.moss_tool_result_budget_chars}
                          onChange={(event) => updateAdvancedSettings({
                            moss_tool_result_budget_chars: Number.parseInt(event.target.value || '1', 10),
                          })}
                        />
                      </SettingsRow>

                      <SettingsRow
                        title="MCP 输出 token 上限"
                        description="限制单次 MCP 工具结果发送给模型的 token 数，避免大型响应占满上下文。"
                        controlClassName="sm:w-[160px]"
                      >
                        <Input
                          type="number"
                          min={1}
                          max={1_000_000}
                          step={1_000}
                          className={FIELD_CLASS_NAME}
                          value={advancedDraft.moss_mcp_output_token_limit ?? DEFAULT_ADVANCED_SETTINGS.moss_mcp_output_token_limit}
                          onChange={(event) => updateAdvancedSettings({
                            moss_mcp_output_token_limit: Number.parseInt(event.target.value || '1', 10),
                          })}
                        />
                      </SettingsRow>

                      <SettingsRow
                        title="Read 文件大小上限"
                        description="Read 工具可直接读取的完整文件大小上限，单位为字节；超过后需按范围读取。"
                        controlClassName="sm:w-[160px]"
                      >
                        <Input
                          type="number"
                          min={1}
                          max={1_000_000_000}
                          step={65_536}
                          className={FIELD_CLASS_NAME}
                          value={advancedDraft.moss_file_read_max_size_bytes ?? DEFAULT_ADVANCED_SETTINGS.moss_file_read_max_size_bytes}
                          onChange={(event) => updateAdvancedSettings({
                            moss_file_read_max_size_bytes: Number.parseInt(event.target.value || '1', 10),
                          })}
                        />
                      </SettingsRow>

                      <SettingsRow
                        title="Read 输出 token 上限"
                        description="限制 Read 工具单次返回的内容 token 数，避免读取大文件占满上下文。"
                        controlClassName="sm:w-[160px]"
                      >
                        <Input
                          type="number"
                          min={1}
                          max={1_000_000}
                          step={1_000}
                          className={FIELD_CLASS_NAME}
                          value={advancedDraft.moss_file_read_max_tokens ?? DEFAULT_ADVANCED_SETTINGS.moss_file_read_max_tokens}
                          onChange={(event) => updateAdvancedSettings({
                            moss_file_read_max_tokens: Number.parseInt(event.target.value || '1', 10),
                          })}
                        />
                      </SettingsRow>
                    </SettingsGroup>
                  </SettingsSection>
                ) : null}

                {visibleSections.some((section) => section.id === 'memory') ? (
                  <SettingsSection
                    id="memory"
                    title="记忆"
                    sectionRef={(element) => {
                      sectionRefs.current.memory = element;
                    }}
                  >
                    <div className="mb-3 px-1 text-[13px] font-medium text-muted-foreground">
                      调优参数
                    </div>
                    <SettingsGroup>
                      <SettingsRow
                        title="历史上下文搜索"
                        description="允许 Agent 在需要时搜索长期记忆和当前会话的历史记录。"
                        controlClassName="sm:w-[56px]"
                      >
                        <div className="flex justify-start sm:justify-end">
                          <SettingsToggle
                            checked={Boolean(autoMemoryDraft.pastContextSearchEnabled)}
                            onCheckedChange={(checked) => updateAutoMemorySettings({ pastContextSearchEnabled: checked })}
                            label="历史上下文搜索"
                          />
                        </div>
                      </SettingsRow>

                      <SettingsRow
                        title="从纠正中学习"
                        description="拒绝或取消工具操作后，提醒 Agent 识别后续纠正和偏好并考虑写入长期记忆。"
                        controlClassName="sm:w-[56px]"
                      >
                        <div className="flex justify-start sm:justify-end">
                          <SettingsToggle
                            checked={Boolean(advancedDraft.moss_memory_learn_from_corrections)}
                            onCheckedChange={(checked) => updateAdvancedSettings({ moss_memory_learn_from_corrections: checked })}
                            label="从纠正中学习"
                          />
                        </div>
                      </SettingsRow>
                    </SettingsGroup>

                    <div className="mb-3 mt-6 px-1 text-[13px] font-medium text-muted-foreground">
                      长期记忆
                    </div>
                    <SettingsGroup>
                      <SettingsRow
                        title="长期记忆"
                        description="在本地或用户 profile 中保存可跨会话使用的记忆。"
                        controlClassName="sm:w-[56px]"
                      >
                        <div className="flex justify-start sm:justify-end">
                          <SettingsToggle
                            checked={Boolean(autoMemoryDraft.enabled)}
                            onCheckedChange={(checked) => updateAutoMemorySettings({ enabled: checked })}
                            label="长期记忆"
                          />
                        </div>
                      </SettingsRow>

                      <SettingsRow
                        title="自动提取"
                        description="定期从新增对话中提取跨项目仍有价值的长期信息。"
                        controlClassName="sm:w-[56px]"
                      >
                        <div className="flex justify-start sm:justify-end">
                          <SettingsToggle
                            checked={Boolean(autoMemoryDraft.extractionEnabled)}
                            onCheckedChange={(checked) => updateAutoMemorySettings({ extractionEnabled: checked })}
                            label="自动提取长期记忆"
                          />
                        </div>
                      </SettingsRow>

                      <SettingsRow
                        title="自动提取间隔"
                        description="推荐 5 轮；1 表示每轮检查，数值越大越克制。"
                        controlClassName="sm:w-[160px]"
                      >
                        <div className="flex items-center justify-end gap-2">
                          <Input
                            type="number"
                            min={1}
                            max={10000}
                            className={FIELD_CLASS_NAME}
                            value={autoMemoryDraft.extractionIntervalTurns ?? DEFAULT_AUTO_MEMORY_SETTINGS.extractionIntervalTurns}
                            disabled={!autoMemoryDraft.extractionEnabled}
                            aria-label="自动提取间隔"
                            onChange={(event) => updateAutoMemorySettings({
                              extractionIntervalTurns: Number.parseInt(event.target.value || '1', 10),
                            })}
                          />
                          <span className="shrink-0 text-xs text-muted-foreground">轮</span>
                        </div>
                      </SettingsRow>
                    </SettingsGroup>

                    <div className="mb-3 mt-6 px-1 text-[13px] font-medium text-muted-foreground">
                      Dream 整理
                    </div>
                    <SettingsGroup>
                      <SettingsRow
                        title="自动整理长期记忆"
                        description="达到时间和会话门槛后，在后台合并、修正和精简长期记忆。"
                        controlClassName="sm:w-[56px]"
                      >
                        <div className="flex justify-start sm:justify-end">
                          <SettingsToggle
                            checked={Boolean(autoMemoryDraft.dreamEnabled)}
                            onCheckedChange={(checked) => updateAutoMemorySettings({ dreamEnabled: checked })}
                            label="自动整理长期记忆"
                          />
                        </div>
                      </SettingsRow>

                      <SettingsRow
                        title="Dream 最短间隔"
                        description="两次后台整理之间至少间隔的小时数。"
                        controlClassName="sm:w-[160px]"
                      >
                        <Input
                          type="number"
                          min={0.1}
                          max={8760}
                          step={0.5}
                          className={FIELD_CLASS_NAME}
                          value={autoMemoryDraft.dreamMinHours ?? DEFAULT_AUTO_MEMORY_SETTINGS.dreamMinHours}
                          onChange={(event) => updateAutoMemorySettings({
                            dreamMinHours: Number(event.target.value || '0.1'),
                          })}
                        />
                      </SettingsRow>

                      <SettingsRow
                        title="Dream 最少会话数"
                        description="上次整理后至少有多少个其他会话活跃，才允许再次整理。"
                        controlClassName="sm:w-[160px]"
                      >
                        <Input
                          type="number"
                          min={1}
                          max={100000}
                          className={FIELD_CLASS_NAME}
                          value={autoMemoryDraft.dreamMinSessions ?? DEFAULT_AUTO_MEMORY_SETTINGS.dreamMinSessions}
                          onChange={(event) => updateAutoMemorySettings({
                            dreamMinSessions: Number.parseInt(event.target.value || '1', 10),
                          })}
                        />
                      </SettingsRow>

                      <SettingsRow
                        title="手动整理长期记忆"
                        description="立即整理本机共享的长期记忆，不受自动整理开关、时间间隔或会话数限制。"
                        stacked
                      >
                        <MemoryDreamControl enabled={Boolean(autoMemoryDraft.enabled)} />
                      </SettingsRow>
                    </SettingsGroup>
                  </SettingsSection>
                ) : null}

                {visibleSections.some((section) => section.id === 'tools') ? (
                  <section
                    id="tools"
                    ref={(element) => {
                      sectionRefs.current.tools = element;
                    }}
                    className="scroll-mt-6"
                  >
                    <div className="mb-3 px-1">
                      <h3 className="text-[15px] font-semibold text-foreground">Moss 内置工具</h3>
                      <p className="mt-1 text-sm leading-6 text-muted-foreground">常驻工具会在每次请求中提供完整参数；按需工具只公布名称，首次命中时会按分组一起加载。</p>
                    </div>
                    <ToolLoadingSettingsTable
                      value={toolLoadingDraft}
                      onChange={updateToolLoading}
                    />
                    <div className="mb-3 mt-8 px-1">
                      <h3 className="text-[15px] font-semibold text-foreground">App 提供的工具</h3>
                      <p className="mt-1 text-sm leading-6 text-muted-foreground">工具范围由 App 统一声明，默认需在会话中选择。选中的 App 或子服务工具常驻；未选中的全局工具按需加载。</p>
                    </div>
                    <AppToolSettingsTable apps={apps} />
                  </section>
                ) : null}

                {visibleSections.some((section) => section.id === 'service-address') ? (
                  <SettingsSection
                    id="service-address"
                    title="服务地址"
                    sectionRef={(element) => {
                      sectionRefs.current['service-address'] = element;
                    }}
                  >
                    <SettingsGroup>
                      <SettingsRow
                        title="SkillHub"
                        description="技能服务 API 地址"
                        controlClassName="sm:w-[360px]"
                      >
                        <Input
                          className={FIELD_CLASS_NAME}
                          value={settingsDraft.skillHub?.apiBaseUrl || 'https://api.skillhub.cn'}
                          onChange={(event) => {
                            updateSetting('skillHub', {
                              ...(settingsDraft.skillHub || {}),
                              apiBaseUrl: event.target.value,
                            });
                          }}
                          placeholder="https://api.skillhub.cn"
                        />
                      </SettingsRow>
                      <SettingsRow
                        title="专家中心"
                        description="专家资源服务地址"
                        controlClassName="sm:w-[360px]"
                      >
                        <Input
                          className={FIELD_CLASS_NAME}
                          value={settingsDraft.expertHub?.baseUrl || 'https://acc-1258344699.cos.accelerate.myqcloud.com/workbuddy/expert-marketplace'}
                          onChange={(event) => {
                            updateSetting('expertHub', {
                              ...(settingsDraft.expertHub || {}),
                              baseUrl: event.target.value,
                            });
                          }}
                          placeholder="https://acc-1258344699.cos.accelerate.myqcloud.com/workbuddy/expert-marketplace"
                        />
                      </SettingsRow>
                    </SettingsGroup>
                  </SettingsSection>
                ) : null}

                {visibleSections.some((section) => section.id === 'model') ? (
                  <SettingsSection
                    id="model"
                    title="模型"
                    sectionRef={(element) => {
                      sectionRefs.current.model = element;
                    }}
                  >
                    <SettingsGroup>
                      <SettingsRow
                        title="使用本地模型配置"
                        inline
                        description={useLocalModel || managedModel?.model
                          ? '关闭后使用 Moss Server 提供的文本模型。本地配置会保留。'
                          : 'Moss Server 暂未提供可用的文本模型。'}
                      >
                        <SettingsToggle checked={useLocalModel} label="使用本地模型配置"
                          onCheckedChange={enabled => updateSetting('localModelEnabled', enabled)} />
                      </SettingsRow>
                      <SettingsRow
                        title="API URL"
                        controlClassName="sm:w-[380px]"
                      >
                        <Input
                          className={FIELD_CLASS_NAME}
                          disabled={!useLocalModel}
                          value={settingsDraft.url || ''}
                          onChange={(event) => updateSetting('url', event.target.value)}
                          placeholder="https://model.example.com"
                        />
                      </SettingsRow>

                      <SettingsRow
                        title="API Key"
                        controlClassName="sm:w-[380px]"
                      >
                        <div className="flex w-full gap-2">
                          <Input
                            type="password"
                            className={cn(FIELD_CLASS_NAME, 'font-mono text-xs')}
                            disabled={!useLocalModel}
                            value={settingsDraft.apiKey || ''}
                            onChange={(event) => updateSetting('apiKey', event.target.value)}
                            placeholder="your-model-api-key"
                          />
                          {settingsDraft.apiKey ? (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-9 rounded-xl border-black/10 bg-white/90 px-3 dark:border-white/10 dark:bg-background/75"
                              onClick={() => copyText(settingsDraft.apiKey || '')}
                            >
                              复制
                            </Button>
                          ) : null}
                        </div>
                      </SettingsRow>

                      <SettingsRow
                        title="模型列表来源"
                        description={!useLocalModel ? '可切换模型由服务器下发。' : '自动跟随 API 的可用模型，或手动选择会话模型。'}
                        controlClassName="sm:w-auto"
                      >
                        {!useLocalModel ? (
                          <span className="text-sm text-muted-foreground">跟随 Moss Server</span>
                        ) : (
                          <fieldset aria-label="模型列表来源" className="inline-flex flex-wrap gap-0.5 rounded-lg border border-border/70 bg-muted/35 p-0.5">
                            <label className="relative">
                              <input type="radio" name="model-list-mode" className="peer absolute inset-0 size-full cursor-pointer opacity-0"
                                checked={followsApiCatalog} onChange={() => updateSetting('modelListMode', 'auto')} />
                              <span className={MODEL_LIST_OPTION_CLASS_NAME}>自动跟随 API</span>
                            </label>
                            <label className="relative">
                              <input type="radio" name="model-list-mode" className="peer absolute inset-0 size-full cursor-pointer opacity-0"
                                checked={!followsApiCatalog} onChange={() => updateSetting('modelListMode', 'manual')} />
                              <span className={MODEL_LIST_OPTION_CLASS_NAME}>手动筛选</span>
                            </label>
                          </fieldset>
                        )}
                      </SettingsRow>

                      {useLocalModel && <SettingsRow title="模型列表" controlClassName="sm:w-[380px]">
                        <div className="flex w-full flex-col items-start gap-2 sm:items-end">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={!localModelUrl || modelListState === 'loading'}
                            onClick={() => void fetchModels(true)}
                          >
                            <RefreshCw className={cn('mr-2 size-4', modelListState === 'loading' && 'animate-spin')} />
                            {modelListState === 'loading' ? '获取中…' : '获取模型列表'}
                          </Button>
                          {modelListState === 'success' ? (
                            <span className="text-xs text-muted-foreground">已获取 {availableModels.length} 个模型</span>
                          ) : null}
                          {modelListState === 'error' ? (
                            <span role="alert" className="text-xs text-destructive">{modelListError}</span>
                          ) : null}
                        </div>
                      </SettingsRow>}

                      {useLocalModel && !followsApiCatalog && <SettingsRow
                        title="允许切换的模型"
                        description="勾选可在会话中切换的模型。默认模型始终可用。"
                        stacked
                      >
                        <div className="w-full rounded-xl border border-border/60 bg-muted/15 p-3">
                          {sessionModelOptions.length ? (
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-end gap-2">
                                <Button size="sm" variant="outline" onClick={() => selectConfiguredModels(sessionModelOptions)}>全选</Button>
                                <Button size="sm" variant="outline" onClick={() => selectConfiguredModels(sessionModelOptions.filter(model => !settingsDraft.availableModels?.includes(model)))}>反选</Button>
                              </div>
                              <div className="grid max-h-56 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                                {sessionModelOptions.map(model => {
                                  const checked = (settingsDraft.availableModels || []).includes(model);
                                  const isDefault = model === settingsDraft.model;
                                  return (
                                    <label key={model} className="flex min-w-0 items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-muted/50">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        disabled={isDefault}
                                        onChange={() => toggleConfiguredModel(model)}
                                        className="size-4 accent-primary"
                                      />
                                      <span className="min-w-0 flex-1 truncate font-mono text-xs" title={model}>{model}</span>
                                      {isDefault ? <span className="shrink-0 text-[10px] text-muted-foreground">默认</span> : null}
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          ) : (
                            <p className="text-xs text-muted-foreground">请先点击上面的“获取模型列表”。</p>
                          )}
                        </div>
                      </SettingsRow>}

                      <SettingsRow
                        title="默认模型"
                        controlClassName="sm:w-[280px]"
                      >
                        <select
                          className={SELECT_CLASS_NAME}
                          value={(useLocalModel ? settingsDraft.model : managedModel?.model) || ''}
                          aria-label="默认模型"
                          disabled={!useLocalModel}
                          onChange={(event) => updateSetting('model', event.target.value)}
                        >
                          <option value="">请选择模型</option>
                          {modelOptions.map(model => <option key={model} value={model}>{model}</option>)}
                        </select>
                      </SettingsRow>

                      <SettingsRow
                        title="快速模型"
                        description="用于检索、网页提取、摘要等轻量任务；留空时使用主模型。"
                        controlClassName="sm:w-[280px]"
                      >
                        <select
                          className={SELECT_CLASS_NAME}
                          value={(useLocalModel ? settingsDraft.fastModel : managedModel?.fastModel) || ''}
                          aria-label="快速模型"
                          disabled={!useLocalModel}
                          onChange={(event) => updateSetting('fastModel', event.target.value)}
                        >
                          <option value="">留空，使用默认模型</option>
                          {modelOptions.map(model => <option key={model} value={model}>{model}</option>)}
                        </select>
                      </SettingsRow>

                      <SettingsRow
                        title="图片模型"
                        controlClassName="sm:w-[280px]"
                      >
                        <select
                          className={SELECT_CLASS_NAME}
                          value={imageDraft.model || ''}
                          onChange={(event) => updateImageSettings({ model: event.target.value })}
                          aria-label="图片模型名称"
                        >
                          <option value="">请选择模型</option>
                          {modelOptions.map(model => <option key={model} value={model}>{model}</option>)}
                        </select>
                      </SettingsRow>

                      <SettingsRow
                        title="测试模型"
                        description="用当前模型和思考设置发送一条简短请求。"
                        controlClassName="sm:w-[380px]"
                      >
                        <ModelConnectionTest settings={useLocalModel ? settingsDraft : {
                          ...settingsDraft, model: managedModel?.model || '', url: managedModel?.url || '', apiKey: managedModel?.apiKey || '',
                        }} />
                      </SettingsRow>
                    </SettingsGroup>
                  </SettingsSection>
                ) : null}

                {visibleSections.some((section) => section.id === 'conversation') ? (
                  <SettingsSection
                    id="conversation"
                    title="会话"
                    sectionRef={(element) => {
                      sectionRefs.current.conversation = element;
                    }}
                  >
                    <SettingsGroup>
                      <SettingsRow
                        title="思考模式"
                        description="关闭思考需模型接口支持。"
                        controlClassName="sm:w-[220px]"
                      >
                        <select
                          aria-label="思考模式"
                          className={SELECT_CLASS_NAME}
                          value={settingsDraft.thinkingMode || 'auto'}
                          onChange={(event) => {
                            updateSetting('thinkingMode', event.target.value as DesktopSettings['thinkingMode']);
                          }}
                        >
                          <option value="auto">模型默认</option>
                          <option value="adaptive">自适应思考</option>
                          <option value="enabled">开启思考（指定预算）</option>
                          <option value="disabled">关闭思考</option>
                        </select>
                      </SettingsRow>

                      <SettingsRow
                        title="上下文上限"
                        description="适用于所有会话模型。模型容量较小时，按已知模型容量计算。"
                        controlClassName="sm:w-[220px]"
                      >
                        <select
                          aria-label="上下文上限"
                          className={SELECT_CLASS_NAME}
                          value={settingsDraft.contextWindowLimit ?? DEFAULT_DECLARED_CONTEXT_WINDOW}
                          onChange={(event) => updateSetting('contextWindowLimit', Number(event.target.value))}
                        >
                          {DECLARED_CONTEXT_WINDOW_CHOICES.map(limit => (
                            <option key={limit} value={limit}>{limit === 1_000_000 ? '1M' : `${limit / 1_000}k`}</option>
                          ))}
                        </select>
                      </SettingsRow>

                      {settingsDraft.thinkingMode === 'enabled' ? (
                        <SettingsRow
                          title="思考预算（Tokens）"
                          description="只在强制开启思考模式时显示。"
                          controlClassName="sm:w-[180px]"
                        >
                          <Input
                            type="number"
                            min={1024}
                            max={128000}
                            className={FIELD_CLASS_NAME}
                            value={settingsDraft.thinkingBudgetTokens ?? 16000}
                            onChange={(event) => {
                              const value = Number.parseInt(event.target.value || '1024', 10);
                              updateSetting('thinkingBudgetTokens', value);
                            }}
                            placeholder="thinking budget tokens"
                          />
                        </SettingsRow>
                      ) : null}
                    </SettingsGroup>
                  </SettingsSection>
                ) : null}

                {visibleSections.some((section) => section.id === 'web-search') ? (
                  <SettingsSection
                    id="web-search"
                    title="网页搜索"
                    sectionRef={(element) => {
                      sectionRefs.current['web-search'] = element;
                    }}
                  >
                    <SettingsGroup>
                      <SettingsRow
                        title="搜索方式"
                        description={`当前生效：${activeWebSearchProviderLabel}`}
                        controlClassName="sm:w-[260px]"
                      >
                        <select
                          className={SELECT_CLASS_NAME}
                          value={webSearchDraft.mode}
                          aria-label="网页搜索方式"
                          onChange={(event) => updateWebSearchMode(
                            event.target.value as NonNullable<DesktopSettings['webSearch']>['mode'],
                          )}
                        >
                          <option value="auto">自动（Tavily → Brave → 原生）</option>
                          <option value="tavily">仅 Tavily</option>
                          <option value="brave">仅 Brave Search</option>
                          <option value="native">仅 endpoint 原生搜索</option>
                          <option value="disabled">禁用</option>
                        </select>
                      </SettingsRow>

                      <SettingsRow
                        title="Tavily API Key"
                        description={webSearchDraft.tavilyConfigured ? '已安全保存' : '未配置'}
                        controlClassName="sm:w-[420px]"
                      >
                        <div className="flex w-full items-center gap-2">
                          <Input
                            type="password"
                            className={cn(FIELD_CLASS_NAME, 'min-w-0 flex-1 font-mono text-xs')}
                            value={tavilyApiKeyDraft}
                            aria-label="Tavily API Key"
                            onChange={(event) => setTavilyApiKeyDraft(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') void saveWebSearchApiKey('tavily');
                            }}
                            placeholder={webSearchDraft.tavilyConfigured ? '输入新密钥以替换' : 'tvly-...'}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            className="h-9 w-9 shrink-0 rounded-xl p-0"
                            disabled={!tavilyApiKeyDraft.trim() || webSearchAction !== 'idle'}
                            onClick={() => void saveWebSearchApiKey('tavily')}
                            title="保存 Tavily API Key"
                            aria-label="保存 Tavily API Key"
                          >
                            <Save className="h-4 w-4" />
                          </Button>
                          {webSearchDraft.tavilyConfigured ? (
                            <Button
                              type="button"
                              variant="outline"
                              className="h-9 w-9 shrink-0 rounded-xl p-0"
                              disabled={webSearchAction !== 'idle'}
                              onClick={() => void clearWebSearchApiKey('tavily')}
                              title="删除 Tavily API Key"
                              aria-label="删除 Tavily API Key"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          ) : null}
                        </div>
                      </SettingsRow>

                      <SettingsRow
                        title="Brave Search API Key"
                        description={webSearchDraft.braveConfigured ? '已安全保存' : '未配置'}
                        controlClassName="sm:w-[420px]"
                      >
                        <div className="flex w-full items-center gap-2">
                          <Input
                            type="password"
                            className={cn(FIELD_CLASS_NAME, 'min-w-0 flex-1 font-mono text-xs')}
                            value={braveApiKeyDraft}
                            aria-label="Brave Search API Key"
                            onChange={(event) => setBraveApiKeyDraft(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') void saveWebSearchApiKey('brave');
                            }}
                            placeholder={webSearchDraft.braveConfigured ? '输入新密钥以替换' : 'BSA...'}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            className="h-9 w-9 shrink-0 rounded-xl p-0"
                            disabled={!braveApiKeyDraft.trim() || webSearchAction !== 'idle'}
                            onClick={() => void saveWebSearchApiKey('brave')}
                            title="保存 Brave Search API Key"
                            aria-label="保存 Brave Search API Key"
                          >
                            <Save className="h-4 w-4" />
                          </Button>
                          {webSearchDraft.braveConfigured ? (
                            <Button
                              type="button"
                              variant="outline"
                              className="h-9 w-9 shrink-0 rounded-xl p-0"
                              disabled={webSearchAction !== 'idle'}
                              onClick={() => void clearWebSearchApiKey('brave')}
                              title="删除 Brave Search API Key"
                              aria-label="删除 Brave Search API Key"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          ) : null}
                        </div>
                      </SettingsRow>

                      <SettingsRow
                        title="Endpoint 原生搜索"
                        description={nativeWebSearchStatusLabel}
                        controlClassName="sm:w-[120px]"
                      >
                        <div className="flex justify-start sm:justify-end">
                          <Button
                            type="button"
                            variant="outline"
                            className="h-9 w-9 rounded-xl p-0"
                            disabled={webSearchAction !== 'idle' || nativeWebSearchStatus === 'detecting'}
                            onClick={() => void probeNativeWebSearch()}
                            title="重新检测原生搜索"
                            aria-label="重新检测原生搜索"
                          >
                            <RefreshCw className={cn(
                              'h-4 w-4',
                              (webSearchAction === 'probe' || nativeWebSearchStatus === 'detecting') && 'animate-spin',
                            )} />
                          </Button>
                        </div>
                      </SettingsRow>
                    </SettingsGroup>
                    {webSearchError ? (
                      <p className="mt-3 px-1 text-xs text-destructive">{webSearchError}</p>
                    ) : null}
                  </SettingsSection>
                ) : null}

                {visibleSections.some(section => section.id === 'diagnostics') && <SettingsSection id="diagnostics" title="卡顿诊断"
                  sectionRef={element => { sectionRefs.current.diagnostics = element; }}><StallSetting /></SettingsSection>}

                {visibleSections.some((section) => section.id === 'prompt') ? (
                  <SettingsSection
                    id="prompt"
                    title="系统提示"
                    sectionRef={(element) => {
                      sectionRefs.current.prompt = element;
                    }}
                  >
                    <p className="mb-3 text-xs leading-5 text-muted-foreground">在默认提示后追加指令，应用到新的对话请求。</p>
                        <Textarea aria-label="追加系统提示"
                          className="min-h-[140px] rounded-lg border-input bg-background text-[13px] shadow-none"
                          value={settingsDraft.appendSystemPrompt || ''}
                          onChange={(event) => updateSetting('appendSystemPrompt', event.target.value)}
                          placeholder="例如：默认使用中文回复；修改代码前先解释关键影响；避免自动删除用户未要求的文件。"
                        />
                    <SettingsGroup className="mt-3">
                      <SettingsRow
                        title="发送请求归因信息"
                        description="在系统提示中附带版本、入口和 workload 信息；关闭可提高自定义接口兼容性。"
                        controlClassName="sm:w-[56px]"
                      >
                        <div className="flex justify-start sm:justify-end">
                          <SettingsToggle
                            checked={Boolean(advancedDraft.moss_request_attribution_enabled)}
                            onCheckedChange={(checked) => updateAdvancedSettings({ moss_request_attribution_enabled: checked })}
                            label="发送请求归因信息"
                          />
                        </div>
                      </SettingsRow>
                    </SettingsGroup>
                  </SettingsSection>
                ) : null}



                {visibleSections.some(section => section.id === 'storage') && (
                  <SettingsSection id="storage" title="存储" sectionRef={element => { sectionRefs.current.storage = element; }}>
                    <h3 className="text-sm font-medium">工作区版本</h3>
                    <SettingsGroup>
                      <SettingsRow title="文件数量上限" description={`默认 ${DEFAULT_WORKSPACE_VERSION_LIMITS.maxFiles.toLocaleString('zh-CN')} 个文件。`} controlClassName="sm:w-[160px]">
                        <IntegerSettingInput label="文件数量上限" value={versionLimits.maxFiles} maximum={Number.MAX_SAFE_INTEGER}
                          onCommit={maxFiles => updateSetting('workspaceVersionLimits', { ...versionLimits, maxFiles })} />
                      </SettingsRow>
                      <SettingsRow title="总大小上限（MB）" description={`默认 ${DEFAULT_WORKSPACE_VERSION_LIMITS.maxTotalMB} MB，仅统计纳入版本管理的文件。`} controlClassName="sm:w-[160px]">
                        <IntegerSettingInput label="总大小上限（MB）" value={versionLimits.maxTotalMB} maximum={Math.floor(Number.MAX_SAFE_INTEGER / (1024 * 1024))}
                          onCommit={maxTotalMB => updateSetting('workspaceVersionLimits', { ...versionLimits, maxTotalMB })} />
                      </SettingsRow>
                    </SettingsGroup>
                    <StorageSettings />
                  </SettingsSection>
                )}

                {visibleSections.some((section) => section.id === 'appearance') ? (
                  <SettingsSection
                    id="appearance"
                    title={deferredSearchQuery ? '外观' : undefined}
                    sectionRef={(element) => {
                      sectionRefs.current.appearance = element;
                    }}
                  >
                    <AppearanceSettings value={settingsDraft.appearance} onPreview={onAppearancePreview} onCommit={onAppearanceCommit} />
                    <h2 className="mb-1 mt-7 text-xs font-medium text-muted-foreground">聊天显示</h2>
                    <SettingsGroup>
                      <SettingsRow
                        title="聊天显示"
                        stacked
                      >
                        <div className="grid gap-5 sm:grid-cols-3">
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-3 text-xs">
                              <span className="font-medium text-foreground">字体大小</span>
                              <span className="tabular-nums text-muted-foreground">{settingsDraft.appearance.chatFontSize ?? 14} px</span>
                            </div>
                            <Slider
                              min={12}
                              max={18}
                              step={1}
                              value={[settingsDraft.appearance.chatFontSize ?? 14]}
                              onValueChange={([value]) => onAppearancePreview({ chatFontSize: value ?? 14 })}
                              onValueCommit={([value]) => onAppearanceCommit({ chatFontSize: value ?? 14 })}
                              aria-label="聊天字体大小"
                            />
                          </div>
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-3 text-xs">
                              <span className="font-medium text-foreground">行间距</span>
                              <span className="tabular-nums text-muted-foreground">{(settingsDraft.appearance.chatLineHeight ?? 1.55).toFixed(2)}</span>
                            </div>
                            <Slider
                              min={1.3}
                              max={2}
                              step={0.05}
                              value={[settingsDraft.appearance.chatLineHeight ?? 1.55]}
                              onValueChange={([value]) => onAppearancePreview({ chatLineHeight: value ?? 1.55 })}
                              onValueCommit={([value]) => onAppearanceCommit({ chatLineHeight: value ?? 1.55 })}
                              aria-label="聊天行间距"
                            />
                          </div>
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-3 text-xs">
                              <span className="font-medium text-foreground">消息间距</span>
                              <span className="tabular-nums text-muted-foreground">{settingsDraft.appearance.chatMessageSpacing ?? 10} px</span>
                            </div>
                            <Slider
                              min={4}
                              max={24}
                              step={1}
                              value={[settingsDraft.appearance.chatMessageSpacing ?? 10]}
                              onValueChange={([value]) => onAppearancePreview({ chatMessageSpacing: value ?? 10 })}
                              onValueCommit={([value]) => onAppearanceCommit({ chatMessageSpacing: value ?? 10 })}
                              aria-label="聊天消息间距"
                            />
                          </div>
                        </div>
                      </SettingsRow>

                      <SettingsRow
                        title="AI 回复边框"
                        description="为 AI 回复添加细边框和内边距。"
                        controlClassName="sm:w-auto"
                      >
                        <SettingsToggle
                          checked={settingsDraft.appearance.showAssistantMessageBorder ?? false}
                          onCheckedChange={(checked) => onAppearanceCommit({ showAssistantMessageBorder: checked })}
                          label="显示 AI 回复边框"
                        />
                      </SettingsRow>

                      <SettingsRow
                        title="消息图标"
                        description="统一显示用户、AI、工具和思考图标。关闭后，消息会收回图标占用的空间。"
                        controlClassName="sm:w-auto"
                      >
                        <SettingsToggle
                          checked={settingsDraft.appearance.showAssistantAvatar ?? true}
                          onCheckedChange={(checked) => onAppearanceCommit({ showAssistantAvatar: checked })}
                          label="显示消息图标"
                        />
                      </SettingsRow>

                      <SettingsRow title="消息预览" stacked>
                        <div
                          aria-label="消息外观预览"
                          className="pointer-events-none rounded-xl bg-muted/25 p-4 [&_button]:hidden"
                          style={getChatAppearanceStyle(settingsDraft.appearance)}
                        >
                          <UserMessage message={{
                            id: 'appearance-user-preview',
                            timestamp: new Date(0),
                            type: 'user_text',
                            role: 'user',
                            content: '看看消息的显示效果。',
                          }} />
                          <AssistantMessage message={{
                            id: 'appearance-preview',
                            timestamp: new Date(0),
                            type: 'assistant_text',
                            role: 'assistant',
                            content: '这是一条 AI 回复预览。\n\n边框、图标、字体和配色会即时变化。\n\n```ts\nconst greeting = "Hello, Moss";\n```',
                          }} />
                        </div>
                      </SettingsRow>

                      <SettingsRow
                        title="工具展示"
                        description="控制工具调用在所有会话中的默认展示方式"
                        controlClassName="sm:w-auto"
                      >
                        <div
                          role="radiogroup"
                          aria-label="工具展示方式"
                          className="inline-flex h-8 items-center rounded-md border border-border/70 bg-muted/35 p-0.5"
                        >
                          {([
                            ["expanded", "展开"],
                            ["collapsed", "折叠"],
                            ["merged", "合并"],
                          ] as const).map(([mode, label]) => (
                            <button
                              key={mode}
                              type="button"
                              role="radio"
                              aria-checked={settingsDraft.appearance.toolDisplayMode === mode}
                              className={cn(
                                "h-7 rounded px-3 text-xs transition-colors",
                                settingsDraft.appearance.toolDisplayMode === mode
                                  ? "bg-background font-medium text-foreground shadow-sm"
                                  : "text-muted-foreground hover:text-foreground",
                              )}
                              onClick={() => onToolDisplayModeChange(mode)}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </SettingsRow>
                    </SettingsGroup>
                  </SettingsSection>
                ) : null}
                {visibleSections.some((section) => section.id === 'session-tools') && (
                  <SettingsSection
                    id="session-tools"
                    title="右侧工具"
                    sectionRef={(element) => {
                      sectionRefs.current['session-tools'] = element;
                    }}
                  >
                    <div className="pt-2">
                      <SessionToolSettings />
                    </div>
                  </SettingsSection>
                )}
                  {(activeGroup.id === 'apps' || deferredSearchQuery) && Boolean(visibleAppEntries.length) && <AppSettingsGroups entries={visibleAppEntries} onSelect={selectAppSetting} />}
              </div>
            </div>)}
          </div>
        </div>
      </div>
    </div>
    </>
  );
}
