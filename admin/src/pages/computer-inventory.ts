export type Host = {
  id: string; userId: string; owner: string; name: string; kind: string; version: string; platform: string; online: boolean
  access: { allowed: boolean; reason?: string }; mailbox: boolean; lastSeen: number
  status: { activeSessions: number; paused: boolean; policyRevision: number; tasks?: { id: string; title: string; state: string; updatedAt: number }[] }
}
export type Environment = { id: string; userId: string; owner: string; workerId: string; version?: string; autoUpgrade?: { status: string; reason: string; targetVersion?: string }; state: string }
export type Inventory = { hosts: Host[]; environments: Environment[]; cloudAvailable: boolean; manageWorkers: boolean }
export type Computer = { id: string; owner: string; name: string; host?: Host; environment?: Environment }
export const workerName = (id?: string) => id === 'local' ? '控制节点本机' : id || '—'
export function computers(data: Inventory, cloud: boolean): Computer[] {
  const rows = new Map<string, Computer>()
  for (const host of data.hosts) {
    if ((host.kind === 'cloud') === cloud) rows.set(host.id, { id: host.id, owner: host.owner, name: host.name, host })
  }
  if (cloud) for (const environment of data.environments) {
    const host = rows.get(environment.id)?.host
    rows.set(environment.id, { id: environment.id, name: host?.name || '个人云电脑', owner: environment.owner, host, environment })
  }
  return [...rows.values()].sort((a, b) => Number(!!b.host?.online) - Number(!!a.host?.online) || (b.host?.lastSeen || 0) - (a.host?.lastSeen || 0))
}
export const environmentStates: Record<string,string> = { ready: '就绪', upgrading: '正在升级', stopped: '已停止', unavailable: '节点不可达', creating: '创建中', starting: '启动中', error: '异常' }
