import * as T from '../../../ui/node_modules/three/build/three.module.js'

const SKYLINE_ROOM = { halfWidth: 11.5, halfDepth: 10, ceiling: 8.3 }
const noHit = () => {}

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function texture(doc, width, height, paint) {
  const canvas = doc.createElement('canvas')
  canvas.width = width
  canvas.height = height
  paint(canvas.getContext('2d'), width, height)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}

function noiseGrid(width, height, rand) {
  const values = Float32Array.from({ length: width * height }, rand)
  return (u, v) => {
    const x = u * width
    const y = v * height
    const floorX = Math.floor(x)
    const floorY = Math.floor(y)
    const i = (floorX % width + width) % width
    const j = (floorY % height + height) % height
    const nextI = (i + 1) % width
    const nextJ = (j + 1) % height
    const du = x - floorX
    const dv = y - floorY
    const s = du * du * (3 - 2 * du)
    const t = dv * dv * (3 - 2 * dv)
    return T.MathUtils.lerp(
      T.MathUtils.lerp(values[j * width + i], values[j * width + nextI], s),
      T.MathUtils.lerp(values[nextJ * width + i], values[nextJ * width + nextI], s),
      t,
    )
  }
}

function walnutTexture(doc) {
  return texture(doc, 512, 512, (ctx, width, height) => {
    const rand = random(9031)
    const pores = noiseGrid(204, 11, rand)
    const broad = noiseGrid(25, 5, rand)
    const veneer = noiseGrid(7, 2, rand)
    const distortion = noiseGrid(12, 7, rand)
    const pixels = ctx.createImageData(width, height)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const u = x / width
        const v = y / height
        const warped = u + .055 * distortion(u, v) + .015 * Math.sin(v * Math.PI * 2 + u * 2)
        const grain = .57 + .22 * veneer(u, v) + .17 * broad(warped, v) + .13 * pores(warped, v) - .033 * rand()
        const index = (y * width + x) * 4
        pixels.data[index] = 125 * grain
        pixels.data[index + 1] = 84 * grain
        pixels.data[index + 2] = 58 * grain
        pixels.data[index + 3] = 255
      }
    }
    ctx.putImageData(pixels, 0, 0)
  })
}

function stoneTexture(doc) {
  return texture(doc, 1024, 1024, (ctx, width, height) => {
    const rand = random(57)
    const clouds = noiseGrid(15, 14, rand)
    const veins = noiseGrid(9, 8, rand)
    const flecks = noiseGrid(62, 51, rand)
    const tiles = Array.from({ length: 9 }, () => rand() * 11 - 5.5)
    const pixels = ctx.createImageData(width, height)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const u = x / width
        const v = y / height
        const column = Math.floor(u * 3)
        const row = Math.floor(v * 3)
        const turn = (column + row) % 2 === 0 ? 1 : -1
        const cloud = clouds(u, v)
        const grain = flecks(u, v)
        const fracture = Math.abs(Math.sin(u * 27 + turn * v * 18 + 5 * veins(u, v) + cloud * 1.6))
        const white = 14 * Math.exp(-fracture * 19)
        const edge = Math.min((u * 3) % 1, 1 - (u * 3) % 1, (v * 3) % 1, 1 - (v * 3) % 1)
        let shade = 139 + 31 * cloud + 8 * grain + rand() * 4 + white + tiles[row * 3 + column]
        if (edge < .0025) shade *= .75
        else if (edge < .006) shade += 7
        const index = (y * width + x) * 4
        pixels.data[index] = shade + 8
        pixels.data[index + 1] = shade + 4
        pixels.data[index + 2] = shade - 3
        pixels.data[index + 3] = 255
      }
    }
    ctx.putImageData(pixels, 0, 0)
  })
}

