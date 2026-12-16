"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { SkillHubView, type SkillTab } from "@/components/skill-hub-view";
import { ExpertHubView, type ExpertTab } from "@/components/expert-hub-view";
import { CommonResourcesView } from "@/components/common-resources-view";
import { ResourceHubSearchTarget } from "@/components/resource-hub-search";
import type { MainView } from "@/components/app-sidebar";
import type { StoredApp } from "../types";

export type ResourceHubTab = Extract<MainView, "skills" | "experts" | "connectors" | "common" | "apps" | "enterprise-apps">;

const RESOURCE_HUB_TABS = [
  { view: "common", label: "常用" },
  { view: "skills", label: "技能" },
  { view: "experts", label: "专家" },
  { view: "connectors", label: "连接器" },
  { view: "apps", label: "应用" },
  { view: "enterprise-apps", label: "企业应用" },
] as const;

export function ResourceHubTabs({
  activeTab,
  onChangeTab,
}: {
  activeTab: ResourceHubTab;
  onChangeTab: (tab: ResourceHubTab) => void;
}) {
  return (
    <div className="min-w-0 max-w-full shrink-0 py-1">
      <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto" role="tablist" aria-label="资源分类">
        {RESOURCE_HUB_TABS.map(({ view, label }) => (
          <button
            key={view}
            type="button"
            role="tab"
            aria-selected={activeTab === view}
            onClick={() => onChangeTab(view)}
            className={cn(
              "flex h-7 shrink-0 items-center rounded-md px-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              activeTab === view
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ResourceHubView({ activeTab, onChangeTab, apps, appsContent, enterpriseContent, connectorsContent, onOpenApp }: {
  activeTab: ResourceHubTab;
  onChangeTab: (tab: ResourceHubTab) => void;
  apps?: StoredApp[];
  appsContent: React.ReactNode;
  enterpriseContent?: React.ReactNode;
  connectorsContent: React.ReactNode;
  onOpenApp?: (name: string) => void;
}) {
  const [skillTab, setSkillTab] = React.useState<SkillTab>();
  const [expertTab, setExpertTab] = React.useState<ExpertTab>();
  const [searchTarget, setSearchTarget] = React.useState<HTMLDivElement | null>(null);

  return <ResourceHubSearchTarget.Provider value={searchTarget}>
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-background">
      <div className="@container shrink-0 border-b border-border/50">
        <div className="flex w-full flex-col items-stretch gap-1 px-4 py-1.5 sm:px-5 @2xl:flex-row @2xl:items-center @2xl:gap-6">
          <ResourceHubTabs activeTab={activeTab} onChangeTab={onChangeTab} />
          <div ref={setSearchTarget} className="flex min-w-0 items-center justify-end empty:hidden @max-2xl:[&>div]:max-w-none @2xl:flex-1" />
        </div>
      </div>
      <div className="min-h-0 min-w-0 flex-1" role="tabpanel" aria-label={RESOURCE_HUB_TABS.find(({ view }) => view === activeTab)?.label}>
        {activeTab === 'common' ? (
          <CommonResourcesView
            apps={apps || []}
            onOpenApp={onOpenApp}
            onOpenSkills={() => onChangeTab('skills')}
            onOpenExperts={() => onChangeTab('experts')}
            onOpenConnectors={() => onChangeTab('connectors')}
            onOpenApps={() => onChangeTab('apps')}
          />
        ) : activeTab === 'skills' ? <SkillHubView selectedTab={skillTab} onSelectTab={setSkillTab} /> : activeTab === 'experts' ? <ExpertHubView selectedTab={expertTab} onSelectTab={setExpertTab} /> : activeTab === 'connectors' ? connectorsContent : activeTab === 'enterprise-apps' ? enterpriseContent : appsContent}
      </div>
    </div>
  </ResourceHubSearchTarget.Provider>;
}
