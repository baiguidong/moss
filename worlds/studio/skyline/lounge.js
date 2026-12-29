import * as T from '../../../ui/node_modules/three/build/three.module.js';
import { RoundedBoxGeometry } from '../../../ui/node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from '../../../ui/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js';

function canvasTexture(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  paint(context, width, height);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return { context, texture };
}

function grains() {
  let seed = 631;
  function random() {
    seed = seed * 16807 % 2147483647;
    return seed / 2147483647;
  }
  function materialTexture(width, height, pixel) {
    return canvasTexture(width, height, (ctx, w, h) => {
      const image = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = 4 * (y * w + x);
          const value = pixel(x, y);
          image.data[i] = value[0];
          image.data[i + 1] = value[1];
          image.data[i + 2] = value[2];
          image.data[i + 3] = 255;
        }
      }
      ctx.putImageData(image, 0, 0);
    }).texture;
  }
  const hide = materialTexture(320, 256, (x, y) => {
    const pebble = Math.sin(x * 1.192 + y * .43) * Math.cos(y * 1.87 - x * .134);
    const grain = 16 * pebble + 8 * random() + 5 * Math.cos(x * .028 + y * .066);
    return [215 + grain, 209 + grain, 203 + grain];
  });
  const wood = materialTexture(768, 384, (x, y) => {
    const wave = y + 9 * Math.sin(x * .007 + y * .03) + 2 * Math.sin(x * .014 + y * .021);
    const grain = 10 * Math.sin(wave * .09) + 8 * Math.cos(wave * .31) + 4 * Math.sin(wave * 1.74)
      + 9 * Math.sin(x * .005 + y * .007) - 5 * random();
    return [118 + grain, 75 + .87 * grain, 48 + .76 * grain];
  });
  const rug = materialTexture(1024, 640, (x, y) => {
    const d = Math.min(x, y, 1023 - x, 639 - y);
    const border = d < 4 ? -34 : d < 27 ? -18 : d < 30 ? 10 : d < 33 ? -21 : 0;
    const weave = 12 * (x % 2 ? Math.sin(y * Math.PI / 2) : Math.cos(y * Math.PI / 2));
    const grain = Math.sin(y * .133 + x * .078) * 3 + (random() - .5) * 26 + weave + border;
    return [158 + grain, 147 + grain, 133 + grain];
  });
  return { hide, wood, rug };
}

function model(parent) {
  const batches = new Map();
  function add(material, geometry, position, rotation, name = 'today') {
    if (geometry.index) {
      const expanded = geometry.toNonIndexed();
      geometry.dispose();
      geometry = expanded;
    }
    if (rotation) geometry.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rotation)));
    geometry.translate(...position);
    const key = name + material.id;
    if (!batches.has(key)) batches.set(key, { material, name, parts: [] });
    batches.get(key).parts.push(geometry);
  }
  function box(material, size, position, radius, rotation, name) {
    add(material, new RoundedBoxGeometry(...size, 2, radius), position, rotation, name);
  }
  function cylinder(material, sizes, position, name) {
    add(material, new T.CylinderGeometry(...sizes, 32), position, undefined, name);
  }
  function lathe(material, profile, position, scaleX = 1, name) {
    const geometry = new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), 72);
    geometry.scale(scaleX, 1, 1);
    const uv = geometry.getAttribute('uv');
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const r = Math.max(...profile.map(([radius]) => radius));
    // Preserve continuous grain on the tabletop and across its bevel.
    if (scaleX !== 1) {
      for (let i = 0; i < uv.count; i++) {
        if (Math.abs(normals.getY(i)) > .45) {
          uv.setXY(i, .5 + positions.getX(i) / (scaleX * 2 * r), .5 + positions.getZ(i) / (2 * r));
        }
      }
    }
    add(material, geometry, position, undefined, name);
  }
  function tube(material, points, radius, name, closed = false) {
    const path = new T.CatmullRomCurve3(points.map(point => new T.Vector3(...point)), closed);
    add(material, new T.TubeGeometry(path, Math.max(12, points.length * 4), radius, 5, closed), [0, 0, 0], undefined, name);
  }
  function commit() {
    for (const { material, name, parts } of batches.values()) {
      const mesh = new T.Mesh(mergeGeometries(parts), material);
      mesh.name = name;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      parts.forEach(geometry => geometry.dispose());
    }
  }
  return { add, box, cylinder, lathe, tube, commit };
}