function landscape(doc) {
  return texture(doc, 900, 680, (ctx, width, height) => {
    const rand = random(2402)
    ctx.fillStyle = '#eadfc7'
    ctx.fillRect(0, 0, width, height)
    for (let i = 0; i < 75000; i++) {
      ctx.fillStyle = i % 2 ? '#7353300a' : '#fffcf217'
      ctx.fillRect(rand() * width, rand() * height, rand() * 3 + .3, rand() * 1.4 + .1)
    }
    const mountains = [
      { ground: 403, amplitude: 205, x: 550, width: 415, color: '#969482', opacity: .37 },
      { ground: 476, amplitude: 275, x: 290, width: 290, color: '#777d72', opacity: .52 },
      { ground: 590, amplitude: 270, x: 745, width: 425, color: '#5c685f', opacity: .62 },
      { ground: 624, amplitude: 167, x: 75, width: 237, color: '#43554c', opacity: .76 },
      { ground: 708, amplitude: 91, x: 555, width: 354, color: '#37473d', opacity: .79 },
    ]
    for (const [index, mountain] of mountains.entries()) {
      const ridge = noiseGrid(36, 2, rand)
      const form = noiseGrid(13, 2, rand)
      const line = []
      const mist = ctx.createLinearGradient(0, mountain.ground - mountain.amplitude, 0, mountain.ground)
      mist.addColorStop(0, mountain.color)
      mist.addColorStop(.57, mountain.color)
      mist.addColorStop(1, mountain.color + '06')
      ctx.globalAlpha = mountain.opacity
      ctx.fillStyle = mist
      ctx.beginPath()
      ctx.moveTo(0, mountain.ground)
      for (let x = 0; x <= width; x += 3) {
        const envelope = Math.max(0, 1 - Math.abs(x - mountain.x) / mountain.width)
        const peak = Math.pow(envelope, .62) * (.5 + .48 * form(x / width, .2))
        const y = mountain.ground - mountain.amplitude * (peak + .2 * ridge(x / width, .2) * envelope)
        ctx.lineTo(x, y)
        line.push(y)
      }
      ctx.lineTo(width, mountain.ground)
      ctx.closePath()
      ctx.fill()
      ctx.globalAlpha = 1
      for (let i = 0; i < 2000; i++) {
        const local = Math.floor(rand() * (line.length - 1))
        const x = 3 * local
        const y = line[local] + rand() * mountain.amplitude * .49
        if (y >= mountain.ground) continue
        const root = rand() * 23
        const strokeX = (index % 2 ? -1 : 1) * root
        ctx.strokeStyle = i % 3 ? mountain.color + '26' : '#eaddc32d'
        ctx.lineWidth = rand() * 1.7 + .3
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.quadraticCurveTo(x + strokeX * .28, y + root * .55, x + strokeX, y + root)
        ctx.stroke()
      }
    }
    ctx.strokeStyle = '#87473799'
    ctx.lineWidth = 2.7
    ctx.strokeRect(width - 120, height - 114, 27, 27)
    ctx.fillStyle = '#87473799'
    ctx.fillRect(width - 114, height - 108, 4, 17)
    ctx.fillRect(width - 106, height - 108, 10, 4)
    ctx.fillRect(width - 106, height - 99, 8, 8)
  })
}

function box(parent, name, material, x, y, z, w, h, d, shadow = false) {
  const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), material)
  mesh.name = name
  mesh.position.set(x, y, z)
  mesh.receiveShadow = true
  mesh.castShadow = shadow
  parent.add(mesh)
  return mesh
}

