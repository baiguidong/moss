import * as T from '../../../ui/node_modules/three/build/three.module.js'

const width = 2240
const height = 1040
const scale = 160
const hub = { x: 1120, y: 486, w: 254, h: 254, id: 'bot' }
const charts = { x: 1758, y: 592, w: 454, h: 286, id: 'today' }
const consoleArea = { x: 500, y: 130, w: 1240, h: 748 }
const sidePanels = [
  { x: 28, y: 130, w: 454, h: 245, id: 'chat', title: '最近会话' },
  { x: 28, y: 391, w: 454, h: 245, id: 'rooms', title: '房间' },
  { x: 28, y: 652, w: 454, h: 226, id: 'files', title: '物件' },
  { x: 1758, y: 130, w: 454, h: 218, id: 'pending', title: '待处理' },
  { x: 1758, y: 364, w: 454, h: 212, id: 'output', title: '我的房间' },
]
const nodes = [
  { x: 1120, y: 235, id: 'today', title: '今日新增', field: 'today' },
  { x: 1463, y: 306, id: 'rooms', title: '房间', field: 'rooms' },
  { x: 1540, y: 486, id: 'pending', title: '待处理', field: 'pending' },
  { x: 1463, y: 672, id: 'output', title: '我的房间', field: 'resultCount' },
  { x: 1120, y: 754, id: 'mail', title: '未读通知', field: 'unread' },
  { x: 777, y: 672, id: 'files', title: '物件', field: 'files' },
  { x: 700, y: 486, id: 'chat', title: '会话', field: 'sessionCount' },
  { x: 777, y: 306, id: 'work', title: '运行中', field: 'active' },
].map(node => ({ ...node, w: 228, h: 80 }))
const dock = [
  { id: 'history', title: '会话记录', detail: data => data.sessionCount + ' 个会话' },
  { id: 'work', title: '运行中', detail: data => data.active + ' 个会话' },
  { id: 'mail', title: '通知', detail: data => data.unread + ' 条未读' },
  { id: 'machine', title: '计算资源', detail: () => '查看资源概览' },
].map((item, index) => ({ ...item, x: 28 + 552 * index, y: 896, w: 528, h: 114 }))

const accent = '#64c8fa'
const textLight = '#e6f3ff'
const textMuted = '#89a9bd'
const amber = '#ffba79'
const numeral = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })

function rounded(ctx, x, y, w, h, fill, stroke, radius = 15) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, radius)
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = 2
    ctx.stroke()
  }
}

function path(ctx, points, stroke, lineWidth = 2) {
  ctx.beginPath()
  ctx.moveTo(...points[0])
  for (const point of points.slice(1)) ctx.lineTo(...point)
  ctx.strokeStyle = stroke
  ctx.lineWidth = lineWidth
  ctx.stroke()
}

function circle(ctx, x, y, radius, fill) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fillStyle = fill
  ctx.fill()
}

function label(ctx, value, x, y, {
  size = 30, weight = 500, color = textLight, align = 'left', maxWidth,
} = {}) {
  ctx.font = weight + ' ' + size + 'px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif'
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  let text = String(value ?? '')
  if (maxWidth && ctx.measureText(text).width > maxWidth) {
    const letters = Array.from(text)
    while (letters.length && ctx.measureText(letters.join('') + '…').width > maxWidth) letters.pop()
    text = letters.join('') + '…'
  }
  ctx.fillText(text, x, y)
}

