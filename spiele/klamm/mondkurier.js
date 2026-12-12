import * as THREE from 'three';

/* Ziviles Mondprogramm: Modulbau, echte Schub- und Lagesteuerung, Flugmodi, Landehilfe.
   Alles ist fiktive Spiellogik für Erkundung und Forschung. Distanzen sind bewusst komprimiert. */
const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const G_EARTH = 9.81, G_MOON = 1.62, CLEAR = 1.45, ORB_H = 2400, MOON_ORB_H = 1400, ARC = 5200;
export const MODES = ['MANUELL', 'LAGE', 'ASSISTENT'];
export const LEG_TITLES = {
  ascent: 'HORST · ABHEBEN', transfer: 'TRANSFER ZUM MOND', descent: 'MONDFELD · ANFLUG', landed: 'MONDLANDUNG',
  ascentMoon: 'MONDSTART', transferBack: 'HEIMWÄRTS', descentEarth: 'HORST · LANDEANFLUG'
};

/* ---------- Kennwerte aus den Bauteilen (Space-Engineers-Prinzip: Masse, Schub, Energie, Lage) ---------- */
export function rangerStats(build) {
  const grid = build?.grid || [], n = k => grid.filter(x => x === k).length;
  const hull = n('hull'), tank = n('tank'), cell = n('cell'), wheel = n('wheel');
  const burst = build?.start === 'burst', pulse = build?.drive === 'pulse', wide = build?.gear === 'wide';
  const mass = 9 + hull * .6 + tank * 1.2 + cell * .5 + wheel * .9 + (burst ? 3.4 : 3) + (pulse ? 2.8 : 2.4) + (wide ? 2.2 : 2.6);
  const lift = (burst ? 340 : 280) / mass, drive = (pulse ? 260 : 170) / mass;
  return {
    mass, lift, drive, twr: lift / G_EARTH,
    torque: (.9 + wheel * .55 + (build?.drive === 'sail' ? .25 : 0)) * Math.sqrt(12 / mass),
    fuel: 380 + tank * 90, energy: 100 + cell * 55, regen: .9 + cell * 1.1,
    liftBurn: burst ? 2.6 : 2.1, driveBurn: pulse ? 1.5 : 1,
    vmax: wide ? 4.5 : 6.5, tilt: (wide ? 15 : 11) * Math.PI / 180, padTol: wide ? 14 : 10,
    hover: G_EARTH / lift, moonHover: G_MOON / lift
  };
}

/* ---------- kleine Rauschfunktionen für Mondoberfläche ---------- */
function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}
function fbm(x, y) { let a = .5, f = 1, t = 0; for (let i = 0; i < 4; i++) { t += a * vnoise(x * f, y * f); f *= 2.03; a *= .5; } return t; }

function panelTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'); x.fillStyle = '#8a8a8a'; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = '#4c4c4c'; x.lineWidth = 3;
  for (let i = 0; i <= 256; i += 64) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.moveTo(0, i); x.lineTo(256, i); x.stroke(); }
  x.fillStyle = '#626262'; for (let i = 0; i < 48; i++) x.fillRect((i * 53) % 250, (i * 97) % 250, 5, 5);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function moonTexture() {
  const w = 512, h = 256, c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'), img = x.createImageData(w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const n = fbm(i * .02, j * .04), m = fbm(i * .006 + 9, j * .012 + 4), v = 118 + n * 70 - (m > .55 ? 28 * (m - .55) * 4 : 0), k = (j * w + i) * 4;
    img.data[k] = v; img.data[k + 1] = v * .98; img.data[k + 2] = v * .95; img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function createMoonCourier(scene, home, ground, ctx = {}) {
  const root = new THREE.Group(); scene.add(root);
  const start = new V3(home.x, home.y + CLEAR, home.z);
  const radius = 19000;
  const center = new V3(home.x, 80000, home.z - 290000);
  const surface = center.clone().add(new V3(0, radius, 0));
  const padC = surface.clone().add(new V3(-10, 0, 0));
  const orbitE = start.clone().add(new V3(0, ORB_H, 0));
  const arriveM = surface.clone().add(new V3(-10, 520, 70));
  const orbitM = surface.clone().add(new V3(-10, MOON_ORB_H, 0));

  /* ----- Materialien ----- */
  const panel = panelTexture();
  const matGray = new THREE.MeshStandardMaterial({ color: 0xafaca8, roughness: 1 });
  const matBrass = new THREE.MeshStandardMaterial({ color: 0xe9ab5a, metalness: .55, roughness: .34, emissive: 0x2a1706, emissiveIntensity: .7 });
  const matIce = new THREE.MeshBasicMaterial({ color: 0x88e4ea });
  const matHull = new THREE.MeshStandardMaterial({ color: 0x6d8d9b, metalness: .58, roughness: .4, bumpMap: panel, bumpScale: .5, roughnessMap: panel });
  const matDark = new THREE.MeshStandardMaterial({ color: 0x20282d, metalness: .7, roughness: .45 });
  const matTank = new THREE.MeshStandardMaterial({ color: 0xd9d3c4, metalness: .25, roughness: .5, bumpMap: panel, bumpScale: .3 });
  const matCell = new THREE.MeshStandardMaterial({ color: 0x1d3556, metalness: .8, roughness: .22, emissive: 0x0b1f3a, emissiveIntensity: .8 });
  const matWheel = new THREE.MeshStandardMaterial({ color: 0x9aa6ad, metalness: .8, roughness: .3 });

  /* ----- Mond: Kugel, Nahfeld mit Kratern, Landering, Habitat, Antenne ----- */
  const moonMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, map: moonTexture() });
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(radius, 96, 56), moonMat); sphere.position.copy(center); root.add(sphere);

  let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const craters = [];
  for (let i = 0; i < 52; i++) { const a = rnd() * Math.PI * 2, r = 80 + rnd() * 600; craters.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, R: 8 + rnd() * rnd() * 80, d: .1 + rnd() * .12 }); }
  function moonH(x, z) {
    let h = 0;
    for (const c of craters) {
      const dx = x - c.x, dz = z - c.z, d = Math.sqrt(dx * dx + dz * dz) / c.R;
      if (d < 1.5) h += d < 1 ? -c.R * c.d * (1 - d * d) : c.R * c.d * .32 * Math.exp(-Math.pow((d - 1) * 4, 2));
    }
    h += (fbm(x * .05, z * .05) - .5) * 2.2 + (vnoise(x * .35, z * .35) - .5) * .35;
    return h * sstep(40, 100, Math.hypot(x, z));
  }
  const moonGround = (x, z) => {
    const dx = x - padC.x, dz = z - padC.z, d2 = dx * dx + dz * dz;
    if (d2 < 12 * 12) return surface.y + .4;
    return surface.y + moonH(dx, dz) - d2 / (2 * radius);
  };
  {
    const geo = new THREE.PlaneGeometry(1800, 1800, 170, 170); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), h = moonH(x, z), y = h - (x * x + z * z) / (2 * radius);
      pos.setY(i, y);
      const sh = .66 + fbm(x * .02, z * .02) * .3 + h * .035;
      col[i * 3] = sh; col[i * 3 + 1] = sh * .985; col[i * 3 + 2] = sh * .96;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const patch = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
    patch.position.set(padC.x, surface.y, padC.z); patch.receiveShadow = true; root.add(patch);
  }
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(11, 13, .8, 28), new THREE.MeshStandardMaterial({ color: 0x59636a, metalness: .5, roughness: .55, bumpMap: panel, bumpScale: .4 }));
  pad.position.copy(padC); pad.receiveShadow = true; root.add(pad);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(9, .14, 6, 48), matIce); ring.position.copy(padC); ring.position.y += .44; ring.rotation.x = Math.PI / 2; root.add(ring);
  const rockGeo = new THREE.IcosahedronGeometry(1, 0), rockMat = new THREE.MeshStandardMaterial({ color: 0x8a8782, roughness: 1, flatShading: true });
  for (let i = 0; i < 70; i++) {
    const a = i * 2.4, r = 30 + ((i * 19) % 300), x = padC.x + r * Math.cos(a), z = padC.z + r * Math.sin(a);
    const rock = new THREE.Mesh(rockGeo, rockMat); rock.scale.set(1 + (i % 5) * .6, .8 + (i % 4) * .45, 1.2 + (i % 6) * .5);
    rock.position.set(x, moonGround(x, z) + .3, z); rock.rotation.set(i, i * 2, i * .7); rock.castShadow = rock.receiveShadow = true; root.add(rock);
  }
  const dish = new THREE.Mesh(new THREE.SphereGeometry(4, 22, 10, 0, Math.PI * 2, 0, .85), matBrass);
  dish.position.set(surface.x - 25, moonGround(surface.x - 25, surface.z - 19) + 4, surface.z - 19); dish.rotation.z = .62; root.add(dish);
  const habitat = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 4, 14), matBrass);
  habitat.position.set(surface.x + 2, moonGround(surface.x + 2, surface.z - 23) + 2, surface.z - 23); habitat.castShadow = true; root.add(habitat);
  const port = new THREE.Mesh(new THREE.BoxGeometry(6, .5, .5), matIce); port.position.copy(habitat.position); port.position.z += 4.5; root.add(port);
  const beacons = [];
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, b = new THREE.Mesh(new THREE.BoxGeometry(.4, .22, .4), matIce);
    b.position.set(padC.x + Math.cos(a) * 10.5, padC.y + .55, padC.z + Math.sin(a) * 10.5); root.add(b); beacons.push(b);
  }
  /* Orbitaltor über dem Horst: das Ziel des Aufstiegs */
  const gateE = new THREE.Mesh(new THREE.TorusGeometry(60, 1.1, 8, 64), matBrass); gateE.position.copy(orbitE); gateE.rotation.x = Math.PI / 2; root.add(gateE);
  const gateGlow = new THREE.Mesh(new THREE.TorusGeometry(60, 3, 8, 64), new THREE.MeshBasicMaterial({ color: 0x78edff, transparent: true, opacity: .18, blending: THREE.AdditiveBlending, depthWrite: false }));
  gateGlow.position.copy(orbitE); gateGlow.rotation.x = Math.PI / 2; root.add(gateGlow);

  /* ----- Bauteile am Ranger ----- */
  const modules = new THREE.Group(), blocks = {};
  const BX = 1.13, BZ = 1.39;
  function makeBlock(kind) {
    const g = new THREE.Group();
    const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
    if (kind === 'hull') add(new THREE.BoxGeometry(BX, .53, BZ), matHull);
    else if (kind === 'start') { add(new THREE.BoxGeometry(BX, .5, BZ), matBrass); for (const x of [-.28, .28]) { add(new THREE.CylinderGeometry(.17, .27, .34, 12), matDark, x, -.4, 0); add(new THREE.CylinderGeometry(.12, .12, .05, 10), matIce, x, -.58, 0); } }
    else if (kind === 'drive') { add(new THREE.BoxGeometry(BX, .4, BZ), matDark); add(new THREE.TorusGeometry(.42, .07, 8, 22), matIce, 0, .27, 0).rotation.x = Math.PI / 2; }
    else if (kind === 'gear') { add(new THREE.BoxGeometry(BX, .36, BZ), matGray); add(new THREE.BoxGeometry(BX * .9, .06, .08), matIce, 0, .2, BZ / 2 - .08); }
    else if (kind === 'tank') { const t = add(new THREE.CylinderGeometry(.34, .34, BZ * .92, 16), matTank, 0, .22, 0); t.rotation.x = Math.PI / 2; add(new THREE.BoxGeometry(BX, .1, BZ), matDark, 0, -.02, 0); }
    else if (kind === 'cell') { add(new THREE.BoxGeometry(BX, .08, BZ), matDark, 0, -.02, 0); add(new THREE.BoxGeometry(BX * .94, .05, BZ * .94), matCell, 0, .06, 0).rotation.x = -.18; }
    else if (kind === 'wheel') { add(new THREE.BoxGeometry(BX, .1, BZ), matDark, 0, -.02, 0); add(new THREE.CylinderGeometry(.36, .36, .22, 20), matWheel, 0, .13, 0); add(new THREE.TorusGeometry(.38, .03, 6, 24), matIce, 0, .24, 0).rotation.x = Math.PI / 2; }
    g.visible = false; modules.add(g); return g;
  }
  const pools = { hull: [], tank: [], cell: [], wheel: [] };
  for (const k of Object.keys(pools)) for (let i = 0; i < 14; i++) pools[k].push(makeBlock(k));
  for (const k of ['start', 'drive', 'gear']) blocks[k] = makeBlock(k);
  const landingGear = new THREE.Group();
  for (const x of [-2.7, 2.7]) {
    const skid = new THREE.Mesh(new THREE.BoxGeometry(.32, .23, 3.8), matGray); skid.position.set(x, -1, 0); landingGear.add(skid);
    for (const z of [-1.3, 1.3]) { const strut = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, .75, 8), matDark); strut.position.set(x, -.65, z); landingGear.add(strut); }
  }
  modules.add(landingGear);
  /* Düsenstrahlen */
  const coneL = new THREE.ConeGeometry(.5, 1, 14, 1, true); coneL.rotateX(Math.PI); coneL.translate(0, -.5, 0);
  const plumeMat = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const plumeLift = new THREE.Group();
  for (const x of [-1.7, 1.7]) {
    const outer = new THREE.Mesh(coneL, plumeMat(0xff9a46, .5)), inner = new THREE.Mesh(coneL, plumeMat(0xbdf4ff, .85));
    outer.position.set(x, -.75, .5); inner.position.set(x, -.75, .5); inner.scale.set(.55, 1, .55); plumeLift.add(outer, inner);
  }
  const coneB = new THREE.ConeGeometry(.55, 1, 14, 1, true); coneB.rotateX(Math.PI / 2); coneB.translate(0, 0, .5);
  const plumeDrive = new THREE.Group();
  { const o = new THREE.Mesh(coneB, plumeMat(0x6fd8ff, .5)), i = new THREE.Mesh(coneB, plumeMat(0xffffff, .85)); i.scale.set(.5, .5, 1); plumeDrive.add(o, i); plumeDrive.position.set(0, .15, 4.7); }
  const engineLight = new THREE.PointLight(0xffb070, 0, 90, 1.6);
  modules.add(plumeLift, plumeDrive, engineLight);
  engineLight.position.set(0, -2.4, .5);

  /* Staub unter dem Hubtriebwerk, Sternenstaub im Transfer, Sonnenflare */
  const dustN = 90, dustPos = new Float32Array(dustN * 3), dustLife = new Float32Array(dustN), dustVel = new Float32Array(dustN * 3);
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({ color: 0xb9b2a6, size: 7, map: ctx.softTex, sizeAttenuation: true, transparent: true, opacity: .45, depthWrite: false, fog: false });
  const dust = new THREE.Points(dustGeo, dustMat); dust.frustumCulled = false; root.add(dust);
  dustPos.fill(-1e9);
  const sdN = 260, sdPos = new Float32Array(sdN * 3);
  for (let i = 0; i < sdN * 3; i++) sdPos[i] = (Math.random() - .5) * 900;
  const sdGeo = new THREE.BufferGeometry(); sdGeo.setAttribute('position', new THREE.BufferAttribute(sdPos, 3));
  const sdMat = new THREE.PointsMaterial({ color: 0xcfe6ff, size: 1.4, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, fog: false });
  const sdust = new THREE.Points(sdGeo, sdMat); sdust.frustumCulled = false; root.add(sdust);
  const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: ctx.softTex, color: 0xfff1d6, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  flare.scale.setScalar(900); flare.frustumCulled = false; root.add(flare);

  root.visible = false;

  /* ----- Zustand ----- */
  let design = null, stats = rangerStats(null), phase = '', mode = 1, th = 0, fuel = 0, energy = 0, s = 0, sd = 0;
  let armed = false, resting = true, restT = 0, ready = false, capsule = 0, warn = '', warnT = 0, snap = null, retryT = 0, onPadNow = false;
  let crashLock = 0, cameraReady = false, shotT = 0, dustHead = 0, lastMsg = '', assistInfo = '';
  const P = new V3(), Vv = new V3(), Qs = new Q4(), W = new V3(), arcA = new V3(), arcB = new V3(), dirArc = new V3();
  const wantV = new V3(), objV = new V3(), events = [], T1 = new V3(), T2 = new V3(), T3 = new V3(), T4 = new V3(), Qa = new Q4(), Qb = new Q4();
  const eye = new V3(), look = new V3(), lookS = new V3(), up = new V3(0, 1, 0);
  const isVert = () => phase === 'ascent' || phase === 'descent' || phase === 'ascentMoon' || phase === 'descentEarth';
  const isArc = () => phase === 'transfer' || phase === 'transferBack';
  const gOf = () => (phase === 'descent' || phase === 'ascentMoon' || phase === 'landed') ? G_MOON : G_EARTH;
  const onMoon = () => phase === 'descent' || phase === 'ascentMoon' || phase === 'landed';
  const groundAt = (x, z) => {
    if (onMoon()) return moonGround(x, z);
    const dx = x - home.x, dz = z - home.z;
    return dx * dx + dz * dz < 14 * 14 ? home.y : ground(x, z);
  };
  const alt = () => P.y - CLEAR - groundAt(P.x, P.z);
  const levelQuat = () => { const n = T1.set(0, 0, -1).applyQuaternion(Qs); return Qa.setFromAxisAngle(up, Math.atan2(-n.x, -n.z)); };
  const say = (k, t) => events.push({ k, t });

  function setWarn(t, sec = 2.2) { warn = t; warnT = sec; }
  function startLeg(name, pos, vel, q) {
    phase = name; P.copy(pos); Vv.copy(vel); if (q) Qs.copy(q); W.set(0, 0, 0); th = 0; s = 0; sd = 0; armed = false; resting = false; restT = 0; onPadNow = false;
    if (isArc()) {
      arcA.copy(P); arcB.copy(name === 'transfer' ? arriveM : orbitE).sub(arcA); dirArc.copy(arcB).normalize(); arcB.add(arcA);
      sd = Math.max(0, Vv.dot(dirArc)); Vv.set(0, 0, 0);
    }
    snap = { name, P: P.clone(), V: Vv.clone(), Q: Qs.clone(), fuel: Math.max(fuel, stats.fuel * .5), energy: Math.max(energy, stats.energy * .6) };
    say('leg', name);
  }
  function retryLeg() {
    const k = snap; fuel = k.fuel; energy = k.energy; cameraReady = false;
    startLeg(k.name, k.P, k.V, k.Q);
    if (k.name === 'ascent' || k.name === 'ascentMoon') { resting = true; }
    say('retry', k.name);
  }
  function crash(msg) { say('crash', msg); setWarn(msg, 4); crashLock = 2.6; }

  /* ----- Aufbau / Ablauf ----- */
  function prepare(build, craft) {
    design = build || {}; stats = rangerStats(design); craft.add(modules); cameraReady = false;
    const grid = design.grid || [], place = (m, i) => m.position.set((i % 5 - 2) * 1.3, .52, (Math.floor(i / 5) - 1) * 1.55);
    for (const k of ['start', 'drive', 'gear']) { const i = grid.indexOf(k); blocks[k].visible = i >= 0; if (i >= 0) place(blocks[k], i); }
    for (const [k, list] of Object.entries(pools)) {
      let used = 0;
      grid.forEach((p, i) => { if (p === k && used < list.length) { list[used].visible = true; place(list[used], i); used++; } });
      for (let j = used; j < list.length; j++) list[j].visible = false;
    }
    landingGear.scale.x = design.gear === 'wide' ? 1.35 : 1;
    plumeLift.visible = plumeDrive.visible = false; engineLight.intensity = 0;
  }
  function begin(build, craft) {
    prepare(build, craft); root.visible = true; mode = +(ctx.store?.get?.('klamm-moon-mode') ?? 2); if (!(mode >= 0 && mode <= 2)) mode = 2;
    fuel = stats.fuel; energy = stats.energy; ready = false; capsule = 0; warn = ''; crashLock = 0; retryT = 0; events.length = 0;
    startLeg('ascent', start, new V3(), new Q4()); resting = true; Qs.identity(); cameraReady = false; shotT = 0;
  }
  function end() { root.visible = false; modules.removeFromParent(); phase = ''; plumeLift.visible = plumeDrive.visible = false; engineLight.intensity = 0; }
  function depart() { if (phase === 'landed' && ready) { startLeg('ascentMoon', P, new V3(), Qs); resting = true; } }
  function setMode(m) { mode = clamp(m | 0, 0, 2); ctx.store?.set?.('klamm-moon-mode', String(mode)); return MODES[mode]; }
  function cycleMode() { return setMode((mode + 1) % 3); }
  function setThrottle(v) { th = clamp(v, 0, 1); armed = armed || v > .05; }
  function drain() { return events.splice(0); }

  /* ----- Regelung ----- */
  function alignRates(target, from, wmax, gain) { // Drehrate (Körperkoordinaten), die 'from' auf 'target' dreht
    T3.copy(from).cross(target); const sin = T3.length(), cos = clamp(from.dot(target), -1, 1);
    const angle = Math.atan2(sin, cos);
    if (sin < 1e-5) { if (cos > 0) return T3.set(0, 0, 0); T3.set(1, 0, 0).applyQuaternion(Qs); }
    T3.normalize().multiplyScalar(clamp(angle * gain, 0, wmax));
    Qb.copy(Qs).invert(); return T3.applyQuaternion(Qb);
  }
  function approach(w, target, rate) { for (const k of ['x', 'y', 'z']) { const d = target[k] - w[k]; w[k] += clamp(d, -rate, rate); } }

  // Arcade landing in the assisted game mode. Move across the displayed
  // landing area first, then lower the prop straight onto the deck.
  function arcadeLanding(dt, ship) {
    const moon = phase === 'descent';
    const deck = moon ? padC : home;
    const deckHeight = groundAt(deck.x, deck.z) + CLEAR;
    const dx = deck.x - P.x, dz = deck.z - P.z;
    const distance = Math.hypot(dx, dz);
    const fraction = distance ? Math.min(1, dt * 12 / distance) : 0;
    Vv.set(dx * fraction / dt, 0, dz * fraction / dt);
    P.x += dx * fraction;
    P.z += dz * fraction;
    Qs.slerp(levelQuat(), Math.min(1, dt * 4));
    W.set(0, 0, 0);
    const height = P.y - deckHeight;
    if (distance > 0.05) {
      assistInfo = 'Richtet den Ranger über dem Landefeld aus';
    } else {
      const speed = Math.min(58, Math.max(1, height * 0.45));
      Vv.y = -Math.min(Math.max(0, height) / dt, speed);
      P.y += Vv.y * dt;
      assistInfo = 'Setzt den Ranger senkrecht ab';
    }
    th = P.y > deckHeight ? (moon ? stats.moonHover : stats.hover) : 0;
    if (distance <= 0.05 && P.y <= deckHeight + 0.02) {
      P.set(deck.x, deckHeight, deck.z);
      Vv.set(0, 0, 0);
      say('touch', '0');
      if (!moon) { say('home', 'Landung am Horst bestätigt'); publish(ship, dt); return true; }
      phase = 'landed'; capsule = 0; ready = false; say('leg', 'landed');
    }
    publish(ship, dt);
    return false;
  }

  function tick(dt, input, ship) {
    if (!phase) return false;
    shotT += dt;
    if (crashLock > 0) { crashLock -= dt; if (crashLock <= 0) retryLeg(); publish(ship, dt); return false; }
    warnT = Math.max(0, warnT - dt); if (!warnT) warn = '';
    if (mode === 2 && (phase === 'descent' || phase === 'descentEarth')) return arcadeLanding(dt, ship);
    const haveE = energy > .5, effMode = haveE ? mode : Math.min(mode, 1);
    const alpha = stats.torque * (haveE ? 1 : .15), wmax = 1.25;
    const boost = !!input.boost;
    let use = .3;
    if (phase === 'landed') {
      Vv.set(0, 0, 0); W.set(0, 0, 0); th = 0; Qs.slerp(levelQuat(), 1 - Math.exp(-dt * 5));
      capsule = Math.min(3, capsule + dt);
      if (!ready && capsule >= 3) { ready = true; fuel = Math.max(fuel, stats.fuel * .8); energy = stats.energy; say('capsule', 'Messkapsel an Bord · Posten betankt'); }
      if (ready && (input.thr > .35 || boost)) depart();
      energy = Math.min(stats.energy, energy + stats.regen * dt);
      publish(ship, dt); return false;
    }
    const cmdP = input.pitch, cmdY = input.yaw, cmdR = input.roll;
    if (isVert()) {
      const g = gOf(), aMax = stats.lift, hgt = alt();
      Qs.normalize(); const upB = T2.set(0, 1, 0).applyQuaternion(Qs), noseB = T4.set(0, 0, -1).applyQuaternion(Qs);
      let thCmd = th, tgtUp = null;
      if (effMode < 2) {
        th = clamp(th + input.thr * dt * .55, 0, 1); thCmd = boost ? 1 : th; if (input.thr > .1 || boost) armed = true;
        assistInfo = '';
      } else {
        if (input.thr > .1 || boost) armed = true;
        const cap = onMoon() ? 48 : 65, climb = phase === 'ascent' || phase === 'ascentMoon';
        let vt, ffDec = 0;
        if (climb) { const top = phase === 'ascent' ? orbitE.y : surface.y + MOON_ORB_H; vt = clamp((top - P.y) * .45 + 6, 6, phase === 'ascent' ? 85 : 60); if (!armed) vt = 0; }
        else { const aDec = Math.max((aMax - g) * .4, 1.2); const raw = Math.sqrt(2 * aDec * Math.max(hgt - 2, 0)) * .85 + 1.1; vt = -Math.min(raw, cap); ffDec = raw < cap ? aDec * .85 * sstep(6, 25, hgt) : 0; }
        // horizontale Wunschgeschwindigkeit aus den Sticks (in Flugrichtung der Nase)
        const f = T1.set(noseB.x, 0, noseB.z); if (f.lengthSq() < .02) f.set(0, 0, -1); f.normalize();
        const r = new V3(-f.z, 0, f.x);
        const vdes = new V3().addScaledVector(f, cmdP * 12).addScaledVector(r, cmdR * 12);
        const vh = new V3(Vv.x, 0, Vv.z), ah = vdes.sub(vh).multiplyScalar(.8);
        if (ah.length() > 4) ah.setLength(4);
        const az = clamp((vt - Vv.y) * 2.6 + ffDec, -g * .8, aMax - g);
        const total = new V3(ah.x, g + az, ah.z), lim = Math.tan(22 * Math.PI / 180);
        const hz = Math.hypot(total.x, total.z); if (hz > total.y * lim) { total.x *= total.y * lim / hz; total.z *= total.y * lim / hz; }
        thCmd = armed || !climb ? clamp(total.length() / aMax, 0, 1) : 0; th = thCmd;
        tgtUp = total.normalize();
        assistInfo = climb ? 'Steigrate ' + vt.toFixed(0) + ' m/s' : 'Ziel-Sinkrate ' + vt.toFixed(1) + ' m/s';
        if (resting && (climb ? !armed : true)) { tgtUp = up; thCmd = 0; th = 0; }
      }
      const thrOn = fuel > 0 ? thCmd : 0;
      // Lage
      if (resting) { W.set(0, 0, 0); Qs.slerp(levelQuat(), 1 - Math.exp(-dt * 7)); }
      else if (effMode === 0) { W.x += -cmdP * alpha * dt; W.y += -cmdY * alpha * dt; W.z += -cmdR * alpha * dt; use += (Math.abs(cmdP) + Math.abs(cmdY) + Math.abs(cmdR)) * 1.6; }
      else if (effMode === 1) { approach(W, T1.set(-cmdP * wmax, -cmdY * wmax * .8, -cmdR * wmax), alpha * dt * 1.6); use += 1 + (Math.abs(cmdP) + Math.abs(cmdY) + Math.abs(cmdR)) * 1.6; }
      else { const wr = alignRates(tgtUp, upB, wmax, 3).clone(); wr.y += -cmdY * wmax * .8; approach(W, wr, alpha * dt * 2); use += 2.2; }
      if (W.lengthSq() > 1e-10) { Qa.setFromAxisAngle(T1.copy(W).normalize(), W.length() * dt); Qs.multiply(Qa).normalize(); }
      // Translation
      const thrustAcc = aMax * thrOn;
      if (resting) {
        if (thrustAcc > g * 1.02 && upB.y > .3) { resting = false; restT = 0; say('liftoff', phase); }
        else { Vv.set(0, 0, 0); restT += dt; }
      }
      if (!resting) {
        T1.copy(upB).multiplyScalar(thrustAcc); T1.y -= g;
        if (!onMoon()) { T1.addScaledVector(Vv, -.006); }
        Vv.addScaledVector(T1, dt); P.addScaledVector(Vv, dt);
        // Bodenkontakt
        const clear = alt();
        if (clear <= 0) {
          const vy = -Vv.y, vhm = Math.hypot(Vv.x, Vv.z), tilt = Math.acos(clamp(upB.y, -1, 1));
          if (vy > stats.vmax || vhm > 4.5 || tilt > stats.tilt) {
            crash(vy > stats.vmax ? 'HARTE LANDUNG · ' + vy.toFixed(1) + ' m/s' : tilt > stats.tilt ? 'ZU SCHRÄG AUFGESETZT' : 'ZU VIEL SEITLICHE FAHRT');
            P.y = groundAt(P.x, P.z) + CLEAR; Vv.set(0, 0, 0); W.set(0, 0, 0); publish(ship, dt); return false;
          }
          P.y = groundAt(P.x, P.z) + CLEAR; Vv.set(0, 0, 0); resting = true; restT = 0; say('touch', vy.toFixed(1));
        }
      }
      // Ziel erreicht?
      const pcx = onMoon() ? padC.x : home.x, pcz = onMoon() ? padC.z : home.z;
      onPadNow = Math.hypot(P.x - pcx, P.z - pcz) < stats.padTol;
      if (phase === 'ascent' && P.y >= orbitE.y - 10) { say('milestone', 'Orbitaltor erreicht'); startLeg('transfer', P, Vv, Qs); }
      else if (phase === 'ascentMoon' && P.y >= surface.y + MOON_ORB_H - 8) { startLeg('transferBack', P, Vv, Qs); }
      else if (phase === 'descent' && resting && onPadNow && restT > 1.2 && th < .05) { phase = 'landed'; capsule = 0; ready = false; say('leg', 'landed'); }
      else if (phase === 'descent' && resting && !onPadNow && restT > 1 && !warn) setWarn('Außerhalb des Landerings · abheben und neu ansetzen', 3);
      else if (phase === 'descentEarth' && resting && onPadNow && restT > 1.5 && th < .05) { say('home', 'Landung am Horst bestätigt'); publish(ship, dt); return true; }
      else if (phase === 'descentEarth' && resting && !onPadNow && restT > 1 && !warn) setWarn('Nicht auf der Plattform · abheben und korrigieren', 3);
      if (!resting && fuel <= 0 && !warn) setWarn('TREIBSTOFF LEER', 2);
      if (!resting) fuel = Math.max(0, fuel - stats.liftBurn * thrOn * dt);
    } else if (isArc()) {
      const aD = stats.drive * .9, rem = ARC - s;
      Qs.normalize(); const noseB = T4.set(0, 0, -1).applyQuaternion(Qs), upB = T2.set(0, 1, 0).applyQuaternion(Qs);
      let thCmd = th;
      if (effMode < 2) {
        th = clamp(th + input.thr * dt * .55, 0, 1); thCmd = boost ? 1 : th;
        if (effMode === 0) { W.x += -cmdP * alpha * dt; W.y += -cmdY * alpha * dt; W.z += -cmdR * alpha * dt; use += (Math.abs(cmdP) + Math.abs(cmdY) + Math.abs(cmdR)) * 1.6; }
        else { approach(W, T1.set(-cmdP * wmax, -cmdY * wmax * .8, -cmdR * wmax), alpha * dt * 1.6); use += 1 + (Math.abs(cmdP) + Math.abs(cmdY) + Math.abs(cmdR)) * 1.6; }
        assistInfo = '';
      } else {
        const brakeDist = sd * sd / (2 * aD), vcr = Math.sqrt(aD * ARC) * .8;
        let want = dirArc, burn = 0;
        if (sd > 8 && rem <= brakeDist * 1.2 + sd * 4.2 + 60) { want = wantV.copy(dirArc).multiplyScalar(-1); burn = 1; assistInfo = 'Bremsbrennen'; }
        else if (sd < vcr * .98 && !(sd > 8 && rem < brakeDist * 2 + sd * 6)) { burn = 1; assistInfo = 'Beschleunigen'; }
        else assistInfo = 'Gleitflug';
        if (rem < 150 && sd >= 8) burn = want === dirArc ? 0 : burn;
        if (rem < 150 && sd < 8) { want = dirArc; burn = 1; assistInfo = 'Anflug'; }
        const wr = alignRates(want, noseB, wmax, 2.6).clone();
        const right = T1.set(1, 0, 0).applyQuaternion(Qs); wr.z += -right.y * 1.8;
        approach(W, wr, alpha * dt * 2); use += 2.2;
        const al = clamp(noseB.dot(want), 0, 1); th = thCmd = burn * al * al * al;
      }
      if (W.lengthSq() > 1e-10) { Qa.setFromAxisAngle(T1.copy(W).normalize(), W.length() * dt); Qs.multiply(Qa).normalize(); }
      const align = clamp(dirArc.dot(noseB), -1, 1), thrOn = fuel > 0 ? thCmd : 0;
      sd += aD / .9 * thrOn * align * dt; s += sd * dt;
      fuel = Math.max(0, fuel - stats.driveBurn * thrOn * dt);
      if (s < 0) { s = 0; sd = Math.max(0, sd); }
      const p = clamp(s / ARC, 0, 1); P.lerpVectors(arcA, arcB, p);
      if (!warn) {
        const bd = sd * sd / (2 * aD);
        if (rem < bd * 1.3 + 60 && sd > 12 && effMode < 2 && (align > -.5)) setWarn('BREMSEN · Nase gegen die Flugrichtung drehen, Schub geben', 1.2);
        else if (fuel <= 0) setWarn('TREIBSTOFF LEER', 2);
        else if (th > .2 && align < .35 && effMode < 2) setWarn('Nase auf das Ziel ausrichten', 1.2);
      }
      if (s >= ARC) {
        if (sd > 30) { s = ARC - 1; crash('ZU SCHNELL AM ZIEL · ÜBERFLUG'); }
        else {
          const nxt = phase === 'transfer' ? 'descent' : 'descentEarth';
          Qs.copy(Qs); startLeg(nxt, arcB, T1.set(0, -16, 0), new Q4());
        }
      }
    }
    // Energie
    energy = clamp(energy + (stats.regen - use * .35) * dt, 0, stats.energy);
    if (energy <= .5 && !warn) setWarn('ENERGIE ERSCHÖPFT · Assistenz aus', 2.5);
    publish(ship, dt);
    return false;
  }

  /* ----- Ausgabe an Spiel (Position, Schub), Effekte ----- */
  function publish(ship, dt) {
    ship.prev.copy(ship.p); ship.p.copy(P); ship.q.copy(Qs);
    if (isArc()) ship.v.copy(dirArc).multiplyScalar(sd); else ship.v.copy(Vv);
    ship.w?.set?.(0, 0, 0);
    ship.agl = isVert() || phase === 'landed' ? alt() : 99999;
    const thrOn = phase === 'landed' ? 0 : fuel > 0 ? th : 0;
    ship.thr = thrOn * (resting && isVert() ? .55 : 1); ship.gl = 1; ship.energy = energy / stats.energy;
    const vert = isVert() && !resting || (isVert() && thrOn > .05);
    plumeLift.visible = isVert() && thrOn > .02; plumeDrive.visible = isArc() && thrOn > .02;
    const flick = .9 + .1 * Math.sin(performance.now() * .05);
    plumeLift.scale.set(1, (.8 + thrOn * 4.2) * flick, 1); plumeDrive.scale.set(1, 1, (1 + thrOn * 7) * flick);
    engineLight.intensity = thrOn * (isVert() ? 90 : 25);
    landingGear.visible = isVert() ? alt() < 90 : phase === 'landed';
    blocks.gear.visible = !!design && design.grid?.includes('gear');
    // Staub, wenn der Strahl den Boden trifft
    const h = isVert() || phase === 'landed' ? alt() : 1e9;
    const dusty = h < 28 && thrOn > .06;
    for (let i = 0; i < dustN; i++) {
      if (dustLife[i] > 0) {
        dustLife[i] -= dt; dustPos[i * 3] += dustVel[i * 3] * dt; dustPos[i * 3 + 1] += dustVel[i * 3 + 1] * dt; dustPos[i * 3 + 2] += dustVel[i * 3 + 2] * dt;
        dustVel[i * 3] *= .985; dustVel[i * 3 + 2] *= .985;
        if (dustLife[i] <= 0) dustPos[i * 3 + 1] = -1e9;
      }
    }
    if (dusty && root.visible) {
      const n = Math.ceil(thrOn * 3);
      for (let k = 0; k < n; k++) {
        const i = dustHead = (dustHead + 1) % dustN, a = Math.random() * Math.PI * 2, v = (6 + Math.random() * 14) * thrOn * (onMoon() ? 1.8 : 1);
        dustPos[i * 3] = P.x + Math.cos(a) * 1.5; dustPos[i * 3 + 1] = P.y - h - CLEAR + .5; dustPos[i * 3 + 2] = P.z + Math.sin(a) * 1.5;
        dustVel[i * 3] = Math.cos(a) * v; dustVel[i * 3 + 1] = 1 + Math.random() * 3; dustVel[i * 3 + 2] = Math.sin(a) * v; dustLife[i] = 2.4 + Math.random() * 2;
      }
    }
    dustGeo.attributes.position.needsUpdate = true; dustMat.color.set(onMoon() ? 0x9d9a95 : 0xb7a98f);
    // Pult-Beleuchtung der Marker
    gateGlow.material.opacity = .14 + .06 * Math.sin(performance.now() * .004);
    ring.scale.setScalar(1 + .03 * Math.sin(performance.now() * .006));
  }

  /* ----- Kamera: Verfolger, abhängig von Etappe ----- */
  function camera(cam, ship, dt) {
    const t = ctx.sunDir; const k = 1 - Math.exp(-dt * 4.5);
    if (isArc()) {
      eye.set(0, 3.4, 15).applyQuaternion(Qs).add(P); look.set(0, .6, -70).applyQuaternion(Qs).add(P);
    } else {
      const f = T1.set(0, 0, -1).applyQuaternion(Qs); f.y = 0; if (f.lengthSq() < .05) f.set(0, 0, -1); f.normalize();
      const h = Math.max(0, alt()), d = lerp(15, 26, sstep(3, 70, h)), hg = lerp(6.5, 9.5, sstep(3, 70, h)), tilt = isVert() ? 0 : 0;
      eye.copy(P).addScaledVector(f, -d); eye.y += hg + tilt; look.copy(P).addScaledVector(f, 14); look.y -= lerp(.6, 3.2, sstep(2, 40, h));
    }
    if (!cameraReady) { cam.position.copy(eye); lookS.copy(look); cameraReady = true; }
    else if (cam.position.distanceToSquared(eye) > 90000) { cam.position.copy(eye); lookS.copy(look); }
    else { cam.position.lerp(eye, k); lookS.lerp(look, 1 - Math.exp(-dt * 6)); }
    const breath = Math.max(0, th) * (ctx.steady?.() ? 0 : 1);
    if (breath > 0) { cam.position.x += (Math.random() - .5) * breath * .05; cam.position.y += (Math.random() - .5) * breath * .05; }
    cam.up.set(0, 1, 0); cam.lookAt(lookS);
    // Himmel- und Raumeffekte folgen der Kamera
    const vac = vacuum();
    if (t) flare.position.copy(cam.position).addScaledVector(t, 4500);
    flare.material.opacity = (.12 + vac * .55) * (isArc() ? 1 : 1);
    sdMat.opacity = isArc() ? .8 * clamp(sd / 60, 0, 1) : 0;
    if (isArc()) {
      const sp = sd * .9 * dt, base = sdust.position.set(0, 0, 0);
      for (let i = 0; i < sdN; i++) {
        T1.set(sdPos[i * 3], sdPos[i * 3 + 1], sdPos[i * 3 + 2]).addScaledVector(dirArc, -sp);
        for (const a of ['x', 'y', 'z']) { if (T1[a] > 450) T1[a] -= 900; else if (T1[a] < -450) T1[a] += 900; }
        sdPos[i * 3] = T1.x; sdPos[i * 3 + 1] = T1.y; sdPos[i * 3 + 2] = T1.z;
      }
      sdust.position.copy(cam.position); sdGeo.attributes.position.needsUpdate = true;
    }
  }
  function vacuum() {
    if (!phase) return 0;
    if (onMoon() || isArc()) return 1;
    return sstep(start.y + 700, start.y + 2300, P.y);
  }

  /* ----- Anzeige ----- */
  function hint() {
    if (crashLock > 0) return 'Etappe wird neu gestartet · Treibstoff teilweise aufgefüllt';
    const assist = mode === 2;
    const hv = (phase === 'ascent' ? stats.hover : onMoon() ? stats.moonHover : stats.hover) * 100;
    if (phase === 'ascent') return resting && !armed ? (assist ? 'Startbereit · W oder linker Stick hoch gibt Schub, der Assistent steigt selbst' : 'Startbereit · Schub über ' + hv.toFixed(0) + '% hebt ab (Schwebepunkt)') : assist ? 'Aufstieg zum Orbitaltor · Sticks steuern die Seitwärtsfahrt' : 'Aufstieg · Nase halten, Schub über ' + hv.toFixed(0) + '% zum Steigen';
    if (phase === 'transfer') return assist ? 'Transferautomatik · ' + (assistInfo || 'Gleitflug') : 'Transfer · Nase aufs Ziel, Schub geben; zum Bremsen Nase drehen';
    if (phase === 'descent') return assist ? 'Landehilfe aktiv · ' + assistInfo + ' · M für manuelle Kontrolle' : 'Mondanflug · Sinkrate unter ' + stats.vmax.toFixed(1) + ' m/s halten, Schwebepunkt ' + hv.toFixed(0) + '%';
    if (phase === 'landed') return ready ? 'Mondlandung · Messkapsel an Bord · Schub oder „Heimkehren“' : 'Mondlandung · Messkapsel wird verladen …';
    if (phase === 'ascentMoon') return resting && !armed ? 'Mondstart · Schub geben' : 'Mondstart · aufsteigen auf ' + MOON_ORB_H + ' m';
    if (phase === 'transferBack') return assist ? 'Heimflug-Automatik · ' + (assistInfo || 'Gleitflug') : 'Heimflug · Nase zur Erde, Schub, rechtzeitig bremsen';
    return assist ? 'Landehilfe aktiv · ' + assistInfo + ' · M für manuelle Kontrolle' : 'Landeanflug · Sinkrate unter ' + stats.vmax.toFixed(1) + ' m/s';
  }
  function objective() {
    if (phase === 'ascent') return { p: orbitE, l: 'Orbitaltor' };
    if (isArc()) { const tgt = phase === 'transfer' ? 'Mondfeld' : 'Horst'; return { p: objV.copy(dirArc).multiplyScalar(ARC - s).add(P), l: tgt }; }
    if (phase === 'ascentMoon') return { p: objV.set(P.x, surface.y + MOON_ORB_H, P.z), l: 'Mondorbit' };
    if (onMoon()) return { p: ring.position, l: 'Landering' };
    return { p: start, l: 'Horst' };
  }
  function hud() {
    const vert = isVert() || phase === 'landed', h = vert ? alt() : 0, vy = vert ? Vv.y : 0;
    const upB = T2.set(0, 1, 0).applyQuaternion(Qs), nose = T4.set(0, 0, -1).applyQuaternion(Qs), right = T1.set(1, 0, 0).applyQuaternion(Qs);
    const pitch = Math.asin(clamp(nose.y, -1, 1)), roll = Math.atan2(right.y, upB.y), tilt = Math.acos(clamp(upB.y, -1, 1));
    const hz = Math.hypot(Vv.x, Vv.z);
    const climb = phase === 'ascent' || phase === 'ascentMoon';
    const risky = !climb && vert && h < 60 && (-vy > stats.vmax * .9 || tilt > stats.tilt * .9);
    return {
      phase, mode, modeName: MODES[mode], th, hover: isVert() ? (onMoon() ? stats.moonHover : stats.hover) : 0, thrust: fuel > 0 ? th : 0,
      fuel: fuel / stats.fuel, energy: energy / stats.energy, fuelAbs: fuel, energyAbs: energy,
      vert, alt: h, vy, vh: hz, tilt, pitch, roll, arc: isArc(), rem: ARC - s, sd, remKm: (ARC - s) / 1000,
      brake: isArc() ? sd * sd / (2 * stats.drive * .9) : 0, assist: mode === 2, info: assistInfo, warn, risky,
      vmax: stats.vmax, tiltMax: stats.tilt, onPad: onPadNow, resting, ready, capsule, align: isArc() ? dirArc.dot(nose) : 0, twr: stats.twr, gOn: onMoon() ? 'MOND' : 'ERDE', locked: crashLock > 0
    };
  }

  return {
    prepare, begin, end, depart, tick, camera, hint, drain, hud, setMode, cycleMode, setThrottle, stats: () => stats,
    get phase() { return phase; }, get objective() { return objective(); }, get vacuum() { return vacuum(); }, get ready() { return ready; },
    get mode() { return mode; }, get throttle() { return th; }
  };
}