function plane(parent, name, material, x, y, z, w, h, rotationX = 0, rotationY = 0) {
  const mesh = new T.Mesh(new T.PlaneGeometry(w, h), material)
  mesh.name = name
  mesh.position.set(x, y, z)
  mesh.rotation.set(rotationX, rotationY, 0, 'YXZ')
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function recessedLight(parent, materials, x, y, z, radius) {
  const trim = new T.Mesh(new T.CylinderGeometry(radius, radius * .98, .032, 24), materials.trim)
  trim.name = 'light'
  trim.position.set(x, y, z)
  const lens = new T.Mesh(new T.CircleGeometry(radius * .7, 24), materials.lens)
  lens.name = 'light'
  lens.position.y = -.017
  lens.rotation.x = Math.PI / 2
  trim.add(lens)
  parent.add(trim)
}

function ceilingDetails(ceiling, thisRoom, material) {
  const { halfWidth, halfDepth, ceiling: height } = thisRoom
  const ceilingWidth = halfWidth * 2 + .5
  const ceilingDepth = halfDepth * 2 + .4
  const insetX = halfWidth - 1.77
  const insetZ = halfDepth - 1.68
  const centerW = 2 * insetX
  const centerD = 2 * insetZ
  box(ceiling, 'decor', material.plaster, 0, height + .13, 0, ceilingWidth, .26, ceilingDepth)
  for (const sign of [-1, 1]) {
    const depthCenter = sign * (halfDepth - .85)
    const widthCenter = sign * (halfWidth - .88)
    box(ceiling, 'decor', material.plaster, 0, height - .38, depthCenter, ceilingWidth, .30, 1.76)
    box(ceiling, 'decor', material.plaster, widthCenter, height - .38, 0, 1.78, .30, centerD)
    box(ceiling, 'decor', material.lip, 0, height - .30, sign * (insetZ - .17), centerW + .3, .12, .25)
    box(ceiling, 'decor', material.lip, sign * (insetX - .17), height - .30, 0, .25, .12, centerD - .35)
    box(ceiling, 'light', material.cove, 0, height - .21, sign * (insetZ - .18), centerW - .34, .048, .10)
    box(ceiling, 'light', material.cove, sign * (insetX - .18), height - .21, 0, .10, .048, centerD - .34)
    for (const x of [-8.9, -4.75, 0, 4.75, 8.9]) {
      recessedLight(ceiling, material, x, height - .535, depthCenter, .099)
    }
    for (const z of [-5.75, -2.0, 2.0, 5.75]) {
      recessedLight(ceiling, material, widthCenter, height - .535, z, .099)
    }
    const profileX = sign * (insetX - .58)
    const profileZ = sign * (insetZ - .57)
    for (const step of [0, .065, .13]) {
      box(ceiling, 'decor', material.trim, profileX - sign * step, height - .007, 0, .017, .021, centerD - 1)
      box(ceiling, 'decor', material.trim, 0, height - .007, profileZ - sign * step, centerW - 1, .021, .017)
    }
    box(ceiling, 'decor', material.trim, 0, height - .023, sign * (insetZ - 1.38), 11.8, .039, .19)
    box(ceiling, 'light', material.lens, 0, height - .049, sign * (insetZ - 1.38), 11.68, .017, .075)
  }
}

function walnutWall(front, back, material) {
  const { halfDepth, ceiling } = SKYLINE_ROOM
  const panelWidth = 1.275
  for (const [wall, sign] of [[front, -1], [back, 1]]) {
    const z = sign * halfDepth
    box(wall, 'decor', material.dark, 0, ceiling / 2, z, 23.20, ceiling, .36, true)
    for (let i = 0; i < 18; i++) {
      const x = (i - 8.5) * panelWidth
      const finish = material.wood[i % material.wood.length]
      const veneer = box(wall, 'decor', finish, x, 4.14, z - sign * .235, panelWidth - .019, 8.19, .095)
      if (i % 2 === 0) veneer.rotation.z = Math.PI
    }
    box(wall, 'decor', material.trim, 0, .102, z - sign * .311, 23.03, .204, .061)
    box(wall, 'decor', material.trim, 0, 8.07, z - sign * .309, 23.03, .075, .061)
  }
  // Recessed stone and bronze trim frame the entrance on the reverse wall.
  box(back, 'decor', material.trim, 0, 2.45, 9.638, 4.65, 4.9, .103)
  box(back, 'decor', material.stonePanel, 0, 2.43, 9.559, 4.43, 4.86, .096)
  for (const side of [-1, 1]) {
    box(back, 'decor', material.wood[0], 1.062 * side, 2.306, 9.474, 2.078, 4.52, .105)
    box(back, 'decor', material.dark, .32 * side, 2.23, 9.385, .15, .61, .104)
    box(back, 'decor', material.brass, .32 * side, 2.24, 9.309, .065, .51, .068)
    box(back, 'decor', material.trim, 2.23 * side, 2.44, 9.497, .052, 4.82, .12)
    box(back, 'light', material.lens, 2.335 * side, 2.45, 9.624, .025, 4.77, .012)
  }
  box(back, 'decor', material.trim, 0, 4.655, 9.492, 4.51, .058, .114)
}

function stoneWall(left, material, art) {
  box(left, 'decor', material.dark, -11.62, 4.15, 0, .42, 8.3, 20.42, true)
  for (let i = 0; i < 9; i++) {
    for (let j = 0; j < 3; j++) {
      const panel = j === 0 ? material.stonePanel : material.plaster
      box(left, 'decor', panel, -11.36, 1.377 + j * 2.76, (i - 4) * 2.237, .13, 2.745, 2.222)
    }
  }
  box(left, 'decor', material.trim, -11.274, .11, 0, .074, .22, 20.14)
  for (const z of [-9.61, 9.61]) {
    box(left, 'decor', material.wood[0], -11.22, 4.15, z, .39, 8.3, .77)
    box(left, 'decor', material.brass, -10.995, 4.15, z * .944, .032, 8.3, .031)
  }
  box(left, 'decor', material.wood[1], -11.173, 3.71, -1.82, .235, 3.97, 5.24)
  box(left, 'decor', material.trim, -11.032, 3.71, -1.82, .056, 3.84, 5.12)
  plane(left, 'decor', art, -10.998, 3.71, -1.82, 4.995, 3.715, 0, Math.PI / 2)
}

const WINDOW_BREAKS = [-9.64, -6.448, -3.224, 0, 3.224, 6.448, 9.64]

function glazing(doc, windows, material) {
  box(windows, 'window', material.stonePanel, 11.54, .21, 0, .51, .42, 20.02)
  box(windows, 'window', material.stonePanel, 11.54, 8.16, 0, .51, .28, 20.02)
  box(windows, 'window', material.stonePanel, 11.49, .426, 0, .62, .037, 20)
  for (const y of [.49, 7.965]) {
    box(windows, 'window', material.trim, 11.43, y, 0, .29, .115, 19.62)
    box(windows, 'window', material.brass, 11.266, y, 0, .025, .024, 19.62)
  }
  for (const z of WINDOW_BREAKS) {
    box(windows, 'window', material.trim, 11.48, 4.24, z, .36, 7.55, .14)
    box(windows, 'window', material.satin, 11.278, 4.24, z, .045, 7.55, .089)
    for (const offset of [-.067, .067]) {
      box(windows, 'window', material.brass, 11.243, 4.24, z + offset, .021, 7.55, .013)
    }
  }
  for (const z of [-9.84, 9.84]) {
    box(windows, 'window', material.stonePanel, 11.48, 4.15, z, .49, 8.3, .34)
  }
  const reflections = texture(doc, 148, 360, (ctx, w, h) => {
    const diagonal = ctx.createLinearGradient(w * .05, h, w * .94, -h * .17)
    diagonal.addColorStop(0, '#e4f1f521')
    diagonal.addColorStop(.21, '#dae7f301')
    diagonal.addColorStop(.63, '#b3c7d407')
    diagonal.addColorStop(.73, '#fff7de00')
    diagonal.addColorStop(.93, '#fff3d623')
    diagonal.addColorStop(1, '#f8e3bc12')
    ctx.fillStyle = diagonal
    ctx.fillRect(0, 0, w, h)
    const rim = ctx.createLinearGradient(0, 0, w, 0)
    rim.addColorStop(0, '#272c3d52')
    rim.addColorStop(.035, '#899fb51c')
    rim.addColorStop(.086, '#899fb500')
    rim.addColorStop(.94, '#899fb500')
    rim.addColorStop(1, '#8f9b9a26')
    ctx.fillStyle = rim
    ctx.fillRect(0, 0, w, h)
  })
  const glass = new T.MeshBasicMaterial({ map: reflections, transparent: true, depthWrite: false })
  for (let i = 0; i < WINDOW_BREAKS.length - 1; i++) {
    const from = WINDOW_BREAKS[i]
    const to = WINDOW_BREAKS[i + 1]
    const pane = plane(windows, 'window', glass, 11.514, 4.223, (from + to) / 2, to - from - .13, 7.5, 0, -Math.PI / 2)
    pane.renderOrder = 4
  }
}

function floorDaylight(doc, floor) {
  const map = texture(doc, 256, 512, (ctx, width, height) => {
    const cross = ctx.createLinearGradient(0, 0, width, 0)
    cross.addColorStop(0, '#ffffff00')
    cross.addColorStop(.05, '#ffffffff')
    cross.addColorStop(.95, '#ffffffff')
    cross.addColorStop(1, '#ffffff00')
    ctx.fillStyle = cross
    ctx.fillRect(0, 0, width, height)
    const depth = ctx.createLinearGradient(0, 0, 0, height)
    depth.addColorStop(0, '#ffffff00')
    depth.addColorStop(.045, '#ffffffa9')
    depth.addColorStop(.89, '#ffffffff')
    depth.addColorStop(1, '#ffffff2f')
    ctx.globalCompositeOperation = 'destination-in'
    ctx.fillStyle = depth
    ctx.fillRect(0, 0, width, height)
  })
  const material = new T.MeshBasicMaterial({
    color: 0xffdeb0, map, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  })
  // Project the window openings onto the floor along the sunlight vector.
  for (let i = 0; i < WINDOW_BREAKS.length - 1; i++) {
    const from = WINDOW_BREAKS[i] + .093
    const to = WINDOW_BREAKS[i + 1] - .093
    const corner = (y, z) => [11.38 - y * 1.625, .009, z + y * .575]
    const geo = new T.BufferGeometry()
    const points = [
      ...corner(.48, from), ...corner(.48, to),
      ...corner(7.92, from), ...corner(7.92, to),
    ]
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2))
    geo.setIndex([0, 2, 1, 2, 3, 1])
    // Keep the projected light within the floor when it crosses the entrance wall.
    material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWindowLight;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWindowLight = position;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWindowLight;')
        .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\ndiffuseColor.a *= 1.0 - smoothstep(9.97, 10.00, vWindowLight.z);')
    }
    const mesh = new T.Mesh(geo, material)
    mesh.name = 'decor'
    mesh.raycast = noHit
    floor.add(mesh)
  }
  return material
}

