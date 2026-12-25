// HaptiBraille: a 16 s training loop. window.seek(t) sets every pixel from t alone.
// Springs are closed-form step responses summed around the loop, so every channel is periodic.
import * as THREE from "three";
import { RoomEnvironment } from "./assets/three/RoomEnvironment.js";
import { Orb } from "./orb.js";

const L = 16, TAU = Math.PI * 2, BEAT = 0.5;

/* ---------------------------------------------------------------- springs */
function S(tau, w, z) {
  if (tau <= 0) return 0;
  if (z >= 1) return 1 - Math.exp(-w * tau) * (1 + w * tau);
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * tau) * (Math.cos(wd * tau) + (z * w / wd) * Math.sin(wd * tau));
}
/** A channel through keys [[t, v], ...]: v_last + Σ Δ_i [S(t-t_i) + S(t-t_i+L) + S(t-t_i+2L)]. */
function channel(keys, w, z) {
  const k = keys.slice().sort((a, b) => a[0] - b[0]);
  const last = k[k.length - 1][1];
  const d = k.map((kv, i) => [kv[0], kv[1] - (i ? k[i - 1][1] : last)]);
  return (t) => {
    let v = last;
    for (const [ti, di] of d) v += di * (S(t - ti, w, z) + S(t - ti + L, w, z) + S(t - ti + 2 * L, w, z));
    return v;
  };
}
/** Free spring from (p0, v0) at t0 to target. */
function freeSpring(t, t0, p0, v0, target, w, z) {
  const tau = Math.max(0, t - t0), A = p0 - target;
  const wd = w * Math.sqrt(1 - z * z), B = (v0 + z * w * A) / wd;
  return target + Math.exp(-z * w * tau) * (A * Math.cos(wd * tau) + B * Math.sin(wd * tau));
}
/** One-shot impulse, time since event taken around the loop. */
const since = (t, te) => ((t - te) % L + L) % L;
const pulse = (x, a) => (x / a) * Math.exp(1 - x / a);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, u) => a + (b - a) * u;

/* ---------------------------------------------------------------- timeline */
const SPR = { card: [18, 0.8], follow: [13, 0.85], cam: [9, 0.92], cursor: [10, 0.9], press: [44, 0.8] };
const ch = (keys, s) => channel(keys, s[0], s[1]);

// Card box per state: cx, cy, w, h, r
const CARD = {
  hero: [720, 700, 180, 180, 90], pill: [720, 720, 560, 112, 56], level: [720, 720, 620, 300, 36],
  short: [720, 600, 640, 620, 40], session: [720, 720, 640, 860, 40], feedback: [720, 630, 640, 680, 40],
  summary: [720, 650, 640, 620, 40], toast: [720, 720, 640, 112, 30],
};
const cardKeys = [[0, "hero"], [1.0, "pill"], [2.0, "level"], [3.0, "short"], [6.0, "session"], [8.0, "feedback"],
  [12.5, "summary"], [14.0, "toast"], [15.0, "hero"]];
const card = [0, 1, 2, 3, 4].map((i) => ch(cardKeys.map(([t, s]) => [t, CARD[s][i]]), SPR.card));
const cardOp = ch([[1.0, 1], [15.06, 0]], [26, 0.9]);

// Orb: cx, cy, diameter (world). A follower: a little slower than the card.
const ORB = { hero: [720, 700, 300], pill: [496, 720, 64], start: [712, 802, 52], pulse: [720, 540, 240],
  aside: [596, 732, 52], summary: [720, 530, 150], toast: [988, 720, 52] };
const orbKeys = [[0, "hero"], [1.0, "pill"], [2.0, "start"], [3.5, "pulse"], [8.5, "aside"], [12.5, "summary"], [14.0, "toast"], [15.0, "hero"]];
const orbC = [0, 1, 2].map((i) => ch(orbKeys.map(([t, s]) => [t, ORB[s][i]]), SPR.follow));
const orbShadow = ch([[1.0, 0], [15.0, 1]], SPR.follow);
const think = ch([[3.5, 1], [5.6, 0]], [7, 0.9]);
const hover = ch([[0.5, 1], [1.0, 0]], [10, 0.9]);

