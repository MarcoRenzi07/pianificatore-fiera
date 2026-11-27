// Modellino 3D del padiglione (three.js 0.170, vendor/three). Stessa geometria dello scenario,
// stesse posizioni delle persone del motore, stesso colore dei livelli (texture del pavimento).
// Resa Control Room: pavimento in cemento lucido, involucro parziale con finestre, stand preallestiti
// con insegne leggibili e arredi semplici per settore. Arredi, piante e insegne sono rappresentazione:
// non entrano nel calcolo (acustica e percorsi usano solo lo scenario).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { C, SECTOR_COLORS, RAMPS, rampCss, mixHex } from './palette.js';
import { motion } from './motion.js';

const HALL_WALL_H = 7.5, FRONT_WALL_H = 1.1, STAND_WALL_H = 2.6, HEADER_Y = 3.15, HEADER_H = 0.95, AGENT_H = 1.62;
const OBST_H = { Pilastro: 7.5, 'Info point': 1.1, 'Area ristoro': 1.1, 'Servizi igienici': 2.8 };
const FOV = 32;
const MINT = new THREE.Color(C.sign);

export function createScene(container, scn0, { onSelect, onHome, requestDraw }) {
  const probe = document.createElement('canvas');
  if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) throw new Error('WebGL non disponibile');
  // dettaglio ridotto su schermi piccoli o hardware limitato
  const lite = window.innerWidth < 700 || (navigator.hardwareConcurrency || 8) <= 4 || /[?&]lite=1/.test(location.search);

  let scn = scn0;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(lite ? 1.25 : 2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = !lite;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.domElement.setAttribute('aria-label', 'Modellino 3D del padiglione: trascina per ruotare, rotella per lo zoom, clic su uno stand per selezionarlo');
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.tabIndex = 0;
  renderer.domElement.id = 'modellino';
  container.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0E1924');
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 900);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.35; controls.minDistance = 10; controls.maxDistance = 320;
  controls.screenSpacePanning = true;
  controls.enabled = false;

  scene.add(new THREE.HemisphereLight('#D6E6F2', '#2A3542', 1.0));
  const sun = new THREE.DirectionalLight('#FFF4E6', 1.45);
  // luce di riempimento fredda dal lato opposto: ombre meno nere, volumi più leggibili
  const fill = new THREE.DirectionalLight('#BFD6EA', 0.35); fill.position.set(60, 40, -50); scene.add(fill);
  sun.castShadow = !lite;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);

  const root = new THREE.Group(); scene.add(root);
  const standGroup = new THREE.Group(); root.add(standGroup);
  const ghostGroup = new THREE.Group(); root.add(ghostGroup);
  const ringGroup = new THREE.Group(); root.add(ringGroup);
  const freeGroup = new THREE.Group(); root.add(freeGroup);
  let freeKey = '';
  let floorOverlay, bodies, heads, slowMarks, personShadow, selectGroup, selectLabel;
  const stands = new Map(); // id -> { group, key, w, h }
  const current = { rects: {}, assignment: {}, selected: null };
  let ghostsKey = '';

  const W = () => scn.hall.w, H = () => scn.hall.h;
  const wx = (x) => x - W() / 2, wz = (y) => y - H() / 2;

  // ---------------------------------------------------------------- materiali condivisi
  const M = {
    frame: new THREE.MeshStandardMaterial({ color: '#2B3036', roughness: 0.45, metalness: 0.6 }),
    header: new THREE.MeshStandardMaterial({ color: '#23292F', roughness: 0.55, metalness: 0.2 }),
    panel: new THREE.MeshStandardMaterial({ color: '#E9E4DB', roughness: 0.8 }),
    panelOut: new THREE.MeshStandardMaterial({ color: '#3A4047', roughness: 0.7 }),
    glow: new THREE.MeshStandardMaterial({ color: '#FFE3BA', emissive: '#FFD9A0', emissiveIntensity: 1.6, roughness: 1 }),
    white: new THREE.MeshStandardMaterial({ color: '#F2F0EB', roughness: 0.55 }),
    wood: new THREE.MeshStandardMaterial({ color: '#B48A63', roughness: 0.6 }),
    dark: new THREE.MeshStandardMaterial({ color: '#30363D', roughness: 0.6 }),
    fabric: new THREE.MeshStandardMaterial({ color: '#E7E1D6', roughness: 0.95 }),
    leaf: new THREE.MeshStandardMaterial({ color: '#3E7A4C', roughness: 0.85, flatShading: true }),
    pot: new THREE.MeshStandardMaterial({ color: '#2E3439', roughness: 0.6 }),
    hallWall: new THREE.MeshStandardMaterial({ color: '#2A3641', roughness: 0.85 }),
    steel: new THREE.MeshStandardMaterial({ color: '#1C242C', roughness: 0.5, metalness: 0.5 }),
    window: new THREE.MeshStandardMaterial({ color: '#8FB3C9', emissive: '#5C88A6', emissiveIntensity: 0.55, roughness: 0.25, metalness: 0.1 }),
    obstacle: new THREE.MeshStandardMaterial({ color: '#4A5662', roughness: 0.7 }),
    column: new THREE.MeshStandardMaterial({ color: '#58636E', roughness: 0.6, metalness: 0.2 }),
    metal: new THREE.MeshStandardMaterial({ color: '#9AA3AB', roughness: 0.35, metalness: 0.8 }),
    oak: new THREE.MeshStandardMaterial({ color: '#C9A47A', roughness: 0.55 }),
    walnut: new THREE.MeshStandardMaterial({ color: '#6E4E36', roughness: 0.55 }),
    sofa: new THREE.MeshStandardMaterial({ color: '#5B6770', roughness: 0.95 }),
    cream: new THREE.MeshStandardMaterial({ color: '#D9CFC0', roughness: 0.9 }),
    glass: new THREE.MeshStandardMaterial({ color: '#BFD8E4', roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.35 }),
    paper: new THREE.MeshStandardMaterial({ color: '#EDE6D6', roughness: 0.9 }),
    blob: new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, toneMapped: false }),
  };
  const G = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 16),
    potGeo: new THREE.CylinderGeometry(0.28, 0.22, 0.5, 14),
    leafGeo: new THREE.IcosahedronGeometry(0.55, 1),
    blobGeo: (() => { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); return g; })(),
    sphere: new THREE.SphereGeometry(0.5, 14, 10),
  };
  Object.values(G).forEach((g) => SHARED.geos.add(g));
  Object.values(M).forEach((m) => SHARED.mats.add(m));
  const box = (mat, w, h, d, x, y, z, id) => {
    const m = new THREE.Mesh(G.box, mat); m.scale.set(w, h, d); m.position.set(x, y, z);
    m.castShadow = !lite; m.receiveShadow = !lite; if (id) m.userData.standId = id; return m;
  };

  // Unisce i pezzi di un gruppo per materiale: stesso aspetto, molte meno chiamate di disegno.
  // Restano separati gli oggetti con texture propria (insegne, sprite) e quelli indicati da keep.
  function mergeByMaterial(group, { keep = () => false, cast = !lite, standId = null } = {}) {
    const buckets = new Map();
    group.updateMatrix();
    for (const ch of [...group.children]) {
      if (!ch.isMesh || ch.isInstancedMesh || keep(ch) || (ch.material && ch.material.map && !SHARED.mats.has(ch.material))) continue;
      ch.updateMatrix();
      const geo = ch.geometry.index ? ch.geometry.toNonIndexed() : ch.geometry.clone();
      geo.applyMatrix4(ch.matrix);
      for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
      if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
      const list = buckets.get(ch.material) || []; list.push(geo); buckets.set(ch.material, list);
      group.remove(ch);
    }
    for (const [mat, geos] of buckets) {
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = cast; m.receiveShadow = !lite;
      if (standId) m.userData.standId = standId;
      group.add(m);
    }
  }

  // ---------------------------------------------------------------- statico: pavimento, involucro, porte, ostacoli
  function buildStatic() {
    for (const ch of [...root.children]) if (![standGroup, ghostGroup, ringGroup, freeGroup].includes(ch)) { root.remove(ch); disposeDeep(ch, false); }
    const R = Math.hypot(W(), H());
    scene.fog = new THREE.Fog('#0E1924', R * 1.3, R * 3.4);
    // cemento lucido con giunti ogni 8 m
    const floorTex = concreteTexture(); floorTex.repeat.set(W() / 8, H() / 8);
    const floorMat = new THREE.MeshStandardMaterial({ color: '#8A939C', map: floorTex, roughness: 0.38, metalness: 0.08 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W(), H()), floorMat);
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; root.add(floor);
    // area esterna scura attorno al padiglione
    const outside = new THREE.Mesh(new THREE.PlaneGeometry(W() * 4, H() * 4), new THREE.MeshStandardMaterial({ color: '#111C26', roughness: 1 }));
    outside.rotation.x = -Math.PI / 2; outside.position.y = -0.02; root.add(outside);
    floorOverlay = new THREE.Mesh(new THREE.PlaneGeometry(W(), H()), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    floorOverlay.rotation.x = -Math.PI / 2; floorOverlay.position.y = 0.025; root.add(floorOverlay);

    // involucro: pareti alte con finestre a nord, ovest ed est; parete bassa a sud per vedere dentro
    const isDoor = (x, y) => scn.doors.some((d) => x >= d.x && x < d.x + d.w && y >= d.y && y < d.y + d.h);
    const runs = (len, fixed, horiz, height) => {
      let start = null;
      for (let i = 0; i <= len; i++) {
        const door = i === len || (horiz ? isDoor(i, fixed) : isDoor(fixed, i));
        if (!door && start === null) start = i;
        if ((door || i === len) && start !== null) {
          const l = i - start;
          const cx = horiz ? wx(start + l / 2) : wx(fixed === 0 ? 0.2 : W() - 0.2);
          const cz = horiz ? wz(fixed === 0 ? 0.2 : H() - 0.2) : wz(start + l / 2);
          root.add(box(M.hallWall, horiz ? l : 0.4, height, horiz ? 0.4 : l, cx, height / 2, cz));
          if (height > 3) {
            // fascia di finestre
            const win = new THREE.Mesh(G.box, M.window);
            win.scale.set(horiz ? l - 0.6 : 0.42, 1.8, horiz ? 0.42 : l - 0.6);
            win.position.set(cx, height - 1.6, cz); root.add(win);
          }
          start = null;
        }
        // sopra le porte delle pareti alte: architrave
        if (door && i < len && height > 3) {
          const cx = horiz ? wx(i + 0.5) : wx(fixed === 0 ? 0.2 : W() - 0.2), cz = horiz ? wz(fixed === 0 ? 0.2 : H() - 0.2) : wz(i + 0.5);
          root.add(box(M.hallWall, horiz ? 1 : 0.4, height - 3.4, horiz ? 0.4 : 1, cx, 3.4 + (height - 3.4) / 2, cz));
        }
      }
    };
    const shell = new THREE.Group(); root.add(shell);
    const rootAdd = root.add.bind(root);
    root.add = (...o) => shell.add(...o); // muri, pilastri e ostacoli finiscono nel gruppo da unire
    runs(W(), 0, true, HALL_WALL_H); runs(W(), H() - 1, true, FRONT_WALL_H);
    runs(H(), 0, false, HALL_WALL_H); runs(H(), W() - 1, false, HALL_WALL_H);
    // pilastri strutturali sulle pareti alte, ogni 10 m (fuori dalle aree percorribili: incassati nel muro)
    for (let x = 0; x <= W(); x += 10) root.add(box(M.steel, 0.5, HALL_WALL_H + 0.3, 0.6, wx(Math.min(W() - 0.3, Math.max(0.3, x))), (HALL_WALL_H + 0.3) / 2, wz(0.1)));
    for (let y = 10; y < H(); y += 10) { root.add(box(M.steel, 0.6, HALL_WALL_H + 0.3, 0.5, wx(0.1), (HALL_WALL_H + 0.3) / 2, wz(y))); root.add(box(M.steel, 0.6, HALL_WALL_H + 0.3, 0.5, wx(W() - 0.1), (HALL_WALL_H + 0.3) / 2, wz(y))); }
    // nome del padiglione sulla parete di fondo (dal nome dello scenario)
    const title = wallSign(scn.name || 'Padiglione', 'Area espositiva');
    const tw = Math.min(W() * 0.4, 28);
    title.scale.set(tw, tw * 0.25, 1); title.position.set(wx(W() * 0.72), HALL_WALL_H - 3.6, wz(0.45)); root.add(title);
    // porte: soglia colorata e cartello
    for (const d of scn.doors) {
      const col = d.kind === 'uscita' ? C.exit : d.kind === 'ingresso' ? C.entry : C.both;
      const m = new THREE.Mesh(G.box, new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.35, roughness: 0.5 }));
      m.scale.set(Math.max(d.w, 0.5), 0.05, Math.max(d.h, 0.5)); m.position.set(wx(d.x + d.w / 2), 0.03, wz(d.y + d.h / 2)); root.add(m);
      const sign = textSprite(d.name, col);
      sign.position.set(wx(d.x + d.w / 2), (d.y === H() - 1 ? FRONT_WALL_H : 3.4) + 1.2, wz(d.y + d.h / 2)); root.add(sign);
    }
    // ostacoli dello scenario
    for (const ob of scn.obstacles) {
      const h = OBST_H[ob.name] ?? 2;
      if (ob.name === 'Pilastro') {
        const c = new THREE.Mesh(G.cyl, M.column); c.scale.set(ob.w * 0.8, h, ob.h * 0.8);
        c.position.set(wx(ob.x + ob.w / 2), h / 2, wz(ob.y + ob.h / 2)); c.castShadow = !lite; root.add(c);
      } else {
        const m = box(ob.name === 'Info point' ? M.white : M.obstacle, ob.w, h, ob.h, wx(ob.x + ob.w / 2), h / 2, wz(ob.y + ob.h / 2));
        root.add(m);
        if (ob.w >= 2 || ob.h >= 3) { const s = textSprite(ob.name, C.inkSoft, 0.8); s.position.set(m.position.x, h + 0.9, m.position.z); root.add(s); }
      }
    }
    root.add = rootAdd;
    for (const ch of [...shell.children]) if (!ch.isMesh || (ch.material && ch.material.map) || ch.isSprite) { shell.remove(ch); root.add(ch); }
    mergeByMaterial(shell);
    // persone: corpo e testa istanziati, cerchio corallo sotto chi è rallentato
    const bodyGeo = new THREE.CapsuleGeometry(0.21, AGENT_H - 0.62, 3, 10); bodyGeo.translate(0, (AGENT_H - 0.62) / 2 + 0.21, 0);
    const headGeo = new THREE.SphereGeometry(0.13, 12, 10); headGeo.translate(0, AGENT_H - 0.05, 0);
    const max = 1200;
    bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ roughness: 0.75 }), max);
    heads = new THREE.InstancedMesh(headGeo, new THREE.MeshStandardMaterial({ roughness: 0.6 }), max);
    const ringGeo = new THREE.RingGeometry(0.3, 0.42, 24); ringGeo.rotateX(-Math.PI / 2); ringGeo.translate(0, 0.04, 0);
    personShadow = new THREE.InstancedMesh((() => { const g2 = new THREE.PlaneGeometry(0.9, 0.9); g2.rotateX(-Math.PI / 2); g2.translate(0, 0.03, 0); return g2; })(), M.blob, max);
    slowMarks = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ color: C.warn, transparent: true, opacity: 0.9, depthWrite: false }), max);
    for (const im of [bodies, heads, slowMarks, personShadow]) { im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0; im.frustumCulled = false; root.add(im); }
    bodies.castShadow = !lite; heads.castShadow = !lite;
    // selezione: cornice menta e cartello
    selectGroup = new THREE.Group(); selectGroup.visible = false; root.add(selectGroup);
    selectLabel = null;
    // luce e ombre dimensionate sul padiglione
    sun.position.set(-W() * 0.3, Math.max(60, R * 0.8), H() * 0.9); sun.target.position.set(0, 0, 0);
    const cam = sun.shadow.camera; cam.left = -W() * 0.62; cam.right = W() * 0.62; cam.top = H() * 0.75; cam.bottom = -H() * 0.75; cam.near = 1; cam.far = R * 3; cam.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- stand allestiti
  function sidesFor(id, rect, assignment) {
    // divisori sui lati che toccano un altro lotto occupato; insegne su tutti i lati verso un corridoio
    const occupied = new Set(Object.entries(assignment).filter(([k]) => k !== id).map(([, v]) => v));
    const touch = { n: false, s: false, w: false, e: false };
    const touchAny = { n: false, s: false, w: false, e: false };
    for (const sl of scn.slots) {
      if (sl.id === rect.slot) continue;
      const ovX = Math.min(sl.x + sl.w, rect.x + rect.w) - Math.max(sl.x, rect.x);
      const ovY = Math.min(sl.y + sl.h, rect.y + rect.h) - Math.max(sl.y, rect.y);
      const sides = [];
      if (ovX > 0 && sl.y + sl.h === rect.y) sides.push('n');
      if (ovX > 0 && sl.y === rect.y + rect.h) sides.push('s');
      if (ovY > 0 && sl.x + sl.w === rect.x) sides.push('w');
      if (ovY > 0 && sl.x === rect.x + rect.w) sides.push('e');
      for (const sd of sides) { touchAny[sd] = true; if (occupied.has(sl.id)) touch[sd] = true; }
    }
    const open = ['s', 'n', 'w', 'e'].filter((sd) => !touchAny[sd]);
    const front = open[0] || 's';
    const back = { s: 'n', n: 's', w: 'e', e: 'w' }[front];
    const walls = { ...touch, [back]: true };
    // le insegne vanno sui lati senza pareti (verso i corridoi); al massimo due
    const signs = ['s', 'n', 'w', 'e'].filter((sd) => !walls[sd]).slice(0, 2);
    if (!signs.length) signs.push(front);
    return { walls, front, signs };
  }

  // sistema locale dello stand rispetto al lato d'ingresso: u lungo il fronte, v verso il fondo
  function frameFor(f, w, h) {
    const along = f === 'n' || f === 's' ? w : h, depth = f === 'n' || f === 's' ? h : w;
    const at = (u, v) => {
      if (f === 's') return [u, h - v];
      if (f === 'n') return [w - u, v];
      if (f === 'w') return [v, h - u];
      return [w - v, u];
    };
    const rot = { s: 0, n: Math.PI, w: Math.PI / 2, e: -Math.PI / 2 }[f];
    return { along, depth, at, rot };
  }

  function buildStand(st, rect, sides) {
    const g = new THREE.Group(); g.userData.standId = st.id;
    const sector = SECTOR_COLORS[st.sector] || '#888888';
    const w = rect.w, h = rect.h, id = st.id;
    // pedana con moquette chiara, appena tinta dal settore
    const base = mixHex('#D8D2C8', sector, 0.14);
    const carpet = new THREE.Mesh(G.box, new THREE.MeshStandardMaterial({ color: base, roughness: 0.95 }));
    carpet.scale.set(w - 0.12, 0.07, h - 0.12); carpet.position.set(w / 2, 0.035, h / 2); carpet.receiveShadow = !lite; carpet.userData.standId = id; g.add(carpet);
    g.userData.carpet = carpet; g.userData.baseColor = base;
    // pareti leggere (interno chiaro) sui lati chiusi
    for (const [sd, on] of Object.entries(sides.walls)) {
      if (!on) continue;
      const horiz = sd === 'n' || sd === 's';
      const x = sd === 'w' ? 0.12 : sd === 'e' ? w - 0.12 : w / 2, z = sd === 'n' ? 0.12 : sd === 's' ? h - 0.12 : h / 2;
      g.add(box(M.panel, horiz ? w - 0.24 : 0.06, STAND_WALL_H, horiz ? 0.06 : h - 0.24, x, STAND_WALL_H / 2 + 0.07, z, id));
      // faccia esterna scura, come i gusci degli stand preallestiti
      const ox = sd === 'w' ? 0.05 : sd === 'e' ? w - 0.05 : w / 2, oz = sd === 'n' ? 0.05 : sd === 's' ? h - 0.05 : h / 2;
      g.add(box(M.panelOut, horiz ? w - 0.1 : 0.06, STAND_WALL_H + 0.1, horiz ? 0.06 : h - 0.1, ox, (STAND_WALL_H + 0.1) / 2 + 0.07, oz, id));
    }
    // telaio: montanti agli angoli e traversi in alto
    for (const [cx, cz] of [[0.06, 0.06], [w - 0.06, 0.06], [0.06, h - 0.06], [w - 0.06, h - 0.06]]) g.add(box(M.frame, 0.09, HEADER_Y + HEADER_H / 2, 0.09, cx, (HEADER_Y + HEADER_H / 2) / 2, cz, id));
    g.add(box(M.frame, w, 0.07, 0.07, w / 2, HEADER_Y + HEADER_H / 2, 0.06, id));
    g.add(box(M.frame, w, 0.07, 0.07, w / 2, HEADER_Y + HEADER_H / 2, h - 0.06, id));
    g.add(box(M.frame, 0.07, 0.07, h, 0.06, HEADER_Y + HEADER_H / 2, h / 2, id));
    g.add(box(M.frame, 0.07, 0.07, h, w - 0.06, HEADER_Y + HEADER_H / 2, h / 2, id));
    // insegne scure illuminate sui lati verso i corridoi, con numero del lotto e nome
    const signs = [];
    for (const sd of sides.signs) {
      const horiz = sd === 'n' || sd === 's';
      const len = (horiz ? w : h) - 0.2;
      // insegna proporzionata al fronte: più grande sugli stand ampi, come nelle fiere vere
      const hh = Math.max(HEADER_H, Math.min(1.6, len * 0.075));
      const hy = HEADER_Y + (hh - HEADER_H) / 2;
      const x = sd === 'w' ? 0.08 : sd === 'e' ? w - 0.08 : w / 2, z = sd === 'n' ? 0.08 : sd === 's' ? h - 0.08 : h / 2;
      g.add(box(M.header, horiz ? len : 0.16, hh, horiz ? 0.16 : len, x, hy, z, id));
      const full = signTexture(rect.slot, st.name, sector, len, hh), codeOnly = signTexture(rect.slot, null, sector, len, hh);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(len, hh), new THREE.MeshBasicMaterial({ map: full, toneMapped: false }));
      face.userData.lod = { full, codeOnly, hh, mode: 'full' };
      signs.push(face);
      const out = 0.085;
      face.position.set(x + (sd === 'e' ? out : sd === 'w' ? -out : 0), hy, z + (sd === 's' ? out : sd === 'n' ? -out : 0));
      face.rotation.y = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[sd];
      face.userData.standId = id; g.add(face);
      // striscia luminosa calda sotto l'insegna
      const strip = new THREE.Mesh(G.box, M.glow);
      strip.scale.set(horiz ? len * 0.9 : 0.04, 0.04, horiz ? 0.04 : len * 0.9);
      strip.position.set(x + (sd === 'w' ? 0.12 : sd === 'e' ? -0.12 : 0), HEADER_Y - HEADER_H / 2 - 0.03, z + (sd === 'n' ? 0.12 : sd === 's' ? -0.12 : 0));
      g.add(strip);
    }
    furnish(g, st, sides.front, w, h, sector);
    // la moquette resta separata: cambia colore con il livello prezzi
    mergeByMaterial(g, { keep: (m) => m === carpet, standId: id });
    // indicatore del codice per la vista da lontano: dimensione costante sullo schermo
    const marker = codeMarker(rect.slot, sector);
    marker.position.set(w / 2, HEADER_Y + 1.6, h / 2); marker.userData.standId = id; g.add(marker);
    g.userData.signs = signs; g.userData.marker = marker; g.userData.center = new THREE.Vector3(w / 2, HEADER_Y, h / 2);
    return g;
  }

  // Arredi coerenti con l'attività, proporzionati alla superficie, con varianti diverse lungo il fronte.
  // Solo resa: non entrano in percorsi e acustica (lo stand è comunque un'area non calpestabile per il motore).
  function furnish(g, st, f, w, h, sector) {
    const { along, depth, at, rot } = frameFor(f, w, h);
    const id = st.id;
    let seed = 0; for (const ch of id + st.name) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const accent = new THREE.MeshStandardMaterial({ color: sector, roughness: 0.55 });
    const accentSoft = new THREE.MeshStandardMaterial({ color: mixHex('#D8D2C8', sector, 0.45), roughness: 0.9 });
    const put = (mesh, u, v, y = mesh.position.y, turn = 0) => { const [x, z] = at(u, v); mesh.position.set(x, y, z); mesh.rotation.y = rot + turn; mesh.userData.standId = id; g.add(mesh); return mesh; };
    const b = (mat, sw, sh, sd, u, v, y, turn = 0) => put(box(mat, sw, sh, sd, 0, y ?? sh / 2 + 0.07, 0, id), u, v, undefined, turn);
    const cyl = (mat, r, hgt, u, v, y) => { const c = new THREE.Mesh(G.cyl, mat); c.scale.set(r * 2, hgt, r * 2); c.castShadow = !lite; return put(c, u, v, y ?? hgt / 2 + 0.07); };
    // ombra di contatto morbida sotto ogni elemento appoggiato al pavimento
    const shadow = (u, v, sw, sd, turn = 0) => { const m = new THREE.Mesh(G.blobGeo, M.blob); m.scale.set(sw * 1.5, 1, sd * 1.5); put(m, u, v, 0.075, turn); };
    const plant = (u, v, sc = 1) => {
      cyl(M.pot, 0.26 * sc, 0.5 * sc, u, v); shadow(u, v, 0.7 * sc, 0.7 * sc);
      const l = new THREE.Mesh(G.leafGeo, M.leaf); l.scale.set(sc, sc * (1.1 + rnd() * 0.5), sc); l.castShadow = !lite; put(l, u, v, 0.95 * sc);
    };
    const chair = (u, v, mat = M.dark, turn = 0) => { b(mat, 0.48, 0.45, 0.48, u, v, undefined, turn); b(mat, 0.48, 0.5, 0.07, u, v + 0.22, 0.75, turn); shadow(u, v, 0.55, 0.55); };
    const stool = (u, v) => { cyl(M.metal, 0.04, 0.7, u, v); cyl(M.dark, 0.2, 0.06, u, v, 0.77); shadow(u, v, 0.45, 0.45); };
    const table = (u, v, sw, sd, mat = M.white, hgt = 0.75) => { b(mat, sw, 0.05, sd, u, v, hgt + 0.07); for (const [du, dv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b(M.metal, 0.05, hgt, 0.05, u + du * (sw / 2 - 0.08), v + dv * (sd / 2 - 0.08)); shadow(u, v, sw, sd); };
    const roundTable = (u, v, n = 3) => { cyl(M.white, 0.45, 0.04, u, v, 0.76); cyl(M.metal, 0.04, 0.72, u, v); shadow(u, v, 1, 1); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; chair(u + Math.cos(a) * 0.85, v + Math.sin(a) * 0.85, M.dark, -a + Math.PI / 2); } };
    const shelf = (u, v, wdt = 1.6, mat = M.oak) => { b(mat, wdt, 1.9, 0.4, u, v); for (let q = 1; q < 4; q++) { b(M.white, wdt + 0.02, 0.03, 0.42, u, v, 0.07 + q * 0.46); for (let k = 0; k < 4; k++) b(k % 2 ? accentSoft : M.paper, 0.14, 0.26, 0.24, u - wdt / 2 + 0.25 + k * (wdt - 0.4) / 3, v, 0.07 + q * 0.46 + 0.16); } shadow(u, v, wdt, 0.5); };
    const sofa = (u, v, len = 2.2, turn = 0) => { b(M.sofa, len, 0.42, 0.85, u, v, undefined, turn); b(M.sofa, len, 0.45, 0.2, u, v + 0.33, 0.68, turn); shadow(u, v, len, 0.9); };
    const rug = (u, v, sw, sd) => b(accentSoft, sw, 0.012, sd, u, v, 0.083);
    const plinth = (u, v, s = 0.7) => { b(M.white, s, 0.95, s, u, v); const top = new THREE.Mesh(G.sphere, accent); top.scale.setScalar(s * 0.55); top.castShadow = !lite; put(top, u, v, 1.3); shadow(u, v, s, s); };
    const brochure = (u, v) => { b(M.metal, 0.05, 1.2, 0.05, u, v); b(M.paper, 0.4, 0.5, 0.06, u, v, 1.05); shadow(u, v, 0.4, 0.3); };
    const counter = (u, v, len) => { b(accent, len, 1.0, 0.6, u, v); b(M.white, len + 0.08, 0.05, 0.7, u, v, 1.1); shadow(u, v, len, 0.7); };

    // accoglienza sul fronte, sempre: bancone e porta-depliant
    counter(Math.min(along * 0.22, 2.4), 1.3, Math.min(2.2, along * 0.3));
    if (lite) { plant(along - 0.6, depth - 0.6, 0.9); return; }
    brochure(Math.min(along * 0.22, 2.4) + Math.min(1.5, along * 0.2), 0.7);
    plant(0.6, depth - 0.6, 0.9 + rnd() * 0.25);
    plant(along - 0.6, depth - 0.6, 0.8 + rnd() * 0.25);

    // moduli per settore: ognuno occupa un tratto di fronte lungo A e tutta la profondità utile
    const MOD = {
      incontri: [
        (o, A) => { const cols = Math.max(2, Math.min(6, Math.floor((A - 1.6) / 0.75))), rows = Math.max(2, Math.min(4, Math.floor((depth - 3.4) / 1.0))); for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) chair(o + 0.9 + c * 0.75, 2.6 + r * 1.0); b(M.walnut, 0.6, 1.15, 0.45, o + A * 0.5, depth - 0.9); rug(o + A * 0.5, depth - 0.9, 2.4, 1.4); },
        (o, A) => { table(o + A * 0.5, depth * 0.55, Math.min(3.2, A * 0.55), 1.2, M.oak); for (let k = 0; k < 3; k++) { chair(o + A * 0.5 - 1 + k, depth * 0.55 - 0.95, M.dark, Math.PI); chair(o + A * 0.5 - 1 + k, depth * 0.55 + 0.95); } },
        (o, A) => { rug(o + A * 0.5, depth * 0.6, Math.min(3.6, A * 0.6), 2.6); sofa(o + A * 0.5, depth * 0.6 + 0.9, 2.2); b(M.walnut, 1.0, 0.38, 0.6, o + A * 0.5, depth * 0.6 - 0.2); chair(o + A * 0.5 - 1.4, depth * 0.6 - 0.2, M.cream); chair(o + A * 0.5 + 1.4, depth * 0.6 - 0.2, M.cream); },
      ],
      food: [
        (o, A) => { counter(o + A * 0.55, depth - 0.9, Math.min(4, A * 0.5)); for (let k = 0; k < 3; k++) stool(o + A * 0.55 - 1 + k, depth - 1.6); },
        (o, A) => { roundTable(o + A * 0.33, depth * 0.5, 3); roundTable(o + A * 0.72, depth * 0.62, 4); },
        (o, A) => { for (let k = 0; k < 3; k++) { cyl(M.white, 0.32, 1.05, o + A * (0.25 + k * 0.25), depth * 0.5); cyl(M.oak, 0.34, 0.03, o + A * (0.25 + k * 0.25), depth * 0.5, 1.13); shadow(o + A * (0.25 + k * 0.25), depth * 0.5, 0.7, 0.7); } b(M.walnut, Math.min(3, A * 0.4), 0.9, 0.5, o + A * 0.5, depth - 0.5); },
      ],
      spettacolo: [
        (o, A) => { const pd = Math.min(3, depth * 0.38), pw = Math.min(5, A * 0.6); b(M.dark, pw, 0.35, pd, o + A * 0.5, depth - pd / 2 - 0.3); shadow(o + A * 0.5, depth - pd / 2 - 0.3, pw, pd); for (let c = 0; c < 5; c++) chair(o + A * 0.5 - 2 + c, depth * 0.38); },
        (o, A) => { rug(o + A * 0.5, depth * 0.55, Math.min(4, A * 0.6), depth * 0.55); for (const [du, dv] of [[-0.25, -0.1], [0.2, 0.1], [0, -0.25]]) { b(accent, 0.7, 0.7, 0.7, o + A * (0.5 + du), depth * (0.55 + dv)); shadow(o + A * (0.5 + du), depth * (0.55 + dv), 0.7, 0.7); } },
      ],
      cultura: [
        (o, A) => { shelf(o + A * 0.3, depth - 0.45, 1.6, M.oak); shelf(o + A * 0.68, depth - 0.45, 1.6, M.walnut); table(o + A * 0.5, depth * 0.45, 1.6, 0.9, M.oak); for (let k = 0; k < 6; k++) b(k % 2 ? accentSoft : M.paper, 0.2, 0.05, 0.28, o + A * 0.5 - 0.6 + k * 0.24, depth * 0.45, 0.85); },
        (o, A) => { shelf(o + A * 0.5, depth - 0.45, 2.2, M.oak); chair(o + A * 0.3, depth * 0.45, M.cream); chair(o + A * 0.7, depth * 0.45, M.cream); cyl(M.walnut, 0.35, 0.45, o + A * 0.5, depth * 0.45); shadow(o + A * 0.5, depth * 0.45, 0.8, 0.8); },
      ],
      prodotto: [
        (o, A) => { for (const [u, v, sz] of [[0.3, 0.45, 0.8], [0.55, 0.65, 0.6], [0.8, 0.4, 0.7]]) plinth(o + A * u, depth * v, sz); },
        (o, A) => { const pw = Math.min(3.6, A * 0.55); b(M.white, pw, 0.12, 2.2, o + A * 0.5, depth * 0.55); b(accent, pw * 0.6, 0.9, 1.2, o + A * 0.5, depth * 0.55, 0.65); shadow(o + A * 0.5, depth * 0.55, pw, 2.2); b(M.glass, 0.04, 1.0, 2.0, o + A * 0.5 + pw / 2 + 0.3, depth * 0.55, 0.57); },
        (o, A) => { shelf(o + A * 0.5, depth - 0.45, 2.4, M.white); table(o + A * 0.5, depth * 0.45, 1.4, 0.8, M.walnut, 1.0); stool(o + A * 0.5 - 0.5, depth * 0.45 - 0.7); stool(o + A * 0.5 + 0.5, depth * 0.45 - 0.7); },
      ],
      servizi: [
        (o, A) => { rug(o + A * 0.5, depth - 1.6, Math.min(3.2, A * 0.5), 2.4); sofa(o + A * 0.5, depth - 1.0, Math.min(2.4, A * 0.35)); b(M.oak, 0.9, 0.38, 0.6, o + A * 0.5, depth - 2.2); },
        (o, A) => { for (let k = 0; k < 2; k++) { table(o + A * (0.32 + k * 0.38), depth * 0.5, 1.3, 0.7); chair(o + A * (0.32 + k * 0.38), depth * 0.5 + 0.7); chair(o + A * (0.32 + k * 0.38), depth * 0.5 - 0.7, M.cream, Math.PI); } },
        (o, A) => { chair(o + A * 0.35, depth * 0.55, M.cream); chair(o + A * 0.65, depth * 0.55, M.cream); cyl(M.oak, 0.35, 0.45, o + A * 0.5, depth * 0.55); shadow(o + A * 0.5, depth * 0.55, 0.8, 0.8); shelf(o + A * 0.5, depth - 0.45, 1.8, M.white); },
      ],
    };
    const mods = MOD[st.sector] || MOD.servizi;
    // tratti di circa 6 m: gli stand grandi ricevono più moduli, mai lo stesso due volte di seguito
    const segs = Math.max(1, Math.min(4, Math.round(along / 6)));
    const A = along / segs;
    let pick = Math.floor(rnd() * mods.length);
    for (let k = 0; k < segs; k++) {
      mods[pick % mods.length](k * A, A);
      pick += 1 + Math.floor(rnd() * Math.max(1, mods.length - 1));
      if (k > 0) plant(k * A, depth - 0.5, 0.75 + rnd() * 0.3);
    }
  }

  function setLayout(rects, assignment) {
    current.rects = rects; current.assignment = assignment;
    for (const st of scn.stands) {
      const target = scn.slots.find((s) => s.id === assignment[st.id]);
      if (!target) continue;
      const tr = { x: target.x, y: target.y, w: target.w, h: target.h, slot: target.id };
      const sides = sidesFor(st.id, tr, assignment);
      const key = `${tr.slot}|${JSON.stringify(sides)}`;
      const old = stands.get(st.id);
      if (old && old.key === key) continue;
      if (old) { standGroup.remove(old.group); disposeDeep(old.group, false); }
      const g = buildStand(st, tr, sides);
      standGroup.add(g);
      stands.set(st.id, { group: g, key, w: tr.w, h: tr.h });
    }
    drawFreeSlots(assignment);
    syncStandPositions();
    select(current.selected);
    requestDraw();
  }

  // lotti liberi: contorno tratteggiato e codice sul pavimento, come nella pianta (calpestabili, non ostacoli)
  function drawFreeSlots(assignment) {
    const used = new Set(Object.values(assignment));
    const key = scn.slots.filter((sl) => !used.has(sl.id)).map((sl) => sl.id).join('|');
    if (key === freeKey) return; freeKey = key;
    for (const ch of [...freeGroup.children]) { freeGroup.remove(ch); disposeDeep(ch, false); }
    const mat = new THREE.LineDashedMaterial({ color: '#9FB1C1', dashSize: 0.7, gapSize: 0.5, transparent: true, opacity: 0.7 });
    for (const sl of scn.slots) {
      if (used.has(sl.id)) continue;
      const pts = [[sl.x + 0.2, sl.y + 0.2], [sl.x + sl.w - 0.2, sl.y + 0.2], [sl.x + sl.w - 0.2, sl.y + sl.h - 0.2], [sl.x + 0.2, sl.y + sl.h - 0.2], [sl.x + 0.2, sl.y + 0.2]].map(([x, y]) => new THREE.Vector3(wx(x), 0.04, wz(y)));
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat); line.computeLineDistances(); freeGroup.add(line);
      const lab = floorText(`${sl.id} libero`); lab.position.set(wx(sl.x + sl.w / 2), 0.05, wz(sl.y + sl.h / 2)); lab.scale.set(Math.min(sl.w * 0.7, 7), Math.min(sl.w * 0.7, 7) / 4, 1); freeGroup.add(lab);
    }
  }

  function syncStandPositions() {
    for (const [id, s] of stands) {
      const r = current.rects[id]; if (!r) continue;
      s.group.position.set(wx(r.x + (r.w - s.w) / 2), 0, wz(r.y + (r.h - s.h) / 2));
    }
    if (selectGroup && selectGroup.visible) placeSelect();
  }

  // ---------------------------------------------------------------- selezione: cornice menta e cartello
  function select(id) {
    current.selected = id;
    if (!selectGroup) return;
    for (const ch of [...selectGroup.children]) { selectGroup.remove(ch); disposeDeep(ch, false); }
    selectGroup.visible = !!(id && stands.get(id));
    if (selectGroup.visible) {
      const s = stands.get(id), st = scn.stands.find((x) => x.id === id);
      const mint = new THREE.MeshBasicMaterial({ color: MINT, toneMapped: false });
      const w = s.w + 0.4, h = s.h + 0.4, top = HEADER_Y + HEADER_H / 2 + 0.12, t = 0.12;
      for (const [x, z, sw, sd] of [[w / 2, 0, w, t], [w / 2, h, w, t], [0, h / 2, t, h], [w, h / 2, t, h]]) {
        for (const y of [0.06, top]) { const m = new THREE.Mesh(G.box, mint); m.scale.set(sw, t, sd); m.position.set(x, y, z); selectGroup.add(m); }
      }
      for (const [x, z] of [[0, 0], [w, 0], [0, h], [w, h]]) { const m = new THREE.Mesh(G.box, mint); m.scale.set(t, top, t); m.position.set(x, top / 2, z); selectGroup.add(m); }
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: MINT, transparent: true, opacity: 0.14, depthWrite: false, toneMapped: false }));
      glow.rotation.x = -Math.PI / 2; glow.position.set(w / 2, 0.08, h / 2); selectGroup.add(glow);
      const label = labelSprite(s.key.split('|')[0], st.name);
      label.position.set(w / 2, top + 2.2, h / 2); selectGroup.add(label);
      placeSelect();
    }
    requestDraw();
  }
  function placeSelect() {
    const s = stands.get(current.selected); const r = current.rects[current.selected];
    if (!s || !r) return;
    selectGroup.position.set(wx(r.x + (r.w - s.w) / 2) - 0.2, 0, wz(r.y + (r.h - s.h) / 2) - 0.2);
  }

  // ---------------------------------------------------------------- livelli, persone, anelli, spostamenti
  let floorTexL = null;
  function setFloor(img, layer) {
    if (floorTexL) { floorTexL.dispose(); floorTexL = null; }
    const m = floorOverlay.material;
    if (img) {
      floorTexL = new THREE.CanvasTexture(img);
      floorTexL.colorSpace = THREE.SRGBColorSpace;
      floorTexL.magFilter = THREE.LinearFilter; floorTexL.minFilter = THREE.LinearFilter; floorTexL.generateMipmaps = false;
      m.map = floorTexL; m.opacity = layer === 'flow' ? 0.7 : 0.92; m.toneMapped = false; m.needsUpdate = true;
    } else { m.map = null; m.opacity = 0; m.needsUpdate = true; }
    requestDraw();
  }

  const dummy = new THREE.Object3D();
  const CLOTHES = ['#2B3440', '#3A4758', '#56677A', '#7E8C9A', '#1F2A36', '#8A6E5C', '#4D5E4C', '#B7BEC6', '#5B4A6B', '#2F4F5F'].map((c) => new THREE.Color(c));
  const SKIN = ['#E8C7A8', '#D2A985', '#A97A57', '#7A5640'].map((c) => new THREE.Color(c));
  function updateAgents(a) {
    let n = 0, ns = 0;
    if (a) {
      for (let i = 0; i < a.count && n < 1200; i++) {
        const k = a.kind[i]; if (!k) continue;
        const x = a.xy[i * 2], y = a.xy[i * 2 + 1];
        if (Number.isNaN(x)) continue;
        dummy.position.set(wx(x), 0, wz(y)); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(0.92 + (i % 5) * 0.035); dummy.updateMatrix();
        bodies.setMatrixAt(n, dummy.matrix); heads.setMatrixAt(n, dummy.matrix); personShadow.setMatrixAt(n, dummy.matrix);
        bodies.setColorAt(n, CLOTHES[i % CLOTHES.length]); heads.setColorAt(n, SKIN[(i * 7) % SKIN.length]);
        n++;
        if (k === 3) { dummy.scale.setScalar(1); dummy.updateMatrix(); slowMarks.setMatrixAt(ns++, dummy.matrix); }
      }
    }
    bodies.count = n; heads.count = n; slowMarks.count = ns; personShadow.count = lite ? 0 : n;
    for (const im of [bodies, heads, slowMarks, personShadow]) im.instanceMatrix.needsUpdate = true;
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
  }

  const ringPool = [];
  function updateRings(r) {
    let used = 0;
    if (r) {
      for (const src of r.sources) {
        const rect = current.rects[src.id]; if (!rect) continue;
        const n = Math.max(1, Math.round(src.level * 4));
        for (let k = 0; k < n; k++) {
          const p = (r.phase + k / n) % 1;
          let ring = ringPool[used];
          if (!ring) {
            ring = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 64), new THREE.MeshBasicMaterial({ color: C.noiseRing, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
            ring.rotation.x = -Math.PI / 2; ringGroup.add(ring); ringPool.push(ring);
          }
          const rad = Math.max(rect.w, rect.h) * 0.5 + p * 9 * (0.6 + src.level);
          ring.scale.set(rad, rad, 1);
          ring.position.set(wx(rect.x + rect.w / 2), 0.1 + p * 1.5, wz(rect.y + rect.h / 2));
          ring.material.opacity = r.alpha * (1 - p) * 0.7 * Math.min(1, src.level + 0.2);
          ring.visible = true; used++;
        }
      }
    }
    for (let i = used; i < ringPool.length; i++) ringPool[i].visible = false;
  }

  // origine tratteggiata e una freccia menta verso la destinazione (il fantasma non è uno stand occupato)
  function updateGhosts(ghosts) {
    const key = (ghosts || []).map((g) => `${g.id}:${g.from.slot}>${g.to.slot}:${(g.progress ?? 1) > 0.97 ? 1 : Math.round((g.progress ?? 1) * 20)}`).join('|');
    if (key === ghostsKey) return;
    ghostsKey = key;
    for (const ch of [...ghostGroup.children]) { ghostGroup.remove(ch); disposeDeep(ch, false); }
    for (const g of ghosts || []) {
      const a = g.from, b = g.to, p = g.progress ?? 1;
      const fill = new THREE.Mesh(new THREE.PlaneGeometry(a.w - 0.3, a.h - 0.3), new THREE.MeshBasicMaterial({ color: MINT, transparent: true, opacity: 0.1, depthWrite: false, toneMapped: false }));
      fill.rotation.x = -Math.PI / 2; fill.position.set(wx(a.x + a.w / 2), 0.06, wz(a.y + a.h / 2)); ghostGroup.add(fill);
      const pts = [[a.x + 0.15, a.y + 0.15], [a.x + a.w - 0.15, a.y + 0.15], [a.x + a.w - 0.15, a.y + a.h - 0.15], [a.x + 0.15, a.y + a.h - 0.15], [a.x + 0.15, a.y + 0.15]].map(([x, y]) => new THREE.Vector3(wx(x), 0.09, wz(y)));
      const dash = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: MINT, dashSize: 0.8, gapSize: 0.5, toneMapped: false }));
      dash.computeLineDistances(); ghostGroup.add(dash);
      if (p < 0.05) continue;
      const p0 = new THREE.Vector3(wx(a.x + a.w / 2), 0.4, wz(a.y + a.h / 2));
      const p2 = new THREE.Vector3(wx(b.x + b.w / 2), HEADER_Y + 1.2, wz(b.y + b.h / 2));
      const mid = p0.clone().lerp(p2, 0.5); mid.y = 7 + p0.distanceTo(p2) * 0.2;
      const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2);
      const cpts = curve.getPoints(48).slice(0, Math.max(2, Math.round(49 * p)));
      const mat = new THREE.MeshBasicMaterial({ color: MINT, toneMapped: false });
      ghostGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cpts), 48, 0.16, 8, false), mat));
      if (p > 0.97) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.3, 18), mat);
        cone.position.copy(p2); cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), curve.getTangent(1).normalize()); ghostGroup.add(cone);
      }
    }
  }

  // ---------------------------------------------------------------- camera e transizioni
  const sph = { r: 80, polar: 0.0001, az: 0 };
  function applySph() {
    const t = controls.target;
    camera.position.set(t.x + sph.r * Math.sin(sph.polar) * Math.sin(sph.az), t.y + sph.r * Math.cos(sph.polar), t.z + sph.r * Math.sin(sph.polar) * Math.cos(sph.az));
    camera.lookAt(t);
  }
  function topDistance(fit) {
    const visibleH = renderer.domElement.clientHeight / (fit ? fit.s : 10);
    return (visibleH / 2) / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  }
  // ---- inquadrature calcolate sulla geometria e sulle dimensioni effettive del riquadro
  // camMode: 'fit' (tutto il padiglione), 'top' (dall'alto), 'stand' (uno stand), 'user' (l'utente ha mosso la camera)
  let camMode = 'fit', camTween = null;
  const DEFAULT = { polar: 0.92, az: -0.16 };
  const tmpCam = new THREE.PerspectiveCamera(FOV, 1, 0.5, 2000);
  // punti che devono restare visibili: angoli del pavimento e sommità delle pareti
  function hallPoints() {
    const w = W() / 2, h = H() / 2, pts = [];
    for (const [x, z] of [[-w, -h], [w, -h], [w, h], [-w, h]]) pts.push(new THREE.Vector3(x, 0, z));
    for (const [x, z] of [[-w, -h], [w, -h]]) pts.push(new THREE.Vector3(x, HALL_WALL_H, z));
    for (const [x, z] of [[-w, h], [w, h]]) pts.push(new THREE.Vector3(x, HALL_WALL_H, z)); // pareti laterali alte fino a sud
    return pts;
  }
  function boxPoints(cx, cz, w, h, top) {
    const pts = [];
    for (const [x, z] of [[cx - w / 2, cz - h / 2], [cx + w / 2, cz - h / 2], [cx + w / 2, cz + h / 2], [cx - w / 2, cz + h / 2]]) { pts.push(new THREE.Vector3(x, 0, z)); pts.push(new THREE.Vector3(x, top, z)); }
    return pts;
  }
  // distanza e centro tali che tutti i punti stiano nel riquadro con un margine, riempiendolo il più possibile
  function solveView(points, polar, az, margin = 0.9) {
    tmpCam.aspect = camera.aspect || 1.6; tmpCam.updateProjectionMatrix();
    const target = new THREE.Vector3(); points.forEach((p) => target.add(p)); target.divideScalar(points.length); target.y = 0;
    const place = (r) => { tmpCam.position.set(target.x + r * Math.sin(polar) * Math.sin(az), target.y + r * Math.cos(polar), target.z + r * Math.sin(polar) * Math.cos(az)); tmpCam.lookAt(target); tmpCam.updateMatrixWorld(); };
    const extent = (r) => { place(r); let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9; for (const p of points) { const v = p.clone().project(tmpCam); if (v.z > 1) return { m: 1e9, cx: 0, cy: 0 }; minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); } return { m: Math.max((maxX - minX) / 2, (maxY - minY) / 2), cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 }; };
    let r = 50;
    for (let it = 0; it < 3; it++) {
      let lo = 5, hi = 3000;
      for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; const e = extent(mid); if (e.m > margin) lo = mid; else hi = mid; }
      r = hi;
      // ricentra: sposta il punto di mira dello scarto del centro proiettato
      const e = extent(r);
      const right = new THREE.Vector3().setFromMatrixColumn(tmpCam.matrixWorld, 0);
      const up = new THREE.Vector3().setFromMatrixColumn(tmpCam.matrixWorld, 1);
      const halfH = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * r, halfW = halfH * tmpCam.aspect;
      const shift = right.multiplyScalar(e.cx * halfW).add(up.multiplyScalar(e.cy * halfH));
      // il punto di mira resta sul pavimento: si usa la componente orizzontale dello spostamento
      target.add(new THREE.Vector3(shift.x, 0, shift.z));
    }
    return { target, r, polar, az };
  }
  // tra alcune inclinazioni sceglie quella che avvicina di più la camera (riquadri alti: vista più dall'alto)
  const fitAllGoal = (az = DEFAULT.az) => {
    let best = null;
    for (const polar of (camera.aspect || 1.6) < 1.2 ? [DEFAULT.polar, 0.78, 0.64] : [DEFAULT.polar]) { const g = solveView(hallPoints(), polar, az, 0.94); if (!best || g.r < best.r * 0.9) best = g; }
    return best;
  };
  const topGoal = () => solveView(hallPoints(), 0.0001, 0, 0.94);
  function standGoal(id) {
    const r = current.rects[id]; if (!r) return null;
    const off = camera.position.clone().sub(controls.target); const s = new THREE.Spherical().setFromVector3(off);
    const az = s.phi < 0.1 ? DEFAULT.az : s.theta;
    return solveView(boxPoints(wx(r.x + r.w / 2), wz(r.y + r.h / 2), r.w + 8, r.h + 8, HEADER_Y + 2), 0.95, az, 0.82);
  }
  function stopCam() { if (camTween) { camTween.kill(); camTween = null; } }
  // transizione breve e interrompibile verso un obiettivo {target, r, polar, az}
  function animateTo(goal, mode, dur = 0.6) {
    stopCam();
    camMode = mode;
    const off = camera.position.clone().sub(controls.target);
    const s0 = new THREE.Spherical().setFromVector3(off);
    let az1 = goal.az; while (az1 - s0.theta > Math.PI) az1 -= 2 * Math.PI; while (az1 - s0.theta < -Math.PI) az1 += 2 * Math.PI;
    const from = { tx: controls.target.x, tz: controls.target.z, r: s0.radius, polar: s0.phi, az: s0.theta };
    const to = { tx: goal.target.x, tz: goal.target.z, r: goal.r, polar: goal.polar, az: az1 };
    const applyO = (o) => { controls.target.set(o.tx, 0, o.tz); Object.assign(sph, { r: o.r, polar: o.polar, az: o.az }); applySph(); controls.update(); render(); };
    if (!motion.ok || dur === 0) { applyO(to); requestDraw(); return; }
    const o = { ...from };
    camTween = motion.gsap.to(o, { ...to, duration: dur, ease: 'power2.inOut', onUpdate: () => applyO(o), onComplete: () => { camTween = null; requestDraw(); } });
  }
  // l'utente prende il controllo: la transizione si ferma e l'inquadratura resta sua
  controls.addEventListener('start', () => { stopCam(); camMode = 'user'; });

  let tl = null;
  function enter(fit) {
    const goal = fitAllGoal();
    controls.target.copy(goal.target);
    Object.assign(sph, { r: topDistance(fit), polar: 0.0001, az: 0 });
    applySph(); render();
    const done = () => { controls.enabled = true; camMode = 'fit'; controls.update(); requestDraw(); };
    if (tl) tl.kill(); stopCam();
    if (!motion.ok) { Object.assign(sph, { r: goal.r, polar: goal.polar, az: goal.az }); applySph(); done(); return; }
    controls.enabled = false;
    tl = motion.gsap.to(sph, { r: goal.r, polar: goal.polar, az: goal.az, duration: 1.0, ease: 'power2.inOut', onUpdate: () => { applySph(); render(); }, onComplete: done });
  }
  function leave(fit) {
    return new Promise((resolve) => {
      controls.enabled = false; stopCam();
      const off = camera.position.clone().sub(controls.target);
      const s = new THREE.Spherical().setFromVector3(off);
      Object.assign(sph, { r: s.radius, polar: s.phi, az: s.theta });
      const target0 = controls.target.clone();
      const goal = { r: topDistance(fit), polar: 0.0001, az: Math.round(sph.az / (2 * Math.PI)) * 2 * Math.PI };
      const o = { k: 0 };
      if (tl) tl.kill();
      if (!motion.ok) { resolve(); return; }
      tl = motion.gsap.timeline({ onComplete: resolve })
        .to(sph, { r: goal.r, polar: goal.polar, az: goal.az, duration: 0.7, ease: 'power2.inOut', onUpdate: () => { controls.target.copy(target0).lerp(new THREE.Vector3(0, 0, 0), o.k); applySph(); render(); } }, 0)
        .to(o, { k: 1, duration: 0.7, ease: 'power2.inOut' }, 0);
    });
  }
  // i comandi interrompono anche l'animazione d'ingresso
  function takeOver() { if (tl && tl.isActive()) { tl.kill(); tl = null; controls.enabled = true; } return controls.enabled; }
  const showAll = () => { if (takeOver()) animateTo(fitAllGoal(), 'fit'); };
  const topView = () => { if (takeOver()) animateTo(topGoal(), 'top'); };
  function frameStand(id) { if (!takeOver()) return; const g = id && standGoal(id); if (g) animateTo(g, 'stand'); }

  // ---------------------------------------------------------------- selezione col clic
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
  let downAt = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return; // era una rotazione
    const id = pick(e.clientX, e.clientY);
    if (id) onSelect(id);
  });
  function pick(cx, cy) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(standGroup.children, true);
    for (const h of hits) { let o = h.object; while (o && !o.userData.standId) o = o.parent; if (o) return o.userData.standId; }
    return null;
  }
  renderer.domElement.addEventListener('keydown', (e) => {
    const step = 0.12;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)); s.theta += e.key === 'ArrowLeft' ? -step : step; camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(s)); controls.update(); requestDraw(); e.preventDefault(); }
    if (e.key === 'Escape' || e.key === 'Home') { onHome(); e.preventDefault(); }
  });
  container.querySelector('#btn-home').addEventListener('click', () => onHome());

  // ---------------------------------------------------------------- ciclo di disegno
  let active = false, raf = 0;
  controls.addEventListener('change', () => { render(); });
  // qualità adattiva: se il 3D resta lento (scheda grafica debole), via ombre e risoluzione piena
  const perf = { n: 0, t0: 0, reduced: lite };
  function loop(ts) {
    if (!active) return;
    if (controls.enabled) controls.update();
    if (!perf.reduced && ts) {
      if (!perf.t0) perf.t0 = ts;
      perf.n++;
      if (perf.n === 120) {
        const fps = 120000 / (ts - perf.t0);
        if (fps < 25) { perf.reduced = true; renderer.shadowMap.enabled = false; renderer.setPixelRatio(1); resize(); scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); }
        perf.measured = Math.round(fps);
      }
    }
    raf = requestAnimationFrame(loop);
  }
  // leggibilità: da lontano codici (indicatori a dimensione costante), da vicino codice e nome sull'insegna
  const _v = new THREE.Vector3();
  function updateLabels() {
    const hpx = renderer.domElement.clientHeight || 600;
    const focal = hpx / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
    for (const [id, s] of stands) {
      const g = s.group; if (!g.userData.center) continue;
      _v.copy(g.userData.center).add(g.position);
      const dist = Math.max(1, camera.position.distanceTo(_v));
      let biggest = 0;
      for (const f of g.userData.signs) {
        const px = (f.userData.lod.hh * focal) / dist;
        biggest = Math.max(biggest, px);
        const want = px * 0.36 >= 11 ? 'full' : 'codeOnly'; // il nome solo quando supera 11 px
        if (f.userData.lod.mode !== want) { f.material.map = f.userData.lod[want]; f.material.needsUpdate = true; f.userData.lod.mode = want; }
      }
      const mk = g.userData.marker;
      // l'indicatore serve solo quando il codice sull'insegna sarebbe sotto 16 px; lo stand selezionato ha il suo cartello
      mk.visible = biggest * 0.6 < 16 && id !== current.selected;
      if (mk.visible) { const wh = (24 * dist) / focal; mk.scale.set(wh * mk.userData.aspect, wh, 1); }
    }
  }
  function render() { updateLabels(); renderer.render(scene, camera); }
  function colorCarpets(vm) {
    // livello prezzi: stessa rampa e stessi valori della pianta; altrimenti la moquette dello stand
    for (const [id, s] of stands) {
      const want = vm.layer === 'price' && vm.prices && vm.prices[id] != null ? rampCss(RAMPS.price, vm.prices[id]) : s.group.userData.baseColor;
      if (s.group.userData.shown !== want) { s.group.userData.carpet.material.color.set(want); s.group.userData.shown = want; }
    }
  }
  function frame(vm) {
    colorCarpets(vm);
    current.rects = vm.rects; current.assignment = vm.assignment;
    // cornice menta: stand selezionato, altrimenti lo spostamento in evidenza nel confronto
    const want = vm.selected || vm.highlight || null;
    if (want !== current.selected) select(want);
    syncStandPositions();
    updateAgents(vm.agents);
    updateRings(vm.noiseRings);
    updateGhosts(vm.ghosts);
    render();
  }
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px';
    camera.aspect = w / h; camera.updateProjectionMatrix();
    // se l'utente non ha spostato la camera, l'inquadratura si adatta al nuovo riquadro
    if (controls.enabled && (camMode === 'fit' || camMode === 'top') && !camTween) { const g = camMode === 'fit' ? fitAllGoal() : topGoal(); controls.target.copy(g.target); Object.assign(sph, { r: g.r, polar: g.polar, az: g.az }); applySph(); controls.update(); }
    render();
  }

  buildStatic();
  return {
    setLayout, setFloor, select, resize, frame, lite, showAll, topView, frameStand, get camMode() { return camMode; },
    setScenario(s) { scn = s; camMode = 'fit'; freeKey = ''; for (const v of stands.values()) { standGroup.remove(v.group); disposeDeep(v.group, false); } stands.clear(); buildStatic(); },
    enter(fit) { active = true; resize(); enter(fit); cancelAnimationFrame(raf); loop(); },
    async leave(fit) { await leave(fit); active = false; cancelAnimationFrame(raf); },
    pick, camera, controls, get selected() { return current.selected; },
    carpetColor(id) { const s = stands.get(id); return s ? '#' + s.group.userData.carpet.material.color.getHexString(THREE.SRGBColorSpace) : null; },
    projectStand(id) { // per i test: centro del pavimento dello stand sullo schermo
      const s = stands.get(id); const r = current.rects[id]; if (!s || !r) return null;
      const v = new THREE.Vector3(wx(r.x + r.w / 2), 0.1, wz(r.y + r.h / 2)).project(camera);
      const rc = renderer.domElement.getBoundingClientRect();
      return { x: (v.x + 1) / 2 * rc.width, y: (1 - v.y) / 2 * rc.height };
    },
    hallInView() { const pts = hallPoints(); let inside = 0, minX = 1, maxX = -1, minY = 1, maxY = -1; for (const p of pts) { const v = p.clone().project(camera); if (Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1) inside++; minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); } return { inside, total: pts.length, fillX: (maxX - minX) / 2, fillY: (maxY - minY) / 2 }; },
    stats() { return { stands: stands.size, people: bodies.count, lite, reduced: perf.reduced, measuredFps: perf.measured ?? null, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; },
  };
}

