import http from 'node:http'

export function manageCloudWorkers(method: string, body?: unknown, path: '/workers' | '/workers/tickets' | '/workers/environments' = '/workers'): Promise<{ status: number; data: unknown }> {
  const socketPath = process.env.MOSS_WORKER_ADMIN_SOCKET
  if (!socketPath) return Promise.resolve({ status: 503, data: { error: '云电脑节点管理未启用' } })
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath, path, method, headers: { 'Content-Type': 'application/json' } }, async res => {
      try {
        let text = ''
        for await (const chunk of res) text += chunk
        resolve({ status: res.statusCode || 503, data: JSON.parse(text) })
      } catch (error) { reject(error) }
    })
    req.on('error', () => resolve({ status: 503, data: { error: '云电脑网关暂时离线' } }))
    req.setTimeout(15000, () => req.destroy(new Error('Worker operation timed out')))
    req.end(body === undefined ? undefined : JSON.stringify(body))
  })
}
