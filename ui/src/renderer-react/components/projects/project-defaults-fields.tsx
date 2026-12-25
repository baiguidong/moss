import * as React from 'react';
import { ProjectAppDefaults } from './project-app-defaults';
import type { Project } from '@/types';

export function ProjectDefaultsFields({ value, onChange }: { value: Partial<Project>; onChange: (patch: Partial<Project>) => void }) {
  return <div className="grid gap-4">
    <ProjectAppDefaults value={value} onChange={onChange} />
    <label className="grid gap-2 text-xs">默认模式
      <select className="rounded-md border border-border bg-background p-2" value={value.mode || 'boss'} onChange={event => onChange({ mode: event.target.value as 'chat' | 'boss' })}>
        <option value="boss">Boss</option><option value="chat">Chat</option>
      </select>
    </label>
    <div>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={value.agentTeamsEnabled !== false} onChange={event => onChange({ agentTeamsEnabled: event.target.checked })} />Agent Teams 智能体团队</label>
    </div>
  </div>;
}
