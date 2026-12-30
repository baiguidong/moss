import * as T from '../../../ui/node_modules/three/build/three.module.js';
import { RoundedBoxGeometry } from '../../../ui/node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from '../../../ui/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js';

const deskHeight = 1.70;
const uiFont = 'Inter, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
const digits = new Intl.NumberFormat('zh-CN');

function canvasWithContext(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext('2d')];
}

function texture(canvas) {
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function walnutTexture() {
  const [canvas, context] = canvasWithContext(1024, 512);
  const image = context.createImageData(canvas.width, canvas.height);
  const { width, height } = canvas;
  let seed = 1327;
  function random() {
    seed = seed * 16807 % 2147483647;
    return seed / 2147483647;
  }
  for (let y = 0; y < height; y++) {
    const board = Math.floor(y / 129);
    for (let x = 0; x < width; x++) {
      const fine = random() - .5;
      const wave = 2.5 * Math.sin(x * .014 + y * .041) + 5 * Math.sin(x * .004 + board * 1.7);
      const curl = 21 * Math.exp(-((x - 390 - 210 * board) ** 2) / 54000);
      const grain = y + wave + curl * Math.sin(y * .038);
      const pores = Math.cos(grain * 1.82 + 1.6 * Math.sin(x * .08)) ** 14;
      const bands = 9 * Math.sin(grain * .26) + 5 * Math.sin(grain * .72);
      const streak = Math.max(0, Math.cos(grain * .13 + Math.sin(x * .012))) ** 12;
      const shade = 10 * Math.cos(grain * .041 + board * 1.3) + bands - pores * 10 - streak * 13 + 4 * fine;
      const seam = y % 129 === 0 ? 5 : 0;
      const i = (y * width + x) * 4;
      image.data[i] = 147 + shade - seam;
      image.data[i + 1] = 99 + shade * .87 - seam;
      image.data[i + 2] = 69 + shade * .66 - seam;
      image.data[i + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return texture(canvas);
}

function leatherTexture() {
  const [canvas, context] = canvasWithContext(768, 296);
  const image = context.createImageData(canvas.width, canvas.height);
  for (let i = 0; i < image.data.length; i += 4) {
    const x = (i / 4) % canvas.width;
    const y = Math.floor(i / 4 / canvas.width);
    const grain = 8 * Math.cos(x * 6.37 + y * 7.53) * Math.sin(x * 3.81 - y * 2.22);
    image.data.set([35 + grain, 34 + grain, 33 + grain, 255], i);
  }
  context.putImageData(image, 0, 0);
  context.strokeStyle = '#aba08c';
  context.lineWidth = 1.5;
  context.setLineDash([2, 6]);
  context.beginPath();
  context.roundRect(14, 14, 740, 268, 14);
  context.stroke();
  return texture(canvas);
}

function text(ctx, label, x, y, size, fill, weight = 500, width) {
  ctx.fillStyle = fill;
  ctx.font = `${weight} ${size}px ${uiFont}`;
  if (!width || ctx.measureText(label).width <= width) {
    ctx.fillText(label, x, y);
    return;
  }
  const chars = Array.from(label);
  while (chars.length && ctx.measureText(chars.join('') + '…').width > width) chars.pop();
  ctx.fillText(chars.join('') + '…', x, y);
}

function divider(ctx, x, y, width, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width, 2);
}

function paintConversation(ctx, data) {
  ctx.fillStyle = '#0c1723';
  ctx.fillRect(0, 0, 1024, 584);
  ctx.fillStyle = '#142334';
  ctx.fillRect(0, 0, 1024, 76);
  text(ctx, '会话', 40, 49, 35, '#f1f6fb', 650);
  text(ctx, data.roomName || 'Moss', 183, 49, 26, '#94b8d2', 500, 772);
  divider(ctx, 0, 76, 1024, '#31475d');
  const sessions = data.sessionTitles || [];
  text(ctx, '当前会话', 42, 132, 25, '#9ebed7');
  text(ctx, sessions.length || data.sessionCount ? data.title : '暂无会话', 42, 203, 47, '#eef5fc', 650, 934);
  const stateColor = data.activity === 'waiting' ? '#ffcb90' : '#80d7ad';
  if (sessions.length || data.sessionCount) {
    ctx.beginPath();
    ctx.arc(50, 255, 6, 0, Math.PI * 2);
    ctx.fillStyle = stateColor;
    ctx.fill();
    text(ctx, data.status || '', 69, 265, 24, stateColor);
    text(ctx, digits.format(data.messages ?? 0) + ' 条消息', 432, 265, 24, '#b7cddf');
  }
  divider(ctx, 42, 304, 940, '#304257');
  text(ctx, '最近会话', 42, 350, 26, '#9ebed7', 650);
  text(ctx, digits.format(data.sessionCount ?? sessions.length) + ' 个会话', 763, 350, 25, '#afc9e1');
  sessions.slice(0, 3).forEach((title, i) => {
    const y = 367 + 62 * i;
    ctx.fillStyle = i === 0 ? '#1b3248' : '#111e2c';
    ctx.beginPath();
    ctx.roundRect(42, y, 940, 49, 8);
    ctx.fill();
    text(ctx, title || '未命名会话', 65, y + 33, 28, '#e0edf7', 550, 881);
  });
}

function paintActivity(ctx, data) {
  ctx.fillStyle = '#e8eff2';
  ctx.fillRect(0, 0, 1024, 584);
  ctx.fillStyle = '#dce8ef';
  ctx.fillRect(0, 0, 1024, 76);
  text(ctx, '运行概览', 40, 49, 36, '#253743', 650);
  text(ctx, data.status || '', 825, 48, 29, '#36586d', 650, 153);
  const totals = [
    ['运行中', data.active, '#37678e'],
    ['待处理', data.pending, '#935521'],
    ['未读通知', data.unread, '#294f74'],
    ['房间物件', data.files, '#426864'],
  ];
  totals.forEach(([label, count, tone], index) => {
    const x = 40 + 240 * index;
    ctx.fillStyle = '#f6f9fb';
    ctx.beginPath();
    ctx.roundRect(x, 102, 222, 132, 11);
    ctx.fill();
    text(ctx, label, x + 18, 147, 27, tone, 600);
    text(ctx, digits.format(count ?? 0), x + 18, 205, 47, '#263947', 650, 182);
  });
  const daily = (data.daily || []).slice(-7);
  text(ctx, '近 7 日新增会话', 40, 295, 28, '#37536a', 650);
  if (!daily.length) {
    text(ctx, '暂无会话记录', 40, 370, 30, '#496274');
    return;
  }
  const peak = Math.max(1, ...daily);
  for (const y of [353, 423, 493]) divider(ctx, 42, y, 940, '#cad8e1');
  daily.forEach((count, i) => {
    const x = 62 + i * 135;
    const height = 140 * count / peak;
    ctx.fillStyle = i === daily.length - 1 ? '#2e739e' : '#84aec4';
    if (height > 0) ctx.fillRect(x, 493 - height, 83, height);
    text(ctx, digits.format(count), x + 24, 482 - height, 22, '#334e62', 600, 51);
  });
  text(ctx, '7 日前至今日', 42, 550, 22, '#496274');
  text(ctx, '今日', 902, 550, 22, '#2c678a', 650);
}

export function desk(parent) {
  const wood = walnutTexture();
  const leather = leatherTexture();
  const walnut = new T.MeshPhysicalMaterial({
    color: 0xbd9a80, map: wood, bumpMap: wood, bumpScale: .013,
    roughness: .39, clearcoat: .25, clearcoatRoughness: .43,
  });
  const walnutFace = walnut.clone();
  walnutFace.color.set(0xae8d75);
  const leatherMat = new T.MeshStandardMaterial({ map: leather, roughness: .86, bumpMap: leather, bumpScale: .002 });
  const brass = new T.MeshStandardMaterial({ color: 0xc5a269, metalness: .58, roughness: .33 });
  const graphite = new T.MeshStandardMaterial({ color: 0x20272c, metalness: .32, roughness: .46 });
  const dark = new T.MeshStandardMaterial({ color: 0x101418, roughness: .62 });
  const ceramic = new T.MeshStandardMaterial({ color: 0xd7cbb0, roughness: .48 });
  const light = new T.MeshStandardMaterial({ color: 0xffe8bc, emissive: 0xffb459, emissiveIntensity: 1 });
  const ink = new T.MeshStandardMaterial({ color: 0x2e465a, roughness: .69 });
  const paper = new T.MeshStandardMaterial({ color: 0xe8e2cf, roughness: .87 });
  const soil = new T.MeshStandardMaterial({ color: 0x292017, roughness: .99 });
  const fronds = [0x617442, 0x465d37, 0x7a884e].map(color => new T.MeshStandardMaterial({
    color, roughness: .58, side: T.DoubleSide,
  }));

  // Merge geometry by function and material so the detailed props remain inexpensive to render.
  const batches = new Map();
  function solid(name, material, geometry, x, y, z, orientation) {
    if (orientation) {
      const rotation = new T.Euler(...orientation);
      geometry.applyQuaternion(new T.Quaternion().setFromEuler(rotation));
    }
    geometry.translate(x, y, z);
    if (geometry.index) {
      const expanded = geometry.toNonIndexed();
      geometry.dispose();
      geometry = expanded;
    }
    const id = name + material.id;
    if (!batches.has(id)) batches.set(id, { name, material, geometry: [] });
    batches.get(id).geometry.push(geometry);
  }

  function box(name, material, w, h, d, x, y, z, radius = .02, orientation) {
    solid(name, material, new RoundedBoxGeometry(w, h, d, 1, radius), x, y, z, orientation);
  }

  function cylinder(name, material, top, bottom, height, x, y, z, orientation) {
    solid(name, material, new T.CylinderGeometry(top, bottom, height, 24), x, y, z, orientation);
  }

  function line(name, material, positions, radius, segments = 12) {
    const points = positions.map(point => new T.Vector3(...point));
    solid(name, material, new T.TubeGeometry(new T.CatmullRomCurve3(points), segments, radius, 6), 0, 0, 0);
  }

  box('chat', walnut, 7.6, .185, 2.4, 0, deskHeight - .093, 0, .047);
  box('chat', walnutFace, 7.48, .09, 2.29, 0, 1.494, 0, .024);
  box('chat', brass, 7.43, .013, .015, 0, 1.525, 1.153, .004);
  box('history', walnutFace, 5.92, 1.31, .13, 0, .813, -.99, .037);
  box('history', brass, 5.86, .017, .015, 0, .205, -1.059, .004);
  for (const side of [-1, 1]) {
    const x = side * 2.71;
    box('history', walnut, 1.47, 1.36, 1.97, x, .807, -.035, .042);
    box('history', dark, 1.38, 1.24, .03, x, .802, .959, .02);
    box('history', graphite, 1.33, .1, 1.76, x, .06, -.048, .028);
    box('history', brass, 1.33, .025, .018, x, .118, .842, .004);
    [1.253, .957, .487].forEach((y, i) => {
      const h = [.248, .312, .582][i];
      box('history', walnutFace, 1.40, h, .084, x, y, .998, .022);
      box('history', brass, .39, .027, .039, x, y + h / 2 - .073, 1.063, .011);
    });
  }
  box('chat', leatherMat, 3.65, .015, 1.36, .048, 1.708, .41, .007);

  const screens = [-1, 1].map((side, index) => {
    const name = index === 0 ? 'chat' : 'work';
    const x = side * 1.19;
    const y = 2.64;
    const z = -.48;
    const rotation = [-.056, -side * .105, 0];
    const base = [0, -side * .105, 0];
    box(name, graphite, .82, .049, .52, x, 1.728, -.51, .022, base);
    box(name, graphite, .138, .49, .13, x, 1.997, -.566, .026, base);
    box(name, dark, .38, .306, .086, x, 2.274, -.562, .028, base);
    box(name, graphite, 2.302, 1.336, .096, x, y, z, .041, rotation);
    box(name, dark, 2.264, 1.291, .028, x, y, z + .043, .025, rotation);
    box(name, graphite, 1.424, .065, .026, x, y - .616, z - .044, .01, rotation);
    for (let k = -6; k <= 6; k++) {
      box(name, dark, .054, .013, .015, x + .09 * k, y - .614, z - .064, .004, rotation);
    }
    line(name, dark, [[x, 2.076, -.584], [x + side * .14, 1.87, -.708], [x + side * .19, 1.74, -.882]], .013);
    const [canvas, context] = canvasWithContext(1024, 584);
    const map = texture(canvas);
    const face = new T.Mesh(new T.PlaneGeometry(2.229, 1.271), new T.MeshBasicMaterial({
      map, toneMapped: false,
    }));
    face.name = name;
    face.rotation.set(...rotation);
    face.position.set(x, y, z);
    face.translateZ(.058);
    parent.add(face);
    return { context, map, face };
  });

  // Brushed brass task lamp with a curved arm and recessed diffuser.
  cylinder('light', graphite, .271, .28, .038, 2.75, 1.719, .04);
  cylinder('light', brass, .247, .26, .041, 2.75, 1.757, .04);
  cylinder('light', graphite, .064, .072, .09, 2.75, 1.819, .04);
  line('light', brass, [[2.75,1.83,.04],[2.75,2.44,.04],[2.71,2.73,.04],[2.59,2.86,.04],[2.43,2.885,.04]], .028);
  box('light', graphite, .5, .064, .149, 2.42, 2.89, .04, .028);
  box('light', brass, .49, .017, .143, 2.42, 2.859, .04, .008);
  box('light', light, .442, .008, .094, 2.42, 2.848, .04, .004);
  cylinder('light', dark, .033, .033, .011, 2.75, 1.783, .208);

  // Microphone, in-tray and notebook expose the same views as the main room controls.
  cylinder('chat', graphite, .185, .201, .050, -1.70, 1.725, .48);
  cylinder('chat', dark, .029, .042, .202, -1.70, 1.843, .48);
  const mic = new T.CapsuleGeometry(.078, .118, 6, 16);
  solid('chat', graphite, mic, -1.70, 1.997, .448, [-.24, 0, .04]);
  box('mail', walnutFace, .84, .063, .56, -2.92, 1.735, .55, .027);
  for (const side of [-1, 1]) {
    box('mail', brass, .047, .104, .55, -2.92 + side * .388, 1.804, .55, .012);
    box('mail', walnut, .756, .104, .042, -2.92, 1.804, .55 + side * .254, .010);
  }
  const envelopes = Array.from({ length: 4 }, (_, i) => {
    const letter = new T.Mesh(new RoundedBoxGeometry(.68, .019, .399, 1, .006), paper);
    letter.position.set(-2.92, 1.784 + .023 * i, .552 - .012 * i);
    letter.rotation.y = (i - 1.3) * .053;
    letter.castShadow = letter.receiveShadow = true;
    letter.name = 'mail';
    parent.add(letter);
    return letter;
  });
  box('files', ink, .569, .027, .39, -2.05, 1.715, .883, .013, [0, -.23, 0]);
  box('files', paper, .528, .017, .338, -2.05, 1.738, .886, .010, [0, -.23, 0]);
  box('files', paper, .510, .013, .310, -2.05, 1.750, .883, .009, [0, -.155, 0]);
  cylinder('files', graphite, .016, .016, .33, -2.22, 1.768, .89, [Math.PI / 2, 0, -.34]);

  cylinder('files', graphite, .115, .086, .249, -3.18, 1.825, -.56);
  for (let i = 0; i < 4; i++) {
    cylinder('files', i % 2 ? brass : dark, .014, .016, .34, -3.22 + .027 * i, 1.974, -.56, [.09, 0, .09 * (i - 1)]);
  }
  box('history', dark, .424, .027, .252, 1.91, 1.717, .51, .013, [0, -.12, 0]);
  box('history', graphite, .374, .024, .20, 1.91, 1.740, .51, .013, [0, -.12, 0]);
  box('history', brass, .037, .008, .018, 2.038, 1.756, .551, .004);

  // Ceramic planter and individual curved leaves at the right corner.
  const pot = new T.LatheGeometry([[.12,0],[.15,.02],[.185,.247],[.19,.27],[.162,.278],[.144,.06]]
    .map(([r, y]) => new T.Vector2(r, y)), 28);
  solid('plants', ceramic, pot, 3.15, deskHeight, -.45);
  cylinder('plants', soil, .162, .162, .013, 3.15, 1.954, -.45);
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    const length = .18 + (i % 4) * .049;
    const x = 3.15 + Math.sin(angle) * length;
    const z = -.45 + Math.cos(angle) * length;
    const y = 2.20 + (i % 5) * .062;
    line('plants', fronds[i % 3], [[3.15,1.952,-.45],[(3.15 + x)/2, y - .09,(-.45 + z)/2],[x,y,z]], .008, 7);
    const leaf = new T.SphereGeometry(1, 9, 5);
    leaf.scale(.071 + (i % 3) * .018, .018, .178);
    solid('plants', fronds[i % 3], leaf, x, y, z, [-.3, angle, Math.sin(angle) * .34]);
  }

  for (const batch of batches.values()) {
    const mesh = new T.Mesh(mergeGeometries(batch.geometry), batch.material);
    batch.geometry.forEach(geometry => geometry.dispose());
    mesh.name = batch.name;
    mesh.castShadow = batch.material !== light;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }

  let content = '';
  return {
    screens: { chat: screens[0].face, work: screens[1].face },
    hit(item) {
      if (item?.object === screens[0].face) return 'chat';
      if (item?.object !== screens[1].face) return;
      const x = item.uv.x * 1024 - 40;
      const y = (1 - item.uv.y) * 584;
      if (y >= 102 && y <= 234 && x >= 0 && x % 240 <= 222)
        return ['work', 'pending', 'mail', 'files'][Math.floor(x / 240)];
      return y > 258 ? 'history' : 'work';
    },
    update(data) {
      light.emissiveIntensity = 2 * (data.brightness ?? 45) / 100;
      envelopes.forEach((letter, i) => { letter.visible = i < (data.unread ?? 0); });
      const key = JSON.stringify([
        data.roomName, data.title, data.status, data.activity, data.messages, data.sessionCount,
        data.sessionTitles, data.active, data.pending, data.unread, data.files, data.daily,
      ]);
      if (content === key) return;
      content = key;
      paintConversation(screens[0].context, data);
      paintActivity(screens[1].context, data);
      screens.forEach(screen => { screen.map.needsUpdate = true; });
    },
  };
}
