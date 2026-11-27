// Vista "Quartiere": modellino 3D dei padiglioni, ricavato a occhio da una planimetria pubblica.
// Serve a scegliere il padiglione da simulare. Misure approssimate, nessun marchio.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { C } from './palette.js';
import { CAMPUS } from './campus.js';
import { motion } from './motion.js';

const HALL_H = 14, FOV = 30;
const COL = { ground: '#111D28', road: '#22323F', side: '#4F5D69', roof: '#76848F', roofHover: '#8E9BA6', park: '#132A27', tree: '#3E7A4C', parking: '#1A2834', congress: '#46647A', loaded: '#2F8F7E' };

export function createCampus(container, { onSelect, onOpen }) {
  const probe = document.createElement('canvas');
  if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) throw new Error('WebGL non disponibile');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.id = 'quartiere';
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', 'Modellino del quartiere fieristico: clic su un padiglione per sceglierlo. In alternativa usa l’elenco dei padiglioni nel pannello.');
  container.prepend(renderer.domElement);

  const scene = new THREE.Scene(); scene.background = new THREE.Color(C.floor);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 4000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.maxPolarAngle = 1.3; controls.minDistance = 150; controls.maxDistance = 2200; controls.screenSpacePanning = true;
  scene.add(new THREE.HemisphereLight('#D6E6F2', '#1A2430', 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  scene.add(sun, sun.target);

  const b = CAMPUS.bounds, cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2;
  const X = (x) => x - cx, Z = (y) => y - cz;
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, ...o });
  const flat = (x, y, w, h, color, lift = 0.05) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat(color)); m.rotation.x = -Math.PI / 2; m.position.set(X(x + w / 2), lift, Z(y + h / 2)); m.receiveShadow = true; scene.add(m); return m; };

  // terreno, parco a ovest, strade
  flat(b.x0 - 60, b.y0 - 60, b.x1 - b.x0 + 120, b.y1 - b.y0 + 120, COL.ground, 0);
  flat(-470, -560, 220, 540, COL.park, 0.02);
  const roads = [
    [b.x0, b.y0 + 10, b.x1 - b.x0, 14], [b.x0, b.y1 - 40, b.x1 - b.x0, 14], [b.x0 + 4, b.y0, 14, b.y1 - b.y0], [b.x1 - 18, b.y0, 14, b.y1 - b.y0],
    [CAMPUS.mall.x, CAMPUS.mall.y, CAMPUS.mall.w, CAMPUS.mall.h + 120],
    [-240, -35, 640, 14], [170, -520, 14, 480], [-235, -520, 14, 500],
  ];
  for (const r of roads) flat(r[0], r[1], r[2], r[3], COL.road, 0.04);
  for (const p of CAMPUS.parkings) {
    flat(p.x, p.y, p.w, p.h, COL.parking, 0.06);
    const s = labelSprite('P', '#06201B', C.sign, 1.1); s.position.set(X(p.x + p.w / 2), 8, Z(p.y + p.h / 2)); scene.add(s);
  }
  // alberi del parco (posizioni fisse, solo contesto)
  const treeGeo = new THREE.ConeGeometry(4, 12, 7); treeGeo.translate(0, 6, 0);
  const trees = new THREE.InstancedMesh(treeGeo, mat(COL.tree), 70);
  const d = new THREE.Object3D(); let ti = 0;
  for (let i = 0; i < 10 && ti < 70; i++) for (let j = 0; j < 7 && ti < 70; j++) {
    const x = -460 + i * 21 + ((j * 37) % 11), y = -300 + j * 40 + ((i * 53) % 17);
    if (y > -60) continue;
    d.position.set(X(x), 0, Z(y)); d.scale.setScalar(0.8 + ((i + j) % 4) * 0.15); d.updateMatrix(); trees.setMatrixAt(ti++, d.matrix);
  }
  trees.count = ti; trees.castShadow = true; scene.add(trees);

  // edifici di contesto
  for (const bd of CAMPUS.buildings) {
    const h = bd.kind === 'entrance' ? 9 : 16;
    const m = new THREE.Mesh(new THREE.BoxGeometry(bd.w, h, bd.h), mat(bd.kind === 'entrance' ? C.sign : COL.congress));
    m.position.set(X(bd.x + bd.w / 2), h / 2, Z(bd.y + bd.h / 2)); m.castShadow = true; m.receiveShadow = true; scene.add(m);
    const s = labelSprite(bd.name, C.ink, 'rgba(13,23,34,0.9)', 1.5, true); s.position.set(m.position.x, h + 16, m.position.z); scene.add(s);
  }

  // padiglioni
  const halls = new Map();
  const hallGroup = new THREE.Group(); scene.add(hallGroup);
  for (const h of CAMPUS.halls) {
    const upper = !!h.upper;
    const height = upper ? 3 : h.id === '5.1' ? 11 : HALL_H;
    const y0 = upper ? HALL_H + 9 : 0;
    const roofMat = mat(COL.roof), sideMat = mat(COL.side);
    const box = new THREE.Mesh(new THREE.BoxGeometry(h.w, height, h.h), [sideMat, sideMat, roofMat, sideMat, sideMat, sideMat]);
    box.position.set(X(h.x + h.w / 2), y0 + height / 2, Z(h.y + h.h / 2));
    box.castShadow = !upper; box.receiveShadow = true; box.userData.hallId = h.id;
    if (upper) { roofMat.transparent = true; roofMat.opacity = 0.88; sideMat.transparent = true; sideMat.opacity = 0.6; }
    hallGroup.add(box);
    // ingresso del padiglione sul lato del viale
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 6, Math.min(14, h.h * 0.2)), mat(C.sign));
    door.position.set(X(h.side === 'e' ? h.x + h.w + 0.3 : h.x - 0.3), y0 + 3, Z(h.y + h.h / 2));
    if (!upper) scene.add(door);
    if (upper) { // montanti tratteggiati verso il padiglione di sotto
      for (const [ox, oz] of [[0, 0], [h.w, 0], [0, h.h], [h.w, h.h]]) {
        const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(X(h.x + ox), HALL_H, Z(h.y + oz)), new THREE.Vector3(X(h.x + ox), y0, Z(h.y + oz))]);
        const l = new THREE.Line(g, new THREE.LineDashedMaterial({ color: C.ink, dashSize: 1.5, gapSize: 1.2 })); l.computeLineDistances(); scene.add(l);
      }
    }
    const num = labelSprite(h.id, C.ink, null, 2.3); // il 14 ha sopra il 14.1: il suo numero va davanti alla facciata
    if (h.id === '14') num.position.set(X(h.x + h.w * 0.35), 9, Z(h.y + h.h + 10));
    else num.position.set(X(h.x + h.w * (upper ? 0.8 : 0.5)), y0 + height + 10, Z(h.y + h.h / 2)); num.userData.hallId = h.id; scene.add(num);
    halls.set(h.id, { box, roofMat, num, h });
  }

  sun.position.set(X(b.x0) - 200, 700, Z(b.y1) + 300); sun.target.position.set(0, 0, 0);
  const sc = sun.shadow.camera; sc.left = -600; sc.right = 600; sc.top = 500; sc.bottom = -500; sc.near = 10; sc.far = 2000; sc.updateProjectionMatrix();

  let selected = null, loaded = null, hover = null;
  function paint() {
    for (const [id, v] of halls) {
      const c = id === selected ? C.sign : id === loaded ? COL.loaded : id === hover ? COL.roofHover : COL.roof;
      v.roofMat.color.set(c);
    }
    render();
  }

  // camera: vista simile alla planimetria (da sud, inclinata)
  function home(animate = false) {
    const goal = { r: Math.max(b.x1 - b.x0, b.y1 - b.y0) * 1.12, polar: 0.8, az: -0.18 };
    const o = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    const from = animate && motion.ok ? { r: o.radius, polar: o.phi, az: o.theta } : goal;
    const s = { ...from };
    const apply = () => { controls.target.set(X(-20), 0, Z(-250)); camera.position.setFromSpherical(new THREE.Spherical(s.r, s.polar, s.az)).add(controls.target); camera.lookAt(controls.target); render(); };
    if (animate && motion.ok) motion.gsap.to(s, { ...goal, duration: 0.9, ease: 'power2.inOut', onUpdate: apply });
    else { Object.assign(s, goal); apply(); }
  }

  // selezione
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const pick = (cx, cy) => {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(hallGroup.children, false)[0];
    return hit ? hit.object.userData.hallId : null;
  };
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const id = pick(e.clientX, e.clientY); if (id) onSelect(id);
  });
  renderer.domElement.addEventListener('pointermove', (e) => { const id = pick(e.clientX, e.clientY); if (id !== hover) { hover = id; renderer.domElement.style.cursor = id ? 'pointer' : 'grab'; paint(); } });
  renderer.domElement.addEventListener('dblclick', (e) => { const id = pick(e.clientX, e.clientY); if (id) onOpen(id); });

  let active = false, raf = 0;
  controls.addEventListener('change', () => render());
  const loop = () => { if (!active) return; controls.update(); raf = requestAnimationFrame(loop); };
  function render() { renderer.render(scene, camera); }
  function resize() {
    const w = container.clientWidth, h = container.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px';
    camera.aspect = w / h; camera.updateProjectionMatrix(); render();
  }
  home();
  return {
    show() { active = true; resize(); paint(); cancelAnimationFrame(raf); loop(); },
    hide() { active = false; cancelAnimationFrame(raf); },
    resize, home: () => home(true),
    setSelected(id) { selected = id; paint(); },
    setLoaded(id) { loaded = id; paint(); },
    project(id) { // per i test: centro del tetto sullo schermo
      const v = halls.get(id); if (!v) return null;
      const p = v.box.position.clone(); p.y += v.box.geometry.parameters.height / 2;
      p.project(camera); const r = renderer.domElement.getBoundingClientRect();
      return { x: (p.x + 1) / 2 * r.width, y: (1 - p.y) / 2 * r.height };
    },
  };
}

function labelSprite(text, color, bg, scale = 1, small = false) {
  const cw = small ? 1024 : 512;
  const cv = Object.assign(document.createElement('canvas'), { width: cw, height: 256 });
  const c = cv.getContext('2d');
  c.font = `700 ${small ? 88 : 170}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  const tw = c.measureText(text).width;
  if (bg) { c.fillStyle = bg; const pw = Math.min(cw - 12, tw + 70); c.fillRect((cw - pw) / 2, small ? 70 : 20, pw, small ? 116 : 216); }
  c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, cw / 2, 132);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(40 * scale * (cw / 512), 20 * scale, 1); s.renderOrder = 3;
  return s;
}