// Camera boxes: cx, cy, w, h (world)
const CAMB = { hero: [720, 700, 980, 980], pill: [720, 720, 600, 150], level: [720, 720, 660, 340],
  short: [720, 600, 680, 660], session: [720, 720, 680, 900], feedback: [720, 630, 680, 720],
  push: [720, 560, 400, 480], summary: [720, 650, 680, 660], toast: [720, 720, 680, 150] };
const camKeys = [[0, "hero"], [1.0, "pill"], [2.0, "level"], [3.0, "short"], [6.0, "session"], [8.0, "feedback"],
  [9.0, "push"], [12.0, "feedback"], [12.5, "summary"], [14.0, "toast"], [15.0, "hero"]];

// Cursor: [departure time, x, y]; the last waypoint is the rest point of frame 0.
const REST = [1080, 1070];
const WAY = [
  [0.5, 770, 742], [1.25, 860, 770], [2.35, 560, 804], [3.2, 1000, 1050], [6.15, 610, 934], [7.1, 720, 1024],
  [7.7, 1010, 1090], [9.1, 770, 560], [10.0, 990, 578], [10.48, 540, 560], [11.15, 1010, 1010],
  [11.8, 720, 904], [12.7, 1050, 1080], [15.25, REST[0], REST[1]],
];
const curX = ch(WAY.map((w) => [w[0], w[1]]), SPR.cursor);
const curY = ch(WAY.map((w) => [w[0], w[2]]), SPR.cursor);
const CLICKS = [1.0, 3.0, 6.5, 7.5, 12.5];
const GRAB = [10.0, 11.0];
const press = ch([...CLICKS.flatMap((c) => [[c - 0.04, 1], [c + 0.08, 0]]), [GRAB[0] - 0.04, 1], [GRAB[1], 0]], SPR.press);

// Taps: the letter h, one slot per eighth note in bar 3. Tick, 1, 2, -, -, 5, -
const TAPS = [[4.0, 0.45], [4.25, 1], [4.5, 1], [5.25, 1], [8.0, 0.6], [8.125, 0.6]];
const SILENCES = [4.75, 5.0, 5.5];
const BLOOMS = [[8.0, 0.8], [14.0, 1], [15.0, 0.45]];

// Exported for the audio script.
const EVENTS = {
  clicks: CLICKS, grab: GRAB, taps: TAPS, silences: SILENCES, type: [7.0],
  swoosh: [1.0, 2.0, 3.0, 8.5, 12.5, 14.0, 15.0], appear: [1.5, 3.5, 5.5, 6.0, 8.5, 12.0, 13.0, 13.5],
  hover: [0.5, 2.5, 9.5], check: [14.5], chime: [8.0], unlock: [13.5], settle: [15.5],
  ring: [12.6], spin: [11.0], push: [9.0], rise: [8.62],
};

/* ---------------------------------------------------------------- text windows */
// Each group: [enter, exit]; a swap's exit ends on the beat, the new enter starts 80 ms later.
const WIN = {
  "g-pill": [[1.5, 2.0]], "g-level": [[2.08, 3.0]], "g-start": [[2.08, 3.0]],
  "g-head": [[3.08, 12.5]], "g-c8": [[3.08, 8.0]], "g-c9": [[8.08, 12.5]],
  "g-feel": [[3.58, 5.5]], "g-which": [[5.58, 8.0]], "g-again": [[5.58, 8.0]],
  "g-field": [[6.0, 8.0]], "g-check": [[6.0, 8.0]],
  "g-correct": [[8.08, 12.5]], "g-flat": [[8.5, 8.98]], "g-well": [[8.58, 12.5]], "g-results": [[12.0, 12.5]],
  "g-ring": [[12.58, 14.0]], "g-pct": [[12.58, 14.0]], "g-sum": [[13.08, 14.0]], "g-unlock": [[13.5, 14.0]],
  "g-toast": [[14.08, 15.0]],
};
function textState(t, wins) {
  let o = 0, blur = 12, sc = 0.965;
  for (const [a, b] of wins) {
    if (t < a || t >= b) continue;
    const e = clamp(S(t - a, 20, 0.9));
    const x = clamp((t - (b - 0.16)) / 0.16);
    const ex = x * x * (3 - 2 * x);
    o = e * (1 - ex);
    blur = 12 * (1 - e) + 8 * ex;
    sc = mix(0.965, 1, e);
  }
  return { o, blur, sc };
}

