import * as T from '../../../ui/node_modules/three/build/three.module.js'
import { RoundedBoxGeometry } from '../../../ui/node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js'

const counterHeight = 1.36
const font = 'Inter, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
const binderColors = ['#293747', '#3a4854', '#44483b', '#4c4035', '#253545', '#4b4b50']

function standard(color, roughness = .56, metalness = 0, options = {}) {
  return new T.MeshStandardMaterial({ color, roughness, metalness, ...options })
}

function canvasSurface(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return { ctx, map, width, height }
}

function walnut() {
  const { ctx, map, width, height } = canvasSurface(640, 512)
  const pixels = ctx.createImageData(width, height)
  let seed = 417
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      seed = seed * 16807 % 2147483647
      const grain = x + 3.5 * Math.sin(y / 71 + x / 59) + 1.9 * Math.sin(y / 22)
      const dark = 7 * Math.cos(grain * 1.4) ** 16
      const tone = 9 * Math.sin(grain / 18) + 4 * Math.sin(grain * .36) - dark + 5 * seed / 2147483647
      const i = 4 * (y * width + x)
      pixels.data[i] = 120 + tone
      pixels.data[i + 1] = 80 + tone * .86
      pixels.data[i + 2] = 55 + tone * .77
      pixels.data[i + 3] = 255
    }
  }
  ctx.putImageData(pixels, 0, 0)
  return map
}

function printText(ctx, text, x, baseline, size, color, maxWidth, weight = 540) {
  ctx.font = weight + ' ' + size + 'px ' + font
  ctx.fillStyle = color
  text = String(text ?? '')
  if (ctx.measureText(text).width > maxWidth) {
    const chars = Array.from(text)
    while (chars.length && ctx.measureText(chars.join('') + '…').width > maxWidth) chars.pop()
    text = chars.join('') + '…'
  }
  ctx.fillText(text, x, baseline)
}