function icon(ctx, id, x, y, size, color) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 24, size / 24)
  ctx.strokeStyle = color
  ctx.lineWidth = 1.65
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  const rect = (left, top, w, h, r = 2) => ctx.roundRect(left, top, w, h, r)
  const line = (x0, y0, x1, y1) => { ctx.moveTo(x0, y0); ctx.lineTo(x1, y1) }
  if (id === 'chat' || id === 'history') {
    ctx.moveTo(3, 4); ctx.lineTo(21, 4); ctx.lineTo(21, 17)
    ctx.lineTo(9, 17); ctx.lineTo(3, 21); ctx.closePath()
    line(7, 9, 17, 9); line(7, 13, 14, 13)
  } else if (id === 'rooms' || id === 'files') {
    ctx.moveTo(3, 6); ctx.lineTo(10, 6); ctx.lineTo(12, 9)
    ctx.lineTo(21, 9); ctx.lineTo(21, 20); ctx.lineTo(3, 20); ctx.closePath()
    if (id === 'rooms') { line(8, 13, 16, 13); line(8, 16, 13, 16) }
  } else if (id === 'today') {
    rect(3, 5, 18, 16); line(3, 10, 21, 10); line(8, 3, 8, 7); line(16, 3, 16, 7)
    line(9, 16, 15, 16); line(12, 13, 12, 19)
  } else if (id === 'work') {
    ctx.moveTo(2, 13); ctx.lineTo(6, 13); ctx.lineTo(9, 6); ctx.lineTo(12, 18)
    ctx.lineTo(15, 10); ctx.lineTo(18, 13); ctx.lineTo(22, 13)
  } else if (id === 'pending') {
    rect(4, 4, 16, 17); rect(8, 2, 8, 5, 1)
    ctx.moveTo(8, 14); ctx.lineTo(11, 17); ctx.lineTo(17, 11)
  } else if (id === 'mail') {
    rect(2, 5, 20, 14)
    ctx.moveTo(2, 6); ctx.lineTo(12, 13); ctx.lineTo(22, 6)
  } else if (id === 'output') {
    ctx.moveTo(5, 3); ctx.lineTo(15, 3); ctx.lineTo(20, 8); ctx.lineTo(20, 21)
    ctx.lineTo(5, 21); ctx.closePath()
    ctx.moveTo(15, 3); ctx.lineTo(15, 8); ctx.lineTo(20, 8)
    line(8, 12, 17, 12); line(8, 16, 17, 16)
  } else if (id === 'machine') {
    rect(3, 4, 18, 7); rect(3, 14, 18, 7)
    line(7, 7.5, 8, 7.5); line(7, 17.5, 8, 17.5)
    line(12, 7.5, 17, 7.5); line(12, 17.5, 17, 17.5)
  } else {
    ctx.moveTo(12, 18); ctx.lineTo(12, 11)
    ctx.bezierCurveTo(10, 4, 15, 4, 20, 3)
    ctx.bezierCurveTo(19, 8, 18, 13, 12, 13)
    ctx.bezierCurveTo(6, 13, 4, 10, 4, 6)
    ctx.bezierCurveTo(8, 6, 11, 7, 12, 11)
    ctx.moveTo(6, 19); ctx.quadraticCurveTo(12, 22, 18, 19)
  }
  ctx.stroke()
  ctx.restore()
}

function shade(ctx, x, y, yEnd, from, to) {
  const gradient = ctx.createLinearGradient(x, y, x, yEnd)
  gradient.addColorStop(0, from)
  gradient.addColorStop(1, to)
  return gradient
}

function header(ctx, data) {
  // The center bevel and edge strips suggest the bezel cutout shown in the reference.
  const headerLine = [[32, 100], [762, 100], [826, 113], [1414, 113], [1478, 100], [2208, 100]]
  ctx.save()
  ctx.shadowBlur = 20
  ctx.shadowColor = '#2d9acc'
  path(ctx, headerLine, '#3e9fcb', 3)
  ctx.restore()
  rounded(ctx, 34, 30, 54, 54, '#0b2c40', '#366283', 13)
  icon(ctx, 'bot', 43, 39, 36, '#91debd')
  label(ctx, 'MOSS', 106, 56, { size: 31, weight: 720 })
  label(ctx, 'Moss 工作台', width / 2, 55, { align: 'center', size: 51, weight: 680 })
  const scope = data.roomName || 'Moss 世界'
  label(ctx, scope, 2206, 56, { align: 'right', maxWidth: 480, size: 30, color: textMuted })
}

function panel(ctx, { x, y, w, h, id, title }, count) {
  rounded(ctx, x, y, w, h, shade(ctx, x, y, y + h, '#10243a', '#0a1728'), '#213c54')
  rounded(ctx, x + 20, y + 18, 40, 40, '#133650', '#245173', 9)
  icon(ctx, id, x + 26, y + 24, 28, accent)
  label(ctx, title, x + 73, y + 38, { size: 34, weight: 670 })
  if (count !== undefined) label(ctx, numeral.format(count), x + w - 53, y + 39, {
    size: 29, weight: 620, color: accent, align: 'right',
  })
  if(count)path(ctx, [[x + w - 35, y + 32], [x + w - 27, y + 39], [x + w - 35, y + 46]], textMuted, 2.5)
  path(ctx, [[x + 20, y + 75], [x + w - 20, y + 75]], '#274156')
}