/* ---------------------------------------------------------------- the model: the letter h, embossed */
function buildModel() {
  const tile = new THREE.Group();
  const W = 1, H = 1.3, R = 0.14, D = 0.12;
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2 + R, -H / 2);
  shape.lineTo(W / 2 - R, -H / 2); shape.quadraticCurveTo(W / 2, -H / 2, W / 2, -H / 2 + R);
  shape.lineTo(W / 2, H / 2 - R); shape.quadraticCurveTo(W / 2, H / 2, W / 2 - R, H / 2);
  shape.lineTo(-W / 2 + R, H / 2); shape.quadraticCurveTo(-W / 2, H / 2, -W / 2, H / 2 - R);
  shape.lineTo(-W / 2, -H / 2 + R); shape.quadraticCurveTo(-W / 2, -H / 2, -W / 2 + R, -H / 2);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: D, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 4, curveSegments: 16 });
  geo.translate(0, 0, -D);
  const paper = new THREE.MeshStandardMaterial({ color: 0xf3f4ee, roughness: 0.86 });
  tile.add(new THREE.Mesh(geo, paper));

  const dome = new THREE.SphereGeometry(0.135, 40, 20, 0, TAU, 0, Math.PI / 2);
  dome.rotateX(Math.PI / 2); // dome points +z, toward the camera at rest
  const ring = new THREE.RingGeometry(0.105, 0.135, 48);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xc9cec3 });
  const domeMat = new THREE.MeshStandardMaterial({ color: 0xfbfbf8, roughness: 0.55 });
  const domes = [];
  const on = [1, 2, 5];
  for (let s = 1; s <= 6; s++) {
    const x = s <= 3 ? -0.2 : 0.2, y = [0.36, 0, -0.36][(s - 1) % 3];
    if (on.includes(s)) {
      const m = new THREE.Mesh(dome, domeMat);
      m.position.set(x, y, 0.025);
      tile.add(m); domes.push(m);
    } else {
      const m = new THREE.Mesh(ring, ringMat);
      m.position.set(x, y, 0.027);
      tile.add(m);
    }
  }
  // soft blob shadow, a little behind the tile
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d"); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(30,43,42,0.34)"); gr.addColorStop(1, "rgba(30,43,42,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const shadowTex = new THREE.CanvasTexture(c);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.0), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, toneMapped: false }));
  shadow.position.z = -0.2;
  const root = new THREE.Group();
  root.add(shadow, tile);
  return { root, tile, domes, shadow, W, H };
}

/* ---------------------------------------------------------------- init */
const $ = (id) => document.getElementById(id);
const worldEl = $("world"), cardEl = $("card"), orbCanvas = $("orb2d"), threeCanvas = $("three"), cursorEl = $("cursor");
const groups = Object.keys(WIN).map((id) => [id, $(id), WIN[id]]);
const octx = orbCanvas.getContext("2d");
const orb = new Orb();