function seat(parent, width, materials, pillows) {
  const pieces = model(parent);
  const { base, cushion, piping, wood } = materials;
  const depth = 1.78;
  const armWidth = width <= 2 ? .23 : .35;
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      pieces.cylinder(wood, [.079, .048, .174], [x * (width / 2 - .16), .09, z * .71]);
    }
  }
  pieces.box(base, [width, .39, depth], [0, .355, -.015], .10);
  pieces.box(base, [width - .02, 1.03, .3], [0, .88, -.735], .114, [-.1, 0, 0]);
  for (const sign of [-1, 1]) {
    const x = sign * (width - armWidth) / 2;
    pieces.box(base, [armWidth, .81, 1.73], [x, .70, .005], .106);
    pieces.box(cushion, [armWidth * .98, .162, 1.55], [x, 1.074, .01], .079);
    pieces.tube(piping, [[x,1.066,-.754],[x + sign * armWidth * .38,1.06,-.678],
      [x + sign * armWidth * .39,1.061,.697],[x + sign * armWidth * .27,1.061,.774],[x,1.058,.804]], .006);
  }
  const seats = width > 2 ? 3 : 1;
  const cell = (width - 2 * armWidth - .018) / seats;
  for (let i = 0; i < seats; i++) {
    const x = (i - (seats - 1) / 2) * cell;
    const half = cell / 2 - .022;
    pieces.box(cushion, [cell - .026, .24, 1.37], [x, .612, .159], .109);
    pieces.tube(piping, [[x-half+.031,.62,.737],[x-half+.077,.61,.816],
      [x+half-.078,.61,.816],[x+half-.034,.62,.735]], .007);
    pieces.box(cushion, [cell - .035, .757, .31], [x, 1.044, -.505], .139, [-.13, 0, 0]);
    pieces.tube(piping, [[x-half+.05,1.184,-.515],[x-half+.095,1.372,-.525],
      [x+half-.092,1.379,-.531],[x+half-.048,1.174,-.521]], .007);
  }
  pillows.forEach(({ x, angle, material, size }) => {
    pieces.box(material, [size, size * .95, .238], [x, .923, -.208], .118, [-.22, .13, angle]);
  });
  pieces.commit();
}