// ---------------------------------------------------------------- texture
function concreteTexture() {
  const s = 512, cv = Object.assign(document.createElement('canvas'), { width: s, height: s });
  const c = cv.getContext('2d');
  c.fillStyle = '#9AA3AB'; c.fillRect(0, 0, s, s);
  // macchie larghe e grana fine, deterministiche
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 60; i++) { const g = c.createRadialGradient(rnd() * s, rnd() * s, 0, rnd() * s, rnd() * s, 60 + rnd() * 140); const v = rnd() > 0.5 ? 255 : 0; g.addColorStop(0, `rgba(${v},${v},${v},0.05)`); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, s, s); }
  const img = c.getImageData(0, 0, s, s);
  for (let i = 0; i < img.data.length; i += 4) { const n = (rnd() - 0.5) * 14; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; }
  c.putImageData(img, 0, 0);
  c.strokeStyle = 'rgba(40,48,56,0.55)'; c.lineWidth = 2; c.strokeRect(1, 1, s - 2, s - 2);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

const FONT = '"Barlow", system-ui, sans-serif';
function signTexture(slot, name, sector, len, hh = HEADER_H) {
  const pxPerM = Math.min(160, 2048 / Math.max(1, len)), w = Math.max(320, Math.round(len * pxPerM)), h = Math.round(hh * pxPerM);
  const cv = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const c = cv.getContext('2d');
  c.fillStyle = '#1F252B'; c.fillRect(0, 0, w, h);
  c.fillStyle = sector; c.fillRect(0, h - Math.round(h * 0.09), w, Math.round(h * 0.09));
  c.fillStyle = '#FFFFFF';
  c.font = `700 ${Math.round(h * 0.6)}px ${FONT}`;
  const slotW = c.measureText(slot).width;
  const x0 = h * 0.3;
  c.fillText(slot, x0, h * 0.68);
  c.font = `500 ${Math.round(h * 0.36)}px ${FONT}`;
  const maxW = Math.min(w - slotW - x0 - h * 0.7, h * 7);
  // nome su una o due righe (assente nella versione con il solo codice)
  const words = (name || '').split(' '); let l1 = '', l2 = '';
  for (const wd of words) { if (!l2 && c.measureText((l1 ? l1 + ' ' : '') + wd).width <= maxW) l1 = (l1 ? l1 + ' ' : '') + wd; else l2 = (l2 ? l2 + ' ' : '') + wd; }
  while (l2 && c.measureText(l2).width > maxW && l2.length > 2) l2 = l2.slice(0, -2) + '…';
  const tx = x0 + slotW + h * 0.35;
  if (name) { if (l2) { c.fillText(l1, tx, h * 0.44); c.fillText(l2, tx, h * 0.8); } else c.fillText(l1, tx, h * 0.62); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}

function blobTexture() {
  const cv = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  const c = cv.getContext('2d');
  const gr = c.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, 'rgba(10,16,22,0.55)'); gr.addColorStop(0.55, 'rgba(10,16,22,0.22)'); gr.addColorStop(1, 'rgba(10,16,22,0)');
  c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function floorText(text) {
  const cv = Object.assign(document.createElement('canvas'), { width: 512, height: 128 });
  const c = cv.getContext('2d');
  c.fillStyle = 'rgba(175,191,204,0.75)'; c.font = `600 64px ${FONT}`; c.textAlign = 'center'; c.fillText(text, 256, 84);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

function codeMarker(slot, sector) {
  const cv = Object.assign(document.createElement('canvas'), { width: 192, height: 96 });
  const c = cv.getContext('2d');
  c.font = `700 56px ${FONT}`;
  const tw = Math.min(176, c.measureText(slot).width + 40);
  const x0 = (192 - tw) / 2;
  c.fillStyle = 'rgba(13,23,34,0.92)'; roundRect(c, x0, 8, tw, 80, 16); c.fill();
  c.fillStyle = sector; c.fillRect(x0 + 12, 74, tw - 24, 6);
  c.fillStyle = '#F1F6F8'; c.textAlign = 'center'; c.fillText(slot, 96, 64);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false }));
  sp.renderOrder = 5; sp.userData.aspect = 2;
  return sp;
}

