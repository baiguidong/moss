import * as T from '../../../ui/node_modules/three/build/three.module.js'

const CITY_EDGE = 11.57
const WATER_LEVEL = -13.3
const LAND_LEVEL = -12.8
const skyAngle = new T.Vector3(.936, .131, -.326).normalize()
const noHit = () => {}

function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

const atmosphere = /* glsl */ `
  uniform float night;
  uniform float rain;
  uniform vec3 sunDirection;

  float hash(vec2 p) {
    p = fract(p * vec2(.1031, .11369));
    p += dot(p, p.yx + 19.19);
    return fract((p.x + p.y) * p.x);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x),
      mix(hash(i + vec2(0., 1.)), hash(i + 1.), u.x), u.y);
  }
  vec3 horizon(vec3 dir) {
    float dusk = pow(max(dot(dir, sunDirection), 0.), 3.7);
    vec3 dry = mix(vec3(.43, .54, .64), vec3(.95, .66, .38), dusk);
    vec3 clear = mix(dry, vec3(.033, .053, .107), night);
    return mix(clear, mix(vec3(.34, .43, .49), vec3(.029, .044, .059), night), rain);
  }
  vec3 haze(vec3 color, vec3 point) {
    vec3 ray = point - cameraPosition;
    float distanceFog = (1. - exp(-length(ray) * (.0082 + .004 * rain)));
    float clearFog = mix(.64, .56, night);
    float depthFog = distanceFog * smoothstep(24., 133., length(ray)) * mix(clearFog, .84, rain);
    return mix(color, horizon(normalize(ray)), depthFog);
  }
`