let layout = { W: 1440, H: 1440, zone: [0, 0, 1440, 1440], fill: [0.7, 0.74], vertical: false };
function setLayout(name) {
  if (name === "vertical") layout = { W: 1080, H: 1920, zone: [120, 240, 960, 1110], fill: [0.92, 0.9], vertical: true };
  else layout = { W: 1440, H: 1440, zone: [0, 0, 1440, 1440], fill: [0.7, 0.74], vertical: false };
  const f = $("frame");
  f.style.width = layout.W + "px"; f.style.height = layout.H + "px";
  orbCanvas.width = layout.W; orbCanvas.height = layout.H;
  document.body.style.width = layout.W + "px";
  const cap = $("caption");
  cap.style.display = layout.vertical ? "block" : "none";
  cap.style.top = "1176px";
  buildCamera();
}
let camS, camX, camY;
function buildCamera() {
  const [zx0, zy0, zx1, zy1] = layout.zone, zw = zx1 - zx0, zh = zy1 - zy0;
  // vertical: the push-in keeps the whole feedback card in the zone, clear of the caption
  const B = layout.vertical ? { ...CAMB, push: [720, 630, 680, 740] } : CAMB;
  camS = ch(camKeys.map(([t, s]) => [t, Math.log(Math.min(zw * layout.fill[0] / B[s][2], zh * layout.fill[1] / B[s][3]))]), SPR.cam);
  camX = ch(camKeys.map(([t, s]) => [t, B[s][0]]), SPR.cam);
  camY = ch(camKeys.map(([t, s]) => [t, B[s][1]]), SPR.cam);
}
setLayout("square");

// Orb phase: a rate that speeds up while thinking, integrated once so the loop stays exact.
const NGRID = 16000, F = new Float64Array(NGRID + 1);
for (let i = 1; i <= NGRID; i++) {
  const tm = (i - 0.5) * L / NGRID;
  F[i] = F[i - 1] + (1 + 2.2 * clamp(think(tm))) * (L / NGRID);
}
const Fat = (t) => { const x = clamp(t / L) * NGRID, i = Math.min(NGRID - 1, Math.floor(x)); return F[i] + (F[i + 1] - F[i]) * (x - i); };

// Three.js
const renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(700, 700, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.setClearColor(0x000000, 0);
let glLost = false;
threeCanvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); glLost = true; console.error("three: webglcontextlost"); });
const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.75;
const key = new THREE.DirectionalLight(0xfff3e0, 1.6);
key.position.set(-2.2, 3.0, 4.0);
scene.add(key);
const model = buildModel();
scene.add(model.root);
const cam3 = new THREE.PerspectiveCamera(22, 1, 0.1, 100);
cam3.position.set(0, 0, 8);
cam3.lookAt(0, 0, 0);

// Model channels: centre (world), tile width (world), tilt
const MODEL = { feedback: [720, 540, 200], toast: [460, 720, 58] };
const modelC = [0, 1, 2].map((i) => ch([[8.5, MODEL.feedback[i]], [14.0, MODEL.toast[i]]], SPR.follow));
const tilt = ch([[9.0, -0.62], [15.5, 0]], [9, 0.9]);
const MODEL_ON = [[8.5, 12.7], [14.0, 15.2]];
const HERO_YAW = -0.42;
const GAIN = 0.42 * Math.PI / 180; // radians per world px

function rampSoft(x, k) { return x <= 0 ? 0 : x - (1 - Math.exp(-k * x)) / k; }
const idleYaw = (t) => 0.32 * rampSoft(t - 9.0, 4);
const held = (t) => idleYaw(GRAB[0]) + (curX(t) - curX(GRAB[0])) * GAIN;
const relP = held(GRAB[1]);
const relV = (held(GRAB[1] + 1e-4) - held(GRAB[1] - 1e-4)) / 2e-4 || (held(GRAB[1]) - held(GRAB[1] - 0.004)) / 0.004;
const relVel = (held(GRAB[1]) - held(GRAB[1] - 0.004)) / 0.004;
// settle on the hero angle in the direction it is spinning
const coast = relP + relVel * 0.32;
const heroTarget = HERO_YAW + TAU * Math.round((coast - HERO_YAW) / TAU);
function yaw(t) {
  if (t < GRAB[0]) return idleYaw(t);
  if (t < GRAB[1]) return held(t);
  if (t < 14.0) return freeSpring(t, GRAB[1], relP, relVel, heroTarget, 4.2, 0.78);
  return heroTarget + 0.9 * rampSoft(t - 14.0, 3);
}
void relV;

