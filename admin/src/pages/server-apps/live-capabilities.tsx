import { useRef, useState } from 'react'
import { Cable } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { dcClient } from '@/lib/api/client'
import { Capabilities } from './presentation'
import { api, type Instance } from './model'

type Preview = { title: string; text: string; error?: boolean }
export function LiveCapabilities({ app, enabled }: { app: Instance; enabled: boolean }) {
  const [result, setResult] = useState<Preview | null>(null)
  const sequence = useRef(0)
  async function preview(kind: 'connection' | 'skill' | 'prompt', target: string, title: string) {
    const request = ++sequence.current
    setResult({ title, text: '正在连接 MCP 服务…' })
    try {
      const { text } = await dcClient.post<{ text: string }>(api + '/' + app.instanceId + '/preview', {
        kind,
        target,
        generation: app.generation,
      })
      if (sequence.current === request) setResult({ title, text })
    } catch (error) {
      if (sequence.current === request)
        setResult({ title, text: error instanceof Error ? error.message : '预览失败', error: true })
    }
  }
  return (
    <>
      <Capabilities release={app} preview={enabled ? preview : undefined} />
      {enabled && (
        <Button variant="outline" onClick={() => preview('connection', '', '测试 MCP 连接')}>
          <Cable />
          测试 MCP 连接
        </Button>
      )}
      <Dialog
        open={!!result}
        onOpenChange={(open) => {
          if (!open) {
            sequence.current++
            setResult(null)
          }
        }}
      >
        <DialogContent>
          <DialogTitle>{result?.title}</DialogTitle>
          <DialogDescription>以当前账号访问 {app.displayName}</DialogDescription>
          <div
            className={
              'max-h-[60vh] overflow-auto whitespace-pre-wrap break-words text-sm ' +
              (result?.error ? 'text-destructive' : '')
            }
            role={result?.error ? 'alert' : 'status'}
          >
            {result?.text}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
