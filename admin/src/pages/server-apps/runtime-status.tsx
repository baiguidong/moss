import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { dcClient } from '@/lib/api/client'
import { api } from './model'

const labels: Record<string, string> = {
  healthy: '运行正常', unhealthy: '健康检查失败', starting: '正在启动', stopped: '已停止',
  missing: '尚未创建容器', unknown: '暂时无法读取',
}

export function RuntimeStatus({ id, repair }: { id: string; repair?: () => Promise<boolean> }) {
  const [state, setState] = useState('')
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    let active = true
    async function load() {
      try {
        const result = await dcClient.get<{state: string}>(api + '/' + id + '/runtime')
        if (active) setState(result.state)
      } catch {
        if (active) setState('unknown')
      }
    }
    void load()
    const timer = setInterval(load, 30000)
    return () => { active = false; clearInterval(timer) }
  }, [id, refresh])
  return <div className="flex flex-wrap items-center gap-2 text-sm">
    <span className="text-muted-foreground">容器状态</span>
    <span role="status">{labels[state] || '正在读取…'}</span>
    <Button size="sm" variant="ghost" onClick={() => setRefresh(value => value + 1)}>刷新</Button>
    {repair && (state === 'missing' || state === 'stopped') &&
      <Button size="sm" variant="outline" onClick={async () => { await repair(); setRefresh(value => value + 1) }}>恢复运行</Button>}
  </div>
}