function backdrop(group, state) {
  const material = new T.ShaderMaterial({
    uniforms: state,
    side: T.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vWorld = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorld;
      ${atmosphere}
      void main() {
        vec3 dir = normalize(vWorld - cameraPosition);
        float altitude = max(dir.y, 0.);
        float dotSun = max(dot(dir, sunDirection), 0.);
        float sunset = pow(dotSun, 11.);
        vec3 blue = mix(vec3(.30, .53, .76), vec3(.017, .039, .098), night);
        blue = mix(blue, mix(vec3(.22, .31, .37), vec3(.012, .024, .045), night), rain);
        vec3 color = mix(horizon(dir), blue, smoothstep(-.04, .58, altitude));
        vec2 cloudUV = vec2(atan(dir.z, dir.x) * 6., altitude * 6.);
        float fibers = .54 * noise(cloudUV * vec2(4.4, 11.4))
          + .28 * noise(cloudUV * vec2(11.1, 34.))
          + .18 * noise(cloudUV * vec2(22.2, 68.));
        float cloud = smoothstep(.47 - rain * .14, .70, fibers)
          * smoothstep(.006, .15, altitude) * (1. - smoothstep(.62, .91, altitude));
        vec3 litCloud = mix(vec3(.63, .71, .76), vec3(1.2, .86, .58), sunset);
        litCloud = mix(litCloud, mix(vec3(.28, .35, .41), vec3(.044, .064, .093), night), max(rain, night));
        color = mix(color, litCloud, cloud * .79);
        color += vec3(.39, .20, .064) * pow(dotSun, 135.) * (1. - night) * (1. - rain);
        color += vec3(2.1, 1.32, .68) * smoothstep(.99961, .99989, dotSun) * (1. - night) * (1. - rain * .96);
        gl_FragColor = vec4(color, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const dome = new T.Mesh(new T.SphereGeometry(188, 48, 32, Math.PI / 2, Math.PI), material)
  dome.position.set(CITY_EDGE, 1, 0)
  dome.name = 'window'
  dome.renderOrder = -2
  dome.raycast = noHit
  group.add(dome)
}

function endOfNearBank(z) {
  return 29.8 + 4.8 * Math.sin(.036 * z + .8) + 2.1 * Math.cos(.071 * z - .4)
}

function startOfFarBank(z) {
  return endOfNearBank(z) + 32 + 4.2 * Math.sin(.032 * z)
}

function ribbon(parent, material, level, left, right) {
  const positions = []
  const indices = []
  for (let segment = 0; segment <= 110; segment++) {
    const z = -190 + segment * 3.45
    positions.push(left(z), level, z, right(z), level, z)
    if (segment) {
      const i = segment * 2
      indices.push(i - 2, i, i - 1, i - 1, i, i + 1)
    }
  }
  const shape = new T.BufferGeometry()
  shape.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  shape.setIndex(indices)
  const mesh = new T.Mesh(shape, material)
  mesh.name = 'window'
  mesh.raycast = noHit
  parent.add(mesh)
}

function groundMaterial(state, color, water = false) {
  return new T.ShaderMaterial({
    uniforms: { ...state, surfaceColor: { value: new T.Color(color) } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vWorld = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 surfaceColor;
      uniform float time;
      varying vec3 vWorld;
      ${atmosphere}
      void main() {
        vec2 p = vWorld.xz;
        vec3 base = surfaceColor;
        ${water ? `
          float ripples = sin(p.x * 4.4 + p.y * .5 + noise(p * .49) * 6.7 + time * .76);
          ripples += .55 * sin(p.x * 7.5 - p.y * 1.25 + noise(p * .73) * 4.2 + time * 1.1);
          vec3 direction = normalize(vWorld - cameraPosition);
          float mirrorSun = max(dot(vec3(direction.x, -direction.y, direction.z), sunDirection), 0.);
          float shiver = pow(.5 + .28 * ripples, 2.1) * (.46 + .54 * noise(p * vec2(.31, 2.14)));
          base = mix(base, horizon(direction), .23 + .32 * pow(1. + direction.y, 3.));
          base += vec3(.18, .13, .076) * pow(mirrorSun, 13.) * (.42 + shiver) * (1.-night) * (1.-rain * .85);
          base += vec3(.095, .103, .112) * shiver * (.22 + rain * .41);
        ` : `
          base *= .80 + .29 * noise(p * .33) + .12 * noise(p * 1.3);
        `}
        base = mix(base, base * vec3(.37, .49, .82), night * .78);
        base = mix(base, base * vec3(.72, .85, .96), rain);
        gl_FragColor = vec4(haze(base, vWorld), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

function river(group, state) {
  const park = groundMaterial(state, '#464f43')
  const paths = groundMaterial(state, '#a59a84')
  const street = groundMaterial(state, '#6f6e69')
  const water = groundMaterial(state, '#4b6a73', true)
  ribbon(group, park, LAND_LEVEL, () => CITY_EDGE, endOfNearBank)
  ribbon(group, park, LAND_LEVEL, startOfFarBank, () => 201)
  ribbon(group, water, WATER_LEVEL, z => endOfNearBank(z) - .27, z => startOfFarBank(z) + .27)
  ribbon(group, paths, LAND_LEVEL + .014, z => endOfNearBank(z) - 1.05, endOfNearBank)
  ribbon(group, paths, LAND_LEVEL + .014, startOfFarBank, z => startOfFarBank(z) + 1.17)
  ribbon(group, street, LAND_LEVEL + .016, z => endOfNearBank(z) - 4.5, z => endOfNearBank(z) - 2.3)
  ribbon(group, street, LAND_LEVEL + .017, z => startOfFarBank(z) + 2.4, z => startOfFarBank(z) + 5.25)
}

function facadeMaterial(state) {
  return new T.ShaderMaterial({
    uniforms: state,
    vertexShader: /* glsl */ `
      attribute vec4 dimensions;
      attribute vec3 finishColor;
      varying vec3 vWorld;
      varying vec3 vLocal;
      varying vec3 vNormal;
      varying vec4 vDimensions;
      varying vec3 vFinish;
      void main() {
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.);
        vWorld = world.xyz;
        vLocal = position;
        vNormal = normal;
        vDimensions = dimensions;
        vFinish = finishColor;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorld;
      varying vec3 vLocal;
      varying vec3 vNormal;
      varying vec4 vDimensions;
      varying vec3 vFinish;
      ${atmosphere}
      void main() {
        float type = floor(vDimensions.w);
        float seed = fract(vDimensions.w);
        float side = abs(vNormal.x);
        vec2 surface = vec2(mix(vLocal.x, vLocal.z, side), vLocal.y) + .5;
        float width = mix(vDimensions.x, vDimensions.z, side);
        float curtain = step(.5, type) * (1. - step(1.5, type));
        float balconies = step(1.5, type);
        float floors = max(floor(vDimensions.y * (1.29 + curtain * .12 + balconies * .56)), 1.);
        vec2 unit = vec2(max(2., floor(width * (1.22 + curtain * .68 + balconies * .19))), floors);
        vec2 floorIndex = floor(surface * unit);
        vec2 cell = fract(surface * unit);
        vec2 aa = max(fwidth(surface * unit), vec2(.018));
        float sill = .31 - curtain * .23 - balconies * .01;
        float edge = .17 - curtain * .14 - balconies * .08;
        float lintel = .82 + curtain * .13 - balconies * .02;
        float vertical = smoothstep(edge - aa.x, edge + aa.x, cell.x) * (1. - smoothstep(1. - edge - aa.x, 1. - edge + aa.x, cell.x));
        float horizontal = smoothstep(sill - aa.y, sill + aa.y, cell.y) * (1. - smoothstep(lintel - aa.y, lintel + aa.y, cell.y));
        float randomWindow = hash(floorIndex + vec2(21.91, 77.51) * seed + vec2(side * 27.1, vNormal.z * 15.9));
        float cantilever = 1. - (1. - smoothstep(.03, .17, cell.y)) * balconies * .39;
        float glassMask = vertical * horizontal * (1. - abs(vNormal.y)) * (1. - smoothstep(.42, 1.25, max(aa.x, aa.y)));
        float daylight = 1. - night;
        vec3 lightGlass = mix(vec3(.075, .12, .17), vec3(.29, .32, .34), randomWindow * .76 + .10);
        float sunReflection = pow(max(dot(normalize(vWorld - cameraPosition), sunDirection), 0.), 15.);
        float reflectedFloor = .87 + .13 * cos(vWorld.y * .34 + seed * 4.17);
        lightGlass *= reflectedFloor;
        lightGlass += vec3(.18, .095, .045) * sunReflection * (.66 + .34 * randomWindow);
        lightGlass = mix(lightGlass, vec3(.134, .30, .41) + lightGlass * .32, curtain * .45);
        float windowLight = step(.61 + .14 * seed, randomWindow) * .70;
        vec3 nightGlass = mix(vec3(.014, .024, .046), vec3(.94, .58, .22), windowLight);
        vec3 glass = mix(lightGlass, nightGlass, night);
        vec3 stone = vFinish * cantilever * (.76 + .26 * noise(vWorld.xy * .13)) * (1.-curtain*.21);
        if (abs(vNormal.y) > .5) stone *= 1.14;
        float sunlit = max(dot(vNormal, normalize(vec3(.76, .47, -.32))), 0.);
        float ambient = mix(.58 + .25 * sunlit, .25, night);
        vec3 solid = mix(stone * ambient, glass * (.70 + sunlit * .20 * daylight), glassMask);
        solid = mix(solid, solid * vec3(.77, .91, 1.03), rain);
        gl_FragColor = vec4(haze(solid, vWorld), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

function skyline(group, state, rand) {
  const structures = []
  const palette = ['#a49b8d', '#7b8d9c', '#949897', '#87939c', '#afa597', '#a2a8ae', '#8f8b87', '#6c7d8b']
  const block = (x, y, z, w, h, d, type, finish = palette[Math.floor(rand() * palette.length)]) => {
    structures.push({ x, y, z, w, h, d, type, finish, seed: rand() })
  }
  const tower = (x, z, w, h, d, type, finish, stepped = false) => {
    block(x, LAND_LEVEL + h * .5, z, w, h, d, type, finish)
    block(x, LAND_LEVEL + h + .16, z, w + .035, .33, d + .035, type, finish)
    if (stepped) {
      block(x, LAND_LEVEL + h + .94, z, w * .70, 1.58, d * .68, type, finish)
      block(x + w * .12, LAND_LEVEL + h + 1.86, z, w * .27, .3, d * .36, type, finish)
    }
  }
  // Towers sit on staggered streets. Banks and bridge approaches stay open.
  for (let j = -18; j <= 17; j++) {
    for (let i = 0; i < 12; i++) {
      const z = j * 8.7 + (rand() - .5) * 1.62
      const x = 68 + i * 9.72 + (rand() - .5) * 2.32
      if (x < startOfFarBank(z) + 7.1 || rand() < .165) continue
      const w = 2.4 + rand() * 3.66
      const d = 2.32 + rand() * 3.29
      const h = 5.64 + rand() * 9.4 + Math.pow(rand(), 1.8) * (i > 4 ? 29.3 : 22.8)
      tower(x, z, w, h, d, Math.floor(rand() * 3), palette[Math.floor(rand() * palette.length)], rand() > .58)
    }
  }
  for (let j = -19; j <= 19; j++) {
    const z = j * 7.35 + rand()
    if (Math.abs(z + 32) < 7 || Math.abs(z - 31) < 7) continue
    const x = Math.max(16.8, endOfNearBank(z) - 10.0)
    tower(x, z, 3.9 + rand() * 2.9, 2.7 + Math.pow(rand(), 2.6) * 6.4, 4.3 + rand() * .9, 2, palette[j & 7], true)
  }
  // Distinct stepped towers establish landmarks when comparing the window angles.
  tower(79.2, -42.5, 6.68, 41.3, 7.09, 1, '#a6aaae', true)
  tower(104.5, -31.6, 7.0, 49.2, 6.73, 1, '#7890a3', true)
  block(104.2, LAND_LEVEL + 52.9, -32.0, .25, 5.1, .25, 1, '#99a8ac')
  tower(87.2, -12.15, 6.23, 29.0, 7.23, 0, '#b2a390', true)
  tower(90.2, 36.0, 5.11, 35.3, 7.76, 1, '#7d8b99', true)

  const ge = new T.BoxGeometry()
  const dims = new Float32Array(structures.length * 4)
  const colors = new Float32Array(structures.length * 3)
  const towers = new T.InstancedMesh(ge, facadeMaterial(state), structures.length)
  const body = new T.Object3D()
  structures.forEach(({ x, y, z, w, h, d, type, finish, seed }, i) => {
    body.position.set(x, y, z)
    body.scale.set(w, h, d)
    body.updateMatrix()
    towers.setMatrixAt(i, body.matrix)
    dims.set([w, h, d, type + seed], i * 4)
    new T.Color(finish).toArray(colors, i * 3)
  })
  ge.setAttribute('dimensions', new T.InstancedBufferAttribute(dims, 4))
  ge.setAttribute('finishColor', new T.InstancedBufferAttribute(colors, 3))
  towers.name = 'window'
  towers.raycast = noHit
  group.add(towers)
}

function basicInstances(group, geometry, color, parts) {
  const mesh = new T.InstancedMesh(geometry, new T.MeshBasicMaterial({ color }), parts.length)
  const object = new T.Object3D()
  for (const [i, [x, y, z, w, h, d, yaw = 0, tint = 0xffffff]] of parts.entries()) {
    object.position.set(x, y, z)
    object.rotation.y = yaw
    object.scale.set(w, h, d)
    object.updateMatrix()
    mesh.setMatrixAt(i, object.matrix)
    mesh.setColorAt(i, new T.Color(tint))
  }
  mesh.name = 'window'
  mesh.raycast = noHit
  group.add(mesh)
  return mesh.material
}

function riverDetails(group, rand) {
  const stonework = []
  const markings = []
  const girders = []
  const stems = []
  const canopies = []
  const lampHeads = []
  for (const z of [-32, 31]) {
    const start = endOfNearBank(z) - 5
    const end = startOfFarBank(z) + 5.6
    const x = (start + end) / 2
    const length = end - start
    const y = WATER_LEVEL + 2.25
    stonework.push([x, y, z, length, .43, 2.85])
    girders.push([x, y + .237, z, length - .31, .065, 2.21])
    for (const side of [-1, 1]) {
      const endpoint = side < 0 ? start : end
      for (let step = 0; step < 8; step++) {
        // A near-continuous slope built with short road segments under the bridge deck.
        const level = T.MathUtils.lerp(y + .264, LAND_LEVEL + .04, (step + 1) / 8)
        const streetX = endpoint + side * (step + .47) * .86
        stonework.push([streetX, (level + LAND_LEVEL) * .5, z, .89, Math.max(.08, level - LAND_LEVEL), 2.75])
        girders.push([streetX, level, z, .89, .042, 2.2])
      }
    }
    for (const side of [-1, 1]) {
      const edge = z + 1.29 * side
      stonework.push([x, y + .5, edge, length, .06, .095])
      girders.push([x, y + .33, edge, length, .048, .035])
      for (let bx = start + .4; bx < end; bx += 1.27) {
        girders.push([bx, y + .36, edge, .051, .28, .06])
      }
      for (let bx = start + 1.55; bx < end - 1; bx += 2.25) {
        markings.push([bx, y + .276, z + side * .36, .64, .008, .025])
      }
    }
    for (const step of [.18, .41, .64, .87]) {
      const bx = start + length * step
      stonework.push([bx, y - 1.17, z, 1.22, 2.0, 1.82])
      stonework.push([bx, y - .47, z, 1.82, .35, 2.18])
    }
  }
  for (let z = -159; z < 154; z += 2.74) {
    if (Math.abs(z + 32) < 4.2 || Math.abs(z - 31) < 4.2) continue
    for (const side of [-1, 1]) {
      const x = side < 0 ? endOfNearBank(z) - 1.44 : startOfFarBank(z) + 1.55
      const height = .84 + rand() * .73
      const shade = [0x55694c, 0x5c6c4d, 0x475a4b, 0x667151][Math.floor(rand() * 4)]
      stems.push([x, LAND_LEVEL + height * .36, z, .096, height * .76, .101])
      canopies.push([x, LAND_LEVEL + height, z, .65 + rand() * .32, .74 + rand() * .37, .71 + rand() * .35, rand() * 3.1, shade])
      canopies.push([x + .16, LAND_LEVEL + height + .18, z - .2, .51, .63, .56, rand() * 3.1, shade])
      canopies.push([x - .21, LAND_LEVEL + height - .15, z + .17, .48, .46, .53, rand() * 3.1, shade])
      if (Math.round(z) % 4 === 0) {
        const lampX = x - side * .82
        girders.push([lampX, LAND_LEVEL + .51, z + .71, .046, 1.02, .046])
        lampHeads.push([lampX, LAND_LEVEL + 1.03, z + .71, .16, .08, .14])
      }
    }
  }
  const stone = basicInstances(group, new T.BoxGeometry(), 0x908f86, stonework)
  const rail = basicInstances(group, new T.BoxGeometry(), 0x595c58, girders)
  const paint = basicInstances(group, new T.BoxGeometry(), 0xc7bf9f, markings)
  const trees = basicInstances(group, new T.IcosahedronGeometry(.5, 1), 0xe6e7dd, canopies)
  const bark = basicInstances(group, new T.CylinderGeometry(.37, .56, 1, 6), 0x514839, stems)
  const lamps = basicInstances(group, new T.BoxGeometry(), 0xada694, lampHeads)
  const defaults = [stone, rail, paint, trees, bark].map(material => [material, material.color.clone()])
  return night => {
    const multiplier = night ? .29 : 1
    for (const [material, color] of defaults) material.color.copy(color).multiplyScalar(multiplier)
    lamps.color.setHex(night ? 0xffc86d : 0xada694)
  }
}

function rainAtWindow(group, rand) {
  const count = 452
  const points = new Float32Array(count * 6)
  const drops = Array.from({ length: count }, () => ({
    x: CITY_EDGE + .075 + rand() * 1.85,
    z: -9.9 + rand() * 19.8,
    offset: rand() * 8.8,
    speed: 3.7 + rand() * 3.1,
    length: .08 + rand() * .18,
  }))
  const geometry = new T.BufferGeometry()
  const position = new T.BufferAttribute(points, 3).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  const material = new T.LineBasicMaterial({
    color: 0xc4e5f7, transparent: true, depthWrite: false, opacity: .44,
  })
  const mesh = new T.LineSegments(geometry, material)
  mesh.name = 'window'
  mesh.visible = false
  mesh.frustumCulled = false
  mesh.raycast = noHit
  mesh.renderOrder = 2
  group.add(mesh)
  return {
    update(raining, dark) {
      mesh.visible = raining
      material.opacity = dark ? .56 : .39
    },
    frame(time) {
      if (!mesh.visible) return
      for (const [i, { x, z, offset, speed, length }] of drops.entries()) {
        const n = i * 6
        const y = 8.5 - (offset + speed * time) % 8.8
        points[n] = x
        points[n + 1] = y
        points[n + 2] = z
        points[n + 3] = x + .01
        points[n + 4] = y - length
        points[n + 5] = z - length * .19
      }
      position.needsUpdate = true
    },
  }
}

/** Perspective city, visible through the right wall. The architecture owns cutaway. */
export function city(windows) {
  const group = new T.Group()
  windows.add(group)
  const rand = seeded(165922)
  const state = {
    night: { value: 0 },
    rain: { value: 0 },
    time: { value: 0 },
    sunDirection: { value: skyAngle },
  }
  backdrop(group, state)
  river(group, state)
  skyline(group, state, rand)
  const setLights = riverDetails(group, rand)
  const weather = rainAtWindow(group, rand)
  let night
  let raining

  return {
    update(data) {
      const nextNight = Boolean(data.night)
      const nextRain = Boolean(data.rain)
      if (night === nextNight && raining === nextRain) return
      night = nextNight
      raining = nextRain
      state.night.value = Number(night)
      state.rain.value = Number(raining)
      setLights(night)
      weather.update(raining, night)
      weather.frame(state.time.value)
    },
    frame(time) {
      if (state.time.value === time) return
      state.time.value = time
      if (windows.visible) weather.frame(time)
    },
  }
}