function list(ctx, geometry, rows, empty, color = '#539ecc') {
  const { x, y, w } = geometry
  if (!rows.length) {
    label(ctx, empty, x + 24, y + 121, { color: textMuted, size: 28, maxWidth: w - 48 })
    return
  }
  rows.forEach((row, index) => {
    const rowY = y + 108 + 47 * index
    circle(ctx, x + 30, rowY, 4, color)
    label(ctx, row, x + 49, rowY, { size: 30, maxWidth: w - 75 })
    if (index < rows.length - 1) path(ctx, [[x + 24, rowY + 24], [x + w - 24, rowY + 24]], '#20374a', 1)
  })
}

function sideContent(ctx, data) {
  const fileStatus = data.loading ? '正在读取物件' : data.failures ? '物件未能读取' : '暂无物件'
  const rows = [
    { count: data.sessionCount, list: data.sessionTitles.slice(0, 3), empty: '暂无会话' },
    { count: data.rooms, list: data.names.slice(0, 3), empty: '暂无房间' },
    { count: data.files, list: data.objectNames.slice(0,3), empty: fileStatus },
    { count: data.pending, list: data.pendingTitles.slice(0, 2), empty: '暂无待处理事项', color: amber },
    { count: data.resultCount, list: data.reports.slice(0, 2).map(report => report.name),
      empty: data.loading ? '正在读取房间' : data.failures ? '房间未能读取' : '暂无自定义房间' },
  ]
  sidePanels.forEach((geometry, index) => {
    const row = rows[index]
    panel(ctx, geometry, row.count)
    list(ctx, geometry, row.list, row.empty, row.color)
  })
}

function chart(ctx, daily, today) {
  const { x, y, w } = charts
  panel(ctx, { ...charts, title: '七日新增会话' })
  const baseline = y + 231
  const left = x + 26
  const step = (w - 52) / 7
  const values = Array.from({ length: 7 }, (_, index) => Math.max(0, Number(daily[index]) || 0))
  const max = Math.max(1, ...values)
  for (const guide of [0, 39, 78, 117]) {
    path(ctx, [[left, baseline - guide], [left + step * 7, baseline - guide]], '#243a50', 1)
  }
  const fill = shade(ctx, left, baseline - 104, baseline, '#72dcff', '#185989')
  values.forEach((value, index) => {
    const barHeight = value / max * 105
    const barX = left + step * (index + .5)
    if (barHeight > 0) {
      rounded(ctx, barX - 14, baseline - barHeight, 28, barHeight, fill, null, [4, 4, 0, 0])
      label(ctx, numeral.format(value), barX, baseline - barHeight - 17, {
        align: 'center', size: 22, maxWidth: step - 4, color: '#9adfff',
      })
    }
    const day = new Date(today)
    day.setDate(day.getDate() - 6 + index)
    label(ctx, index === 6 ? '今天' : day.getDate() + '日', barX, baseline + 24, {
      align: 'center', color: index === 6 ? accent : textMuted, size: 23,
    })
  })
  if (!values.some(Boolean)) label(ctx, '本周暂无新增会话', x + w / 2, baseline - 58, {
    color: textMuted, align: 'center', size: 26,
  })
}