function assembly() {
  const geometries = new Map()
  function mount(parent, id, geometry, material, x, y, z, shadow = true) {
    const mesh = new T.Mesh(geometry, material)
    mesh.name = id
    mesh.position.set(x, y, z)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  function box(parent, id, material, x, y, z, w, h, d, radius = .018, shadow = true) {
    const key = [w, h, d, radius].join(',')
    let geometry = geometries.get(key)
    if (!geometry) {
      geometry = radius ? new RoundedBoxGeometry(w, h, d, 1, radius) : new T.BoxGeometry(w, h, d)
      geometries.set(key, geometry)
    }
    return mount(parent, id, geometry, material, x, y, z, shadow)
  }
  function face(parent, id, surface, x, y, z, w, h, color = '#ffffff') {
    return mount(parent, id, new T.PlaneGeometry(w, h), standard(color, .86, 0, { map: surface.map }), x, y, z, false)
  }
  return { mount, box, face }
}

function cabinet(parent, parts, materials, id, width, sections) {
  const { box } = parts
  const { timber, top, frame, brass } = materials
  box(parent, id, frame, 0, .077, 0, width - .22, .154, 1.42, .016)
  box(parent, id, timber, 0, .708, 0, width - .05, 1.14, 1.56, .025)
  box(parent, id, top, 0, 1.30, 0, width, .12, 1.65, .025)
  box(parent, id, frame, 0, .178, .799, width - .06, .04, .048, .004)
  box(parent, id, brass, 0, 1.242, .805, width - .09, .014, .024, .004)
  for (const { x, w, cut } of sections) {
    if (cut) {
      for (const side of [-1, 1]) {
        const y = .715 + side * .267
        box(parent, id, timber, x, y, .801, w - .024, .507, .055, .012)
        box(parent, id, frame, x, y + .126, .833, .35, .045, .023, .007)
        box(parent, id, brass, x, y + .126, .853, .31, .019, .04, .008)
      }
    } else {
      box(parent, id, timber, x, .724, .801, w - .024, 1.055, .055, .015)
      box(parent, id, brass, x + w * .30, .974, .847, .032, .21, .05, .013)
    }
  }
}

function storageRack(parent, parts, materials) {
  const { box, mount } = parts
  const { frame, metal, glass, brass, rubber } = materials
  const id = 'machine'
  const x = 2.58
  box(parent, id, frame, x, .715, .219, 1.28, 1.126, 1.25, .033)
  box(parent, id, metal, x, .733, .853, 1.21, 1.061, .09, .028)
  box(parent, id, glass, x, .741, .904, 1.095, .948, .034, .024)
  const signals = []
  for (let level = 0; level < 4; level++) {
    const y = .405 + level * .206
    box(parent, id, rubber, x, y, .93, .986, .167, .05, .013, false)
    for (let vent = 0; vent < 8; vent++) {
      box(parent, id, metal, x + (vent - 3.5) * .075 - .066, y, .958, .043, .013, .01, .003, false)
    }
    const blue = standard('#62b6ed', .4, .1, { emissive: '#2f92d8', emissiveIntensity: .36 })
    signals.push(box(parent, id, blue, x + .386, y + .025, .962, .026, .018, .01, .005, false).material)
    box(parent, id, brass, x - .40, y, .958, .035, .065, .014, .004, false)
  }
  const fastener = new T.CylinderGeometry(.018, .018, .008, 10)
  for (const edge of [-1, 1]) {
    for (const y of [.258, 1.205]) {
      const head = mount(parent, id, fastener, brass, x + edge * .53, y, .938, false)
      head.rotation.x = Math.PI / 2
    }
  }
  return signals
}

function binders(parent, parts, materials) {
  const { box, face } = parts
  const finishes = binderColors.map(color => standard(color, .81))
  return Array.from({ length: 18 }, (_, index) => {
    const gap = index % 6
    const set = Math.floor(index / 6)
    const group = new T.Group()
    const h = .714 + (index % 3) * .031
    group.position.set(-2.477 + set * 1.51 + gap * .219, counterHeight, -.063 + set * .024)
    parent.add(group)
    const id = 'rooms'
    const color = binderColors[index % binderColors.length]
    const cover = finishes[index % finishes.length]
    box(group, id, cover, 0, h / 2, .013, .208, h, .513, .018)
    box(group, id, materials.page, 0, h - .012, -.023, .173, .025, .386, .006, false)
    const spine = canvasSurface(144, 520)
    face(group, id, spine, 0, h / 2, .273, .198, h - .024)
    group.traverse(mesh => { if (mesh.isMesh) mesh.userData.roomIndex = index })
    group.visible = false
    let previous
    function update(title) {
      group.visible = title != null
      if (!group.visible || title === previous) return
      previous = title
      const { ctx, width, height, map } = spine
      ctx.fillStyle = color
      ctx.fillRect(0, 0, width, height)
      ctx.strokeStyle = '#92775c'
      ctx.lineWidth = 2
      ctx.strokeRect(9, 11, 126, 504)
      ctx.fillStyle = '#ded5c0'
      ctx.beginPath()
      ctx.roundRect(17, 32, 110, 383, 6)
      ctx.fill()
      ctx.fillStyle = '#927554'
      ctx.fillRect(33, 53, 78, 3)
      const letters = Array.from(String(title || '未命名房间'))
      if (letters.length > 7) letters.splice(6, letters.length - 6, '…')
      ctx.textAlign = 'center'
      letters.forEach((letter, i) => printText(ctx, letter, 72, 103 + i * 46, 40, '#2c3540', 103, 660))
      ctx.fillStyle = '#abadac'
      ctx.beginPath()
      ctx.arc(72, 465, 22, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#181f24'
      ctx.beginPath()
      ctx.arc(72, 465, 16, 0, Math.PI * 2)
      ctx.fill()
      map.needsUpdate = true
    }
    return { update }
  })
}

function sculpture(parent, parts, materials) {
  const { box, mount } = parts
  const { brass, paleBrass, frame, stone } = materials
  const id = 'history'
  box(parent, id, stone, 2.52, 1.405, .012, .85, .09, .67, .025)
  box(parent, id, frame, 2.52, 1.465, .012, .47, .042, .38, .011)
  const pillar = new T.CylinderGeometry(.066, .113, .34, 18)
  mount(parent, id, pillar, brass, 2.52, 1.635, .012)
  const ring = new T.TorusGeometry(.25, .023, 12, 42)
  const sphere = new T.SphereGeometry(.113, 20, 14)
  const first = mount(parent, id, ring, paleBrass, 2.52, 1.973, .012)
  first.rotation.y = -.28
  const second = mount(parent, id, ring, brass, 2.52, 1.973, .012)
  second.rotation.set(.72, .61, -.57)
  mount(parent, id, sphere, brass, 2.52, 1.973, .012)
  for (let i = 0; i < 3; i++) {
    const z = .18 - i * .021
    const y = 1.384 + i * .05
    const piece = box(parent, id, i % 2 ? materials.timber : frame, 1.755, y, z, .56, .047, .39, .008)
    piece.rotation.y = -.12 + i * .14
  }
}

function printStation(parent, parts, mats) {
  const { box, mount, face } = parts
  const { shell, frame, metal, rubber, brass, paleBrass, page, led } = mats
  const id = 'output'
  const x = .84
  const exitY = 1.706
  box(parent, id, rubber, x, 1.388, -.134, 1.52, .058, 1.14, .022)
  box(parent, id, shell, x, 1.517, -.134, 1.64, .257, 1.234, .055)
  box(parent, id, shell, x, 1.901, -.336, 1.64, .423, .832, .048)
  box(parent, id, shell, x - .719, 1.82, .178, .205, .403, .59, .036)
  box(parent, id, shell, x + .719, 1.82, .178, .205, .403, .59, .036)
  box(parent, id, shell, x, 2.053, .184, 1.64, .178, .568, .048)
  box(parent, id, metal, x, 1.81, .11, 1.2, .269, .13, .009)
  box(parent, id, frame, x, 1.815, .201, 1.03, .155, .044, .012)
  box(parent, id, frame, x, exitY - .018, .639, 1.16, .034, .863, .017)
  box(parent, id, frame, x, exitY + .004, 1.072, 1.15, .044, .065, .014)
  for (const sign of [-1, 1]) {
    box(parent, id, frame, x + sign * .58, exitY, .68, .032, .062, .82, .009)
    for (let i = 0; i < 7; i++) {
      box(parent, id, metal, x + sign * .826, 1.829, -.39 + .083 * i, .01, .146, .027, .004, false)
    }
  }
  for (let i = 0; i < 4; i++) {
    box(parent, id, metal, x - .18 + .12 * i, exitY + .001, .64, .014, .008, .794, .003, false)
  }
  box(parent, id, metal, x, 2.142, -.255, 1.255, .031, .735, .022)
  box(parent, id, shell, x, 2.171, -.255, 1.21, .057, .653, .018)
  box(parent, id, metal, x, 2.204, -.295, .97, .012, .435, .014)
  box(parent, id, frame, x + .55, 1.922, .48, .397, .131, .022, .014)
  box(parent, id, glassScreen(), x + .503, 1.922, .494, .236, .078, .009, .009, false)
  box(parent, id, led, x + .703, 1.925, .497, .028, .028, .011, .006, false)
  box(parent, id, paleBrass, x, 2.042, .473, .21, .018, .008, .005, false)
  box(parent, id, frame, x, 1.518, .493, 1.426, .015, .01, .002, false)
  box(parent, id, metal, x, 1.558, .493, .326, .031, .025, .006, false)

  const paperSurface = canvasSurface(500, 680)
  const sheet = face(parent, id, paperSurface, x, exitY + .019, .684, .70, .74)
  sheet.rotation.x = -Math.PI / 2
  sheet.name = 'output'
  sheet.userData.printedSheet = true
  const stack = Array.from({ length: 4 }, (_, index) => {
    const item = box(parent, id, page, x + .009 * index, exitY + .006 + .003 * index, .704 + .009 * index, .704, .005, .74, .002, false)
    item.visible = false
    return item
  })
  sheet.visible = false

  const report = new T.Group()
  report.position.set(-.962, 1.988, .087)
  report.rotation.x = -.15
  parent.add(report)
  box(report, id, frame, 0, 0, 0, 1.395, 1.274, .065, .032)
  box(report, id, brass, 0, .549, .038, 1.261, .021, .02, .007)
  const reportSurface = canvasSurface(720, 650)
  face(report, id, reportSurface, 0, -.01, .036, 1.271, 1.148)
  box(parent, id, metal, -.962, 1.38, -.052, 1.22, .041, .45, .021)
  const stand = new T.CylinderGeometry(.019, .033, .62, 10)
  for (const side of [-1, 1]) {
    const leg = mount(parent, id, stand, frame, -.962 + side * .545, 1.641, -.117)
    leg.rotation.x = .3
  }
  return { sheet, stack, reportSurface, paperSurface }
}

function glassScreen() {
  return standard('#243c40', .24, .2, { emissive: '#345b57', emissiveIntensity: .36 })
}

function reportList(surface, snapshot) {
  const { ctx, width, height } = surface
  ctx.fillStyle = '#f4eee0'
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#203b4a'
  ctx.fillRect(0, 0, width, 124)
  printText(ctx, '我的房间', 40, 78, 49, '#f8f4e9', 430, 720)
  ctx.textAlign = 'right'
  printText(ctx, (snapshot.resultCount ?? 0) + ' 份', width - 36, 79, 37, '#acd0da', 200, 650)
  ctx.textAlign = 'left'
  const entries = snapshot.reports ?? []
  if (!entries.length) {
    const message = snapshot.loading ? '正在读取房间' : snapshot.failures ? '房间暂未读取' : '暂无自定义房间'
    printText(ctx, message, 40, 222, 46, '#354750', 640, 630)
  }
  entries.slice(0, 3).forEach(({ name, template }, index) => {
    const baseline = 209 + index * 152
    printText(ctx, name, 41, baseline, 44, '#1d3442', 638, 640)
    printText(ctx, template, 41, baseline + 55, 33, '#685e51', 630)
    ctx.fillStyle = '#d3c6b5'
    ctx.fillRect(41, baseline + 78, 638, 2)
  })
  surface.map.needsUpdate = true
}

function printedCover(surface, file) {
  const { ctx, width, height } = surface
  ctx.fillStyle = '#fbf6e9'
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#254756'
  ctx.fillRect(0, 0, width, 62)
  printText(ctx, 'Moss · 自定义房间', 32, 45, 29, '#f5f0df', 430, 630)
  printText(ctx, file.name, 36, 182, 44, '#253a43', 428, 680)
  ctx.fillStyle = '#8aa2a6'
  ctx.fillRect(36, 224, 427, 2)
  printText(ctx, '使用模板', 37, 291, 27, '#64777a', 420)
  printText(ctx, file.template, 37, 354, 40, '#253a43', 428, 630)
  surface.map.needsUpdate = true
}

export function archive(library, delivery) {
  const parts = assembly()
  const wood = walnut()
  // Each cabinet gets separate material instances so editing its finish leaves the other intact.
  const materialSet = () => ({
    timber: standard('#ffffff', .51, .05, { map: wood, bumpMap: wood, bumpScale: .015 }),
    top: standard('#dcb59c', .38, .08, { map: wood, bumpMap: wood, bumpScale: .012 }),
    brass: standard('#c5a57d', .31, .68),
    paleBrass: standard('#ddc6a3', .28, .65),
    frame: standard('#23282c', .54, .19),
    glass: standard('#18262e', .25, .39),
    metal: standard('#4b5257', .49, .31),
    stone: standard('#a99c8c', .43, .1),
    shell: standard('#e2e0d7', .48, .05),
    page: standard('#f8f0de', .86),
    rubber: standard('#1b1f23', .89),
    led: standard('#78d7ac', .4, .06, { emissive: '#51ac82', emissiveIntensity: .69 }),
  })
  const libraryMaterials = materialSet()
  const deliveryMaterials = materialSet()
  cabinet(library, parts, libraryMaterials, 'history', 6.60, [
    { x: -2.596, w: 1.348 }, { x: -1.235, w: 1.348 },
    { x: .118, w: 1.348 }, { x: 1.35, w: 1.106, cut: true },
  ])
  cabinet(delivery, parts, deliveryMaterials, 'output', 4.10, [
    { x: -1.343, w: 1.317 }, { x: 0, w: 1.317, cut: true }, { x: 1.343, w: 1.317 },
  ])
  const rackSignals = storageRack(library, parts, libraryMaterials)
  const files = binders(library, parts, libraryMaterials)
  sculpture(library, parts, libraryMaterials)
  const { sheet, stack, reportSurface, paperSurface } = printStation(delivery, parts, deliveryMaterials)
  let latest
  let reportKey

  function update(data) {
    const working = data.activity === 'working'
    files.forEach((file, index) => file.update(data.names?.[index]))
    const file = data.reports?.[0]
    const nextKey = JSON.stringify([data.reports, data.resultCount, data.loading, data.failures])
    if (nextKey !== reportKey) {
      reportKey = nextKey
      reportList(reportSurface, data)
    }
    const key = file ? JSON.stringify([file.name, file.template]) : ''
    if (key !== latest) {
      latest = key
      sheet.visible = Boolean(file)
      if (file) printedCover(paperSurface, file)
    }
    stack.forEach((leaf, index) => { leaf.visible = sheet.visible && index + 1 < data.resultCount })
    rackSignals.forEach((material, index) => { material.emissiveIntensity = working ? .42 + index * .16 : .25 })
  }

  function frame(ageMs, reduced) {
    if (!sheet.visible) return
    const age = Number.isFinite(ageMs) ? ageMs : 1720
    const progress = reduced ? 1 : T.MathUtils.smoothstep(age, 40, 1720)
    sheet.position.z = T.MathUtils.lerp(.021, .714, progress)
    sheet.position.y = 1.728 + Math.sin(progress * Math.PI) * .018
    sheet.rotation.x = -Math.PI / 2 + (1 - progress) * .026
  }

  update({})
  return { update, frame }
}