function wallSign(title, sub) {
  const cv = Object.assign(document.createElement('canvas'), { width: 1024, height: 256 });
  const c = cv.getContext('2d');
  c.fillStyle = '#E8EEF2'; c.font = `600 120px ${FONT}`; c.fillText(title, 24, 130);
  c.fillStyle = '#AFBFCC'; c.font = `500 56px ${FONT}`; c.fillText(sub, 28, 210);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, opacity: 0.92 }));
  return m;
}

function labelSprite(slot, name) {
  const cv = Object.assign(document.createElement('canvas'), { width: 640, height: 160 });
  const c = cv.getContext('2d');
  c.font = `700 80px ${FONT}`; const sw = c.measureText(slot).width;
  c.font = `600 48px ${FONT}`;
  let t = name; while (t.length > 2 && c.measureText(t).width > 600 - sw - 70) t = t.slice(0, -2);
  if (t !== name) t = t.trimEnd() + '…';
  const nw = c.measureText(t).width, total = sw + nw + 70, x0 = (640 - total) / 2;
  c.fillStyle = 'rgba(13,23,34,0.92)'; roundRect(c, x0, 18, total, 124, 18); c.fill();
  c.strokeStyle = '#83EBD3'; c.lineWidth = 5; roundRect(c, x0, 18, total, 124, 18); c.stroke();
  c.fillStyle = '#83EBD3'; c.font = `700 80px ${FONT}`; c.fillText(slot, x0 + 22, 110);
  c.fillStyle = '#F1F6F8'; c.font = `600 48px ${FONT}`; c.fillText(t, x0 + sw + 46, 104);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false }));
  sp.scale.set(10, 2.5, 1); sp.renderOrder = 6;
  return sp;
}