function network(ctx, data, statusColor) {
  const { x, y, w, h } = consoleArea
  const glow = ctx.createRadialGradient(hub.x, hub.y, 36, hub.x, hub.y, 550)
  glow.addColorStop(0, '#11334a')
  glow.addColorStop(.56, '#0b1a2b')
  glow.addColorStop(1, '#081321')
  rounded(ctx, x, y, w, h, glow, '#20394d')

  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x + 1, y + 1, w - 2, h - 2, 15)
  ctx.clip()
  for (let row = y + 27; row < y + h; row += 24) {
    for (let col = x + 26; col < x + w; col += 24) {
      circle(ctx, col, row, 1.25, '#1d3f56')
    }
  }
  for (const ratio of [.43, .57, .74, .91, 1.06]) {
    ctx.beginPath()
    ctx.ellipse(hub.x, hub.y, ratio * 496, ratio * 276, 0, 0, Math.PI * 2)
    ctx.strokeStyle = '#29526a'
    ctx.lineWidth = 1
    ctx.stroke()
  }
  ctx.restore()

  for (const node of nodes) {
    path(ctx, [[hub.x, hub.y], [node.x, node.y]], '#295c7d', 3)
    path(ctx, [[hub.x, hub.y], [node.x, node.y]], '#3f8abb', 1)
  }

  ctx.save()
  ctx.shadowColor = '#39bdff'
  ctx.shadowBlur = 24
  circle(ctx, hub.x, hub.y, 110, '#236385')
  ctx.restore()
  circle(ctx, hub.x, hub.y, 106, '#0c263a')
  circle(ctx, hub.x, hub.y, 97, '#132f42')
  icon(ctx, 'bot', hub.x - 33, hub.y - 76, 66, statusColor)
  label(ctx, 'Moss', hub.x, hub.y + 14, { align: 'center', size: 52, weight: 700 })
  label(ctx, data.status, hub.x, hub.y + 61, { align: 'center', size: 29, color: statusColor })

  nodes.forEach(node => {
    const { x, y, w, h, id, title, field } = node
    const highlight = id === 'pending' && data.pending > 0 ? amber : accent
    rounded(ctx, x - w / 2, y - h / 2, w, h, shade(ctx, x, y - 40, y + 40, '#17354d', '#102337'), '#32617f', 16)
    rounded(ctx, x - w / 2 + 13, y - 22, 44, 44, '#174462', null, 10)
    icon(ctx, id, x - w / 2 + 20, y - 15, 30, highlight)
    label(ctx, title, x - w / 2 + 70, y - 13, { size: 29, weight: 650, maxWidth: w - 91 })
    label(ctx, numeral.format(data[field]), x - w / 2 + 70, y + 18, { size: 28, color: highlight, weight: 570 })
    if(data.enabled?.[id])path(ctx, [[x + w / 2 - 23, y - 5], [x + w / 2 - 17, y + 1], [x + w / 2 - 23, y + 7]], '#64a1b7')
  })
}

function shortcuts(ctx, data) {
  for (const item of dock) {
    const { x, y, w, h, id, title, detail } = item
    rounded(ctx, x, y, w, h, shade(ctx, x, y, y + h, '#11263c', '#0d1a2b'), '#2b475f')
    rounded(ctx, x + 24, y + 26, 62, 62, '#173954', '#2d5f7d')
    icon(ctx, id, x + 37, y + 39, 36, accent)
    label(ctx, title, x + 107, y + 38, { size: 34, weight: 640 })
    label(ctx, detail(data), x + 107, y + 80, { size: 29, color: textMuted, maxWidth: w - 160 })
    if(data.enabled?.[id])path(ctx, [[x + w - 39, y + 49], [x + w - 30, y + 57], [x + w - 39, y + 65]], textMuted, 3)
  }
}

function glowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, '#ffffff')
  gradient.addColorStop(.18, '#c8f4ffd9')
  gradient.addColorStop(.36, '#62cdff72')
  gradient.addColorStop(1, '#3185ff00')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

function visualFrame(parent) {
  const parts = [
    // Wall plate, brushed graphite bezel and inset anti-reflection edge.
    [14.36, 6.85, .13, -.083, '#161d22', .56, .62],
    [14.24, 6.73, .18, -.031, '#28333b', .66, .44],
    [14.10, 6.59, .025, .063, '#0b131a', .17, .35],
  ]
  for (const [w, h, depth, z, color, metalness, roughness] of parts) {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, depth), new T.MeshStandardMaterial({ color, metalness, roughness }))
    mesh.name = 'dashboard'
    mesh.position.z = z
    parent.add(mesh)
  }
}

function contains({ x, y, w, h }, pointX, pointY) {
  return pointX >= x && pointX <= x + w && pointY >= y && pointY <= y + h
}