/* ---------------------------------------------------------------- seek */
function seek(t) {
  // camera
  const s = Math.exp(camS(t)), cx = camX(t), cy = camY(t);
  const [zx0, zy0, zx1, zy1] = layout.zone;
  const ox = (zx0 + zx1) / 2 - cx * s, oy = (zy0 + zy1) / 2 - cy * s;
  worldEl.style.transform = `translate(${ox}px, ${oy}px) scale(${s})`;
  const toScreen = (x, y) => [ox + x * s, oy + y * s];

  // card
  const [kx, ky, kw, kh, kr] = card.map((f) => f(t));
  const cop = clamp(cardOp(t));
  Object.assign(cardEl.style, { left: kx - kw / 2 + "px", top: ky - kh / 2 + "px", width: Math.max(0, kw) + "px", height: Math.max(0, kh) + "px",
    borderRadius: Math.max(0, Math.min(kr, kw / 2, kh / 2)) + "px", opacity: cop });

  // text and controls
  for (const [, el, wins] of groups) {
    const { o, blur, sc } = textState(t, wins);
    el.style.opacity = o.toFixed(4);
    el.style.filter = o > 0 && blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : "none";
    let extra = 1;
    if (el.id === "g-start" || el.id === "g-check" || el.id === "g-results") extra = 1 - 0.035 * clamp(press(t));
    el.style.transform = `scale(${(sc * extra).toFixed(4)})`;
  }
  $("g-start").style.background = t > 2.5 && t < 3.0 ? "#2c3d3b" : "";
  const focused = t >= 6.5 && t < 8.0;
  $("g-field").style.boxShadow = focused ? "inset 0 0 0 2.5px #1e2b2a" : "";
  const typed = t >= 7.0;
  $("f-ph").style.display = typed ? "none" : "";
  $("f-val").style.display = typed ? "" : "none";
  $("f-caret").style.opacity = focused && Math.floor((t - 6.5) / 0.5) % 2 === 0 ? 1 : 0;
  const ring = 0.9 * clamp(S(t - 12.6, 5.2, 1));
  $("ring-arc").setAttribute("stroke-dashoffset", (728.85 * (1 - ring)).toFixed(2));
  $("g-pct").textContent = Math.round(ring * 100) + "%";
  $("toast-check").setAttribute("stroke-dashoffset", (22 * (1 - clamp(S(t - 14.5, 14, 0.9)))).toFixed(2));

  // model (Three.js), screen space, clipped to the card
  const modelOn = MODEL_ON.some(([a, b]) => t >= a && t < b);
  if (modelOn) {
    const [mx, my, mw] = modelC.map((f) => f(t));
    const fadeIn = t < 12.7 ? clamp((t - 8.5) / 0.2) : clamp((t - 14.0) / 0.15);
    const fadeOut = t < 12.7 ? 1 - clamp((t - 12.5) / 0.12) : 1 - clamp((t - 15.0) / 0.2);
    const [sx, sy] = toScreen(mx, my);
    const px = mw * s; // tile width on screen
    const size = 700;
    const left = Math.round(sx - size / 2), top = Math.round(sy - size / 2);
    threeCanvas.style.display = "block";
    threeCanvas.style.left = left + "px"; threeCanvas.style.top = top + "px";
    threeCanvas.style.opacity = (fadeIn * fadeOut).toFixed(4);
    // clip to the card's rounded rect, in canvas pixels
    const [c0x, c0y] = toScreen(kx - kw / 2, ky - kh / 2);
    const cw = kw * s, chh = kh * s, cr = Math.min(kr, kw / 2, kh / 2) * s;
    threeCanvas.style.clipPath = `inset(${(c0y - top).toFixed(1)}px ${(left + size - c0x - cw).toFixed(1)}px ${(top + size - c0y - chh).toFixed(1)}px ${(c0x - left).toFixed(1)}px round ${cr.toFixed(1)}px)`;
    // pure 2D zoom: tile width maps to px
    const visH = 2 * cam3.position.z * Math.tan(THREE.MathUtils.degToRad(cam3.fov / 2));
    cam3.zoom = px / (model.W * size / visH);
    cam3.setViewOffset(size, size, -(sx - size / 2 - left), -(sy - size / 2 - top), size, size);
    cam3.updateProjectionMatrix();
    const rise = clamp(S(t - 8.62, 14, 0.8), 0, 1.2);
    for (const d of model.domes) d.scale.set(1, 1, Math.max(0.001, rise));
    model.root.rotation.set(tilt(t), yaw(t), 0, "YXZ");
    model.shadow.material.opacity = 0.8 * clamp(-tilt(t) / 0.62);
    renderer.render(scene, cam3);
  } else {
    threeCanvas.style.display = "none";
  }

  // orb, screen space
  const od = orbC[2](t), [osx, osy] = toScreen(orbC[0](t), orbC[1](t));
  const beat = pulse(((t % BEAT) + BEAT) % BEAT, 0.06);
  let tap = 0; for (const [te, k] of TAPS) tap += k * pulse(since(t, te), 0.035);
  let quiet = 0; for (const te of SILENCES) quiet += pulse(since(t, te), 0.05);
  let bloom = 0; for (const [te, k] of BLOOMS) bloom += k * pulse(since(t, te), 0.2);
  const scale = (1 + 0.022 * beat) * (1 + 0.075 * tap) * (1 - 0.025 * quiet) * (1 + 0.05 * bloom);
  const quad = (od * s * scale) / 0.685;
  const [cxs, cys] = [curX(t), curY(t)].map((v, i) => toScreen(curX(t), curY(t))[i]);
  const hv = clamp(hover(t));
  const dx = (cxs - osx) / Math.max(quad, 1), dy = (cys - osy) / Math.max(quad, 1);
  const dl = Math.hypot(dx, dy) || 1;
  octx.clearRect(0, 0, layout.W, layout.H);
  const F_L = F[NGRID], Ft = Fat(t);
  const vs = orb.render(quad, {
    amp: 0.035 + 0.025 * clamp(think(t)) + 0.02 * hv, think: clamp(think(t)), bloom: clamp(bloom), tap: clamp(tap),
    shadow: clamp(orbShadow(t)), leanX: hv * dx / dl * Math.min(1, dl * 2), leanY: -hv * dy / dl * Math.min(1, dl * 2),
    ph: TAU * 2 * Ft / F_L, phFast: TAU * 7 * Ft / F_L,
  });
  orb.blit(octx, vs, osx - quad / 2, osy - quad / 2, quad, quad);

  // cursor, screen space, constant size
  const pr = clamp(press(t));
  cursorEl.style.transform = `translate(${(cxs - 6).toFixed(2)}px, ${(cys - 4).toFixed(2)}px) scale(${(1 - 0.12 * pr).toFixed(4)})`;

  return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}

window.seek = seek;
window.setLayout = (n) => { setLayout(n); };
window.__events = EVENTS;
window.__glLost = () => glLost || orb.lost;
await document.fonts.load('700 24px "AHN"');
await document.fonts.load('600 24px "AHM"');
await document.fonts.ready;
await seek(0);
window.__ready = true;

// Preview only (?play): play in real time and fit the window. Rendering never uses this.
if (new URLSearchParams(location.search).has("play")) {
  const frame = $("frame");
  const fit = () => {
    const k = Math.min(innerWidth / layout.W, innerHeight / layout.H);
    frame.style.transformOrigin = "0 0";
    frame.style.transform = `scale(${k})`;
  };
  addEventListener("resize", fit); fit();
  const t0 = performance.now();
  const tick = () => { seek(((performance.now() - t0) / 1000) % L).then(() => {}); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