function textSprite(text, color, scale = 1) {
  const cv = Object.assign(document.createElement('canvas'), { width: 512, height: 96 });
  const c = cv.getContext('2d');
  c.font = `600 50px ${FONT}`;
  const tw = Math.min(500, c.measureText(text).width + 36);
  c.fillStyle = 'rgba(13,23,34,0.88)'; roundRect(c, (512 - tw) / 2, 14, tw, 70, 14); c.fill();
  c.fillStyle = color; c.textAlign = 'center'; c.fillText(text, 256, 66);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, toneMapped: false }));
  s.scale.set(8 * scale, 1.5 * scale, 1); s.renderOrder = 5;
  return s;
}

function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

// libera geometrie, materiali e texture propri di un oggetto; quelli condivisi (G, M) restano
const SHARED = { geos: new Set(), mats: new Set() };
function disposeDeep(obj, all) {
  obj.traverse((o) => {
    if (o.geometry && (all || !SHARED.geos.has(o.geometry))) o.geometry.dispose();
    if (o.userData && o.userData.lod) { o.userData.lod.full.dispose(); o.userData.lod.codeOnly.dispose(); }
    const m = o.material;
    if (m) (Array.isArray(m) ? m : [m]).forEach((x) => {
      if (!all && SHARED.mats.has(x)) return;
      if (x.map) x.map.dispose();
      x.dispose();
    });
  });
}