export function dashboard(parent) {
  visualFrame(parent)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const screen = new T.Mesh(new T.PlaneGeometry(width / scale, height / scale),
    new T.MeshBasicMaterial({ map, toneMapped: false }))
  screen.name = 'dashboard'
  screen.position.z = .081
  parent.add(screen)

  const motes = nodes.map(node => {
    const mesh = new T.Sprite(new T.SpriteMaterial({
      map: glowTexture(), transparent: true, depthWrite: false,
      blending: T.AdditiveBlending, toneMapped: false,
    }))
    mesh.raycast = () => {}
    mesh.scale.set(.27, .27, 1)
    parent.add(mesh)
    const dx = node.x - hub.x
    const dy = node.y - hub.y
    const start = 128 / Math.hypot(dx, dy)
    const end = 1 - Math.min((node.w / 2 + 12) / Math.abs(dx), (node.h / 2 + 12) / Math.abs(dy))
    return { mesh, dx, dy, start, end, field: node.field }
  })

  const ring = new T.Mesh(new T.RingGeometry(.701, .718, 80), new T.MeshBasicMaterial({
    color: '#4baeea', transparent: true, opacity: .58, depthWrite: false, toneMapped: false,
  }))
  ring.raycast = () => {}
  ring.position.set(0, (height / 2 - hub.y) / scale, .084)
  parent.add(ring)
  const hitRegions = [...sidePanels, charts, ...dock,
    ...[hub, ...nodes].map(region => ({ ...region, x: region.x - region.w / 2, y: region.y - region.h / 2 })),
  ]
  let previous = ''
  let activity = 'resting'

  function update(snapshot) {
    const data = {
      enabled: snapshot.enabled, roomName: snapshot.roomName, scope: snapshot.scope, status: snapshot.status ?? '休息中',
      activity: snapshot.activity ?? 'resting', loading: snapshot.loading,
      failures: snapshot.failures, files: snapshot.files ?? 0, resultCount: snapshot.resultCount ?? 0,
      rooms: snapshot.rooms ?? 0, pending: snapshot.pending ?? 0, unread: snapshot.unread ?? 0,
      active: snapshot.active ?? 0, today: snapshot.today ?? 0, sessionCount: snapshot.sessionCount ?? 0,
      sessionTitles: (snapshot.sessionTitles ?? []).slice(0, 3), pendingTitles: (snapshot.pendingTitles ?? []).slice(0, 2),
      objectNames: (snapshot.objectNames ?? []).slice(0,3), names: (snapshot.names ?? []).slice(0, 3), reports: (snapshot.reports ?? []).slice(0, 2), daily: snapshot.daily ?? [],
    }
    const today = new Date()
    const key = JSON.stringify([today.toDateString(), data])
    if (key === previous) return
    previous = key
    activity = data.activity
    const statusColor = { resting: '#8aa8c3', waiting: amber, working: '#91e9bb' }[activity] ?? accent
    ring.material.color.set(statusColor)
    for (const { mesh, field } of motes) mesh.visible = data[field] > 0
    ctx.fillStyle = shade(ctx, 0, 0, height, '#102438', '#070f1c')
    ctx.fillRect(0, 0, width, height)
    ctx.strokeStyle = '#376080'
    ctx.lineWidth = 3
    ctx.strokeRect(7, 7, width - 14, height - 14)
    header(ctx, data)
    sideContent(ctx, data)
    chart(ctx, data.daily, today)
    network(ctx, data, statusColor)
    shortcuts(ctx, data)
    map.needsUpdate = true
  }

  function frame(t) {
    // Only tiny meshes move. The screen texture is redrawn when shown data changes.
    const speed = activity === 'working' ? .57 : .28
    motes.forEach(({ mesh, dx, dy, start, end }, index) => {
      if (!mesh.visible) return
      const phase = (t * speed + index * .137) % 1
      const distance = T.MathUtils.lerp(start, end, phase)
      mesh.position.set((hub.x + dx * distance - width / 2) / scale,
        (height / 2 - hub.y - dy * distance) / scale, .092)
      mesh.material.opacity = .42 + Math.sin(phase * Math.PI) * .58
    })
    const pulse = (Math.cos(t * 3.1) + 1) / 2
    ring.scale.setScalar(1.02 + pulse * .12)
    ring.material.opacity = .75 - pulse * .44
  }

  function hit(uv) {
    if (!uv) return 'dashboard'
    const x = uv.x * width
    const y = (1 - uv.y) * height
    return hitRegions.find(region => contains(region, x, y))?.id ?? 'dashboard'
  }

  update({})
  frame(0)
  return { update, frame, hit, screen }
}