export function lounge(salon, table) {
  const { hide, wood, rug } = grains();
  const base = new T.MeshPhysicalMaterial({
    color: 0x392c25, map: hide, bumpMap: hide, bumpScale: .006,
    roughness: .53, clearcoat: .18, clearcoatRoughness: .57,
  });
  const cushion = base.clone();
  cushion.color.set(0x4b3b32);
  const piping = new T.MeshStandardMaterial({ color: 0x615044, roughness: .72 });
  const walnut = new T.MeshPhysicalMaterial({
    map: wood, bumpMap: wood, bumpScale: .012, roughness: .36, clearcoat: .19, clearcoatRoughness: .45,
  });
  const bronze = new T.MeshStandardMaterial({ color: 0xb39058, metalness: .66, roughness: .34 });
  const clay = new T.MeshStandardMaterial({ color: 0xaf865f, roughness: .76 });
  const paper = new T.MeshStandardMaterial({ color: 0xf3e5c9, roughness: .9 });
  const tea = new T.MeshPhysicalMaterial({ color: 0x835023, roughness: .22, clearcoat: .66 });
  const glaze = new T.MeshPhysicalMaterial({ color: 0xd6d2c5, roughness: .24, clearcoat: .47 });
  const binding = new T.MeshStandardMaterial({ color: 0x354e43, roughness: .61 });
  const olive = new T.MeshStandardMaterial({ color: 0x68684a, map: hide, bumpMap: hide, bumpScale: .008, roughness: .89 });
  const biscuit = new T.MeshStandardMaterial({ color: 0x9c7e69, map: hide, bumpMap: hide, bumpScale: .008, roughness: .89 });
  const materials = { base, cushion, piping, wood: walnut };

  seat(salon, 4.6, materials, [
    { x: -1.5, angle: .24, material: biscuit, size: .59 },
    { x: 1.54, angle: -.23, material: olive, size: .62 },
  ]);
  for (const side of [-1, 1]) {
    const chair = new T.Group();
    chair.position.set(side * 3.25, 0, 2.25);
    chair.rotation.y = -side * 1.38;
    salon.add(chair);
    seat(chair, 1.72, materials, [{ x: .19 * side, angle: .11 * side, material: side === 1 ? olive : biscuit, size: .52 }]);
  }

  const rugMaterial = new T.MeshStandardMaterial({ map: rug, roughness: .98, bumpMap: rug, bumpScale: .004 });
  const carpet = new T.Mesh(new RoundedBoxGeometry(8.46, .018, 4.6, 2, .009), rugMaterial);
  carpet.name = 'today';
  carpet.position.set(0, .012, 1.47);
  carpet.receiveShadow = true;
  salon.add(carpet);

  const furnishings = model(salon);
  const lampX = 2.85;
  const lampZ = -.49;
  furnishings.cylinder(bronze, [.30, .32, .045], [lampX, .047, lampZ], 'light');
  furnishings.cylinder(bronze, [.047, .057, 2.62], [lampX, 1.39, lampZ], 'light');
  furnishings.cylinder(bronze, [.089, .092, .17], [lampX, 2.57, lampZ], 'light');
  const linenTexture = canvasTexture(256, 128, (ctx, width, height) => {
    ctx.fillStyle = '#e9d9b9';
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < width; i += 4) {
      ctx.fillStyle = i % 12 === 0 ? '#a98a5873' : '#fffcf328';
      ctx.fillRect(i, 0, 1, height);
    }
    for (let j = 0; j < height; j += 5) {
      ctx.fillStyle = '#faf0cf36';
      ctx.fillRect(0, j, width, 1);
    }
  }).texture;
  const shade = new T.MeshStandardMaterial({
    map: linenTexture, emissive: 0xeeb568, emissiveIntensity: .4,
    roughness: .91, side: T.DoubleSide,
  });
  furnishings.lathe(shade, [[.472,2.628],[.426,2.68],[.365,3.20]], [lampX, 0, lampZ], 1, 'light');
  furnishings.lathe(bronze, [[.465,2.622],[.475,2.63],[.472,2.643]], [lampX, 0, lampZ], 1, 'light');
  furnishings.lathe(bronze, [[.363,3.195],[.368,3.20],[.366,3.217]], [lampX, 0, lampZ], 1, 'light');
  furnishings.cylinder(shade, [.361, .361, .013], [lampX, 3.184, lampZ], 'light');
  furnishings.cylinder(shade, [.429, .429, .012], [lampX, 2.663, lampZ], 'light');

  furnishings.lathe(walnut, [[0,0],[.43,0],[.44,.037],[.32,.12],[.32,.686],[.43,.706],[.49,.738],[.49,.786],[.47,.816],[0,.816]],
    [-2.87, 0, -.39]);
  furnishings.lathe(clay, [[.056,0],[.083,.022],[.103,.15],[.075,.25],[.055,.29],[.041,.291],[.048,.265]],
    [-2.87, .815, -.39]);
  for (let i = 0; i < 4; i++) {
    const x = -2.87 + (i - 1) * .079;
    furnishings.tube(olive, [[-2.87,1.04,-.39],[x,1.14,-.52],[x,1.25,-.49]], .007, 'plants');
    const leaf = new T.SphereGeometry(1, 9, 5).scale(.05, .015, .112);
    furnishings.add(olive, leaf, [x, 1.23, -.46], [-.26, i * 1.8, 0], 'plants');
  }
  furnishings.commit();

  const setting = model(table);
  setting.lathe(walnut, [[0,.019],[.53,.019],[.55,.059],[.47,.13],[.42,.632],[.59,.702],[.70,.742],[.734,.783],[.729,.814],[.70,.845],[0,.845]],
    [0, 0, 0], 1.66);
  setting.lathe(bronze, [[.54,.04],[.551,.064],[.542,.078]], [0, 0, 0], 1.66);
  setting.lathe(bronze, [[.67,.75],[.719,.772],[.72,.786]], [0, 0, 0], 1.66);

  for (const [x, z, angle] of [[-.57, .18, .72], [-.34, -.34, .16]]) {
    setting.lathe(glaze, [[0,0],[.16,0],[.172,.021],[.154,.033],[0,.034]], [x, .844, z]);
    setting.lathe(glaze, [[0,0],[.067,0],[.078,.012],[.093,.08],[.101,.123],[.096,.127],[.085,.122],[.073,.06],[.051,.015],[0,.015]],
      [x, .876, z]);
    setting.cylinder(tea, [.085, .085, .008], [x, .979, z]);
    setting.add(glaze, new T.TorusGeometry(.043, .013, 8, 26), [x + Math.cos(angle) * .103, .954, z - Math.sin(angle) * .103], [0, angle, 0]);
  }
  setting.lathe(glaze, [[.015,0],[.096,0],[.135,.041],[.15,.104],[.141,.145],[.109,.18],[.064,.194],[.049,.197]],
    [-.71, .846, -.15]);
  setting.lathe(glaze, [[0,.192],[.077,.192],[.087,.186],[.09,.180],[.081,.179]], [-.71, .846, -.15]);
  setting.cylinder(bronze, [.019,.024,.019], [-.71,1.069,-.15]);
  setting.tube(glaze, [[-.592,.919,-.15],[-.537,.963,-.15],[-.515,1.011,-.15],[-.483,1.025,-.15]], .028);
  setting.add(glaze, new T.TorusGeometry(.087, .014, 8, 32), [-.84,.947,-.15]);

  const bookX = .38;
  const bookZ = .16;
  const bookTurn = -.18;
  setting.box(binding, [.746,.039,.448], [bookX,.86,bookZ], .013, [0,bookTurn,0]);
  setting.box(paper, [.710,.026,.402], [bookX,.887,bookZ], .010, [0,bookTurn,0]);
  setting.box(binding, [.019,.008,.399], [bookX,.9,bookZ], .004, [0,bookTurn,0]);
  setting.add(bronze, new T.CylinderGeometry(.009,.013,.32,12), [.73,.901,-.125], [0,0,-Math.PI / 2 + .1]);
  setting.commit();

  const spread = canvasTexture(640, 360, () => {});
  const openBook = new T.Mesh(new T.PlaneGeometry(.696,.393),
    new T.MeshStandardMaterial({ map:spread.texture, roughness:.95 }));
  openBook.name = 'today';
  openBook.position.set(bookX, .905, bookZ);
  openBook.rotation.set(-Math.PI / 2, 0, bookTurn);
  table.add(openBook);

  let count;
  return {
    update(data) {
      shade.emissiveIntensity = .88 * (data.brightness ?? 45) / 100;
      const today = data.today ?? 0;
      if (count === today) return;
      count = today;
      const page = spread.context;
      page.fillStyle = '#eee4cf';
      page.fillRect(0,0,640,360);
      const fold = page.createLinearGradient(290,0,350,0);
      fold.addColorStop(0,'#5f472500');
      fold.addColorStop(.5,'#5f472560');
      fold.addColorStop(1,'#5f472500');
      page.fillStyle = fold;
      page.fillRect(290,0,60,360);
      page.fillStyle = '#5e594e';
      page.font = '600 43px system-ui';
      page.fillText('今日会话', 30, 94);
      page.font = '600 100px system-ui';
      page.fillStyle = '#32493e';
      page.fillText(String(today), 390, 148, 216);
      page.strokeStyle = '#a394755c';
      page.lineWidth = 2;
      for (let y = 180; y < 325; y += 38) {
        page.beginPath();
        page.moveTo(31,y);
        page.lineTo(274,y);
        page.moveTo(365,y);
        page.lineTo(609,y);
        page.stroke();
      }
      spread.texture.needsUpdate = true;
    },
  };
}