function stoneFloor(parent, map) {
  const material = new T.MeshStandardMaterial({
    color: 0xffffff, map, bumpMap: map, bumpScale: .026, roughness: .36, metalness: .07,
  })
  const reflection = { value: new T.Color(0xf4c288).multiplyScalar(.17) }
  material.onBeforeCompile = shader => {
    shader.uniforms.windowReflection = reflection
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFloorWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloorWorld = (modelMatrix * vec4(transformed, 1.)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFloorWorld;\nuniform vec3 windowReflection;')
      .replace('#include <opaque_fragment>', /* glsl */ `
        vec3 reflectedRay = reflect(normalize(vFloorWorld - cameraPosition), vec3(0., 1., 0.));
        float distanceToWindow = (11.51 - vFloorWorld.x) / max(reflectedRay.x, .001);
        vec3 windowHit = vFloorWorld + reflectedRay * distanceToWindow;
        float vertical = smoothstep(.39, 1.31, windowHit.y) * (1. - smoothstep(6.95, 8.24, windowHit.y));
        float horizontal = 1. - smoothstep(9.16, 9.72, abs(windowHit.z));
        float panes = smoothstep(.012, .15, abs(fract(windowHit.z / 3.224 + .5) - .5));
        float angle = .31 + .69 * pow(1. - reflectedRay.y, 2.);
        float fade = 1. - smoothstep(18., 27., distanceToWindow);
        outgoingLight += windowReflection * vertical * horizontal * panes * angle * fade
          * step(.01, reflectedRay.x) * step(0., distanceToWindow);
        #include <opaque_fragment>
      `)
  }
  const { halfWidth, halfDepth } = SKYLINE_ROOM
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(4, 4)
  plane(parent, 'decor', material, 0, 0, 0, halfWidth * 2 + .25, halfDepth * 2 + .2, -Math.PI / 2)
  return reflection.value
}

/** Fixed shell. City and rain attach to the origin-aligned right wall group. */
export function architecture(scene, doc = document) {
  const front = new T.Group()
  const back = new T.Group()
  const left = new T.Group()
  const windows = new T.Group()
  const ceiling = new T.Group()
  const floor = new T.Group()
  scene.add(front, back, left, windows, ceiling, floor)

  const timber = walnutTexture(doc)
  const minerals = stoneTexture(doc)
  const material = {
    wood: [0xffffff, 0xf6e6cc, 0xe4d2bc, 0xf5eedf, 0xeee1d8].map(color => new T.MeshStandardMaterial({
      color, map: timber, bumpMap: timber, bumpScale: .011, roughness: .48, metalness: .04,
    })),
    dark: new T.MeshStandardMaterial({ color: 0x302923, roughness: .69 }),
    trim: new T.MeshStandardMaterial({ color: 0x44413e, metalness: .58, roughness: .33 }),
    satin: new T.MeshStandardMaterial({ color: 0x6b6660, metalness: .49, roughness: .37 }),
    brass: new T.MeshStandardMaterial({ color: 0xa98e64, metalness: .57, roughness: .30 }),
    plaster: new T.MeshStandardMaterial({ color: 0xe4ddd3, roughness: .91 }),
    stonePanel: new T.MeshStandardMaterial({ color: 0xc2b5a3, roughness: .71 }),
    lip: new T.MeshStandardMaterial({ color: 0xe4d6be, emissive: 0xe9a757, emissiveIntensity: .23, roughness: .65 }),
    lens: new T.MeshStandardMaterial({ color: 0x7c6551, emissive: 0xffd5a0, emissiveIntensity: 1.6, roughness: .36 }),
    cove: new T.MeshStandardMaterial({ color: 0xb59057, emissive: 0xffca84, emissiveIntensity: 1.8 }),
  }
  const art = new T.MeshStandardMaterial({ map: landscape(doc), roughness: .87 })
  const reflection = stoneFloor(floor, minerals)
  const highlights = floorDaylight(doc, floor)
  walnutWall(front, back, material)
  stoneWall(left, material, art)
  glazing(doc, windows, material)
  ceilingDetails(ceiling, SKYLINE_ROOM, material)

  return {
    windows,
    cutaway(cam) {
      const { x, y, z } = cam.position
      front.visible = z > -9.63
      back.visible = z < 9.59
      left.visible = x > -11.08
      windows.visible = x < 11.18
      ceiling.visible = y < 7.71
    },
    update(data) {
      material.plaster.color.setHex([0xe4ddd3,0xd5d9bd,0xbccfca][data.theme ?? 0])
      material.stonePanel.color.setHex([0xc2b5a3,0x8f9f84,0x7c9f9d][data.theme ?? 0])
      const strength = T.MathUtils.clamp((data.brightness ?? 45) / 100, 0, 1)
      material.lens.emissiveIntensity = 3.3 * strength
      material.cove.emissiveIntensity = 3.9 * strength
      material.lip.emissiveIntensity = .72 * strength
      highlights.opacity = data.night ? 0 : data.rain ? .014 : .21
      reflection.setHex(data.rain || data.night ? 0xadc6db : 0xf4c288)
        .multiplyScalar(data.night ? .071 : data.rain ? .17 : .30)
    },
  }
}
