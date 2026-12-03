// Deterministic model for manual acceptance. The answer is built from the live
// result delivered by the Moss runtime. This private service has no App keys.
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'

function respond(body) {
  const tools = body.tools || []
  const messages = body.messages || []
  const last = messages.at(-1)?.content
  const blocks = Array.isArray(last) ? last : []
  const result = blocks.find((block) => block.type === 'tool_result')
  const original = [...messages]
    .reverse()
    .find(
      (message) =>
        message.role === 'user' &&
        !(Array.isArray(message.content) && message.content.some((block) => block.type === 'tool_result')),
    )
  const text = JSON.stringify(original?.content ?? '')
  const knowledge = /知识|检索|引用/.test(text)
  const tool = (suffix) => tools.find((t) => t.name.endsWith(suffix))
  const invoke = (t, input) => ({ type: 'tool_use', id: 'tool_' + randomUUID(), name: t.name, input })
  const reply = (text) => ({ type: 'text', text })
  if (result) {
    const content =
      typeof result.content === 'string'
        ? result.content
        : (result.content || []).map((b) => b.text || '').join('\n')
    if (result.is_error) return reply('工具返回错误：' + content.slice(0, 1000))
    let data
    try {
      data = JSON.parse(content)
    } catch {
      /* Resource reads return text. */
    }
    if (knowledge && data?.hits?.length && tool('read_citation'))
      return invoke(tool('read_citation'), data.hits[0].citation)
    if (data?.hits?.length === 0) return reply('本次检索没有找到可见文档。')
    if (data?.citation && data.text)
      return reply(
        data.text + '\n引用 ' + [data.citation.dataset, data.citation.document, data.citation.chunk].join(' / '),
      )
    if (data?.expenseId)
      return reply(
        '报销单 ' + data.expenseId + '，' + data.amount + ' ' + data.currency + '，' + data.status + '。',
      )
    return reply(content.slice(0, 3000))
  }
  if (knowledge && tool('search_knowledge')) return invoke(tool('search_knowledge'), { question: '制度' })
  if (/制度/.test(text) && tool('expense_policy')) return invoke(tool('expense_policy'), {})
  if (/报销|财务/.test(text) && tool('expense_status')) return invoke(tool('expense_status'), {})
  return reply(
    '这是验收用脚本模型。请先在会话选择企业知识库或财务智能体，再输入“检索知识库制度”或“查询我的报销”。',
  )
}

createServer(async (req, res) => {
  if (req.method === 'GET') return res.end(JSON.stringify({ data: [{ id: 'gpt-5.5' }] }))
  const parts = []
  for await (const part of req) parts.push(part)
  try {
    const body = JSON.parse(Buffer.concat(parts))
    const block = respond(body)
    const stop = block.type === 'tool_use' ? 'tool_use' : 'end_turn'
    const message = {
      id: 'msg_' + randomUUID(),
      type: 'message',
      role: 'assistant',
      model: body.model,
      content: [block],
      stop_reason: stop,
      usage: { input_tokens: 1, output_tokens: 1 },
    }
    if (!body.stream) {
      res.setHeader('content-type', 'application/json')
      return res.end(JSON.stringify(message))
    }
    res.setHeader('content-type', 'text/event-stream')
    const send = (type, data) =>
      res.write('event: ' + type + '\ndata: ' + JSON.stringify({ type, ...data }) + '\n\n')
    send('message_start', { message: { ...message, content: [], stop_reason: null } })
    send('content_block_start', {
      index: 0,
      content_block: block.type === 'tool_use' ? { ...block, input: {} } : { type: 'text', text: '' },
    })
    send('content_block_delta', {
      index: 0,
      delta:
        block.type === 'tool_use'
          ? { type: 'input_json_delta', partial_json: JSON.stringify(block.input) }
          : { type: 'text_delta', text: block.text },
    })
    send('content_block_stop', { index: 0 })
    send('message_delta', { delta: { stop_reason: stop }, usage: { output_tokens: 1 } })
    send('message_stop', {})
    res.end()
  } catch {
    res.writeHead(400).end()
  }
}).listen(43250, '0.0.0.0')
