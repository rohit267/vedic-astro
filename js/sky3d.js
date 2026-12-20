/* sky3d.js: the sky now as a 3D armillary sphere, set for the chosen place and moment.
 * World frame: x east, y up (zenith), z south. The equator frame tilts to the pole, the
 * celestial sphere turns with sidereal time, the ecliptic and the sidereal zodiac hang from
 * it, so every planet, the Moon's phase and the Sun's light are where they really are. */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Group, Mesh, SphereGeometry, TextureLoader,
  CylinderGeometry, TorusGeometry, RingGeometry, MeshStandardMaterial, MeshBasicMaterial,
  Sprite, SpriteMaterial, CanvasTexture, SRGBColorSpace, AdditiveBlending, FrontSide, BackSide, DoubleSide,
  PointLight, AmbientLight, BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial, LineSegments,
  LineBasicMaterial, Vector3, CatmullRomCurve3, TubeGeometry, InstancedMesh, Object3D, PMREMGenerator,
  ACESFilmicToneMapping, HalfFloatType, Vector2, Raycaster, Timer, OrbitControls, RoomEnvironment, UnrealBloomPass,
} from '../vendor/three.min.js';

const VA = globalThis.VA, A = globalThis.Astronomy, D2R = Math.PI / 180;
const RP = 1.04, MOON_R = 0.78, BAND = 0.15, RIM = 1.47;   // planets' radius, the nearer Moon's, belt half-height, vipala ring
const DEVA_FONT = '"Kohinoor Devanagari", "Noto Sans Devanagari", "Nirmala UI", sans-serif';
const BRASS = '#d4ad5a', SINDOOR = '#ef5b3d';
const REDUCE = typeof matchMedia === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches;
// Yogataras with sidereal (Lahiri) longitude and ecliptic latitude, degrees
const STARS = [['Chitra (Spica)', 180.0, -2.05], ['Rohini (Aldebaran)', 45.93, -5.47], ['Magha (Regulus)', 125.97, 0.46],
  ['Jyeshtha (Antares)', 225.9, -4.57], ['Krittika (Pleiades)', 36.14, 4.05]];

// Shared vertex shader for the Earth and the Moon: world normal, world position, texture coordinate
const VS = 'varying vec2 vUv; varying vec3 vN; varying vec3 vW; void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal);'
  + 'vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
const OUT = '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';
// Earth: daylight where the real Sun shines, city lights on the night side, a thin blue air at the edge
// shD, shO: the Moon's shadow axis and its offset from the centre in Earth radii; the penumbra
// (partial eclipse) reaches about 0.56 Earth radii from the axis, the umbra a few hundredths
const EARTH_FS = 'uniform sampler2D day; uniform sampler2D night; uniform vec3 sun; uniform vec3 shD; uniform vec3 shO; uniform float shOn;'
  + 'varying vec2 vUv; varying vec3 vN; varying vec3 vW;\n'
  + 'void main(){ vec3 n = normalize(vN); float l = dot(n, sun); float k = smoothstep(-0.15, 0.2, l);'
  + 'vec3 col = texture2D(day, vUv).rgb * (0.04 + 1.25 * max(l, 0.0)) + texture2D(night, vUv).rgb * (1.0 - k) * 2.2;'

  + 'float rim = pow(1.0 - max(dot(normalize(cameraPosition - vW), n), 0.0), 2.5);'
  + 'col += vec3(0.3, 0.55, 1.0) * rim * (0.12 + 0.9 * k);'
  // the shadow darkens ground and air alike, so it comes after the rim glow
  + 'if (shOn > 0.5 && dot(n, shD) < 0.0) { float dd = length(n - dot(n, shD) * shD - shO);'
  + 'float pen = (1.0 - smoothstep(0.0, 0.56, dd)) * 0.9, umb = 1.0 - smoothstep(0.012, 0.03, dd);'
  + 'col *= 1.0 - max(pen, umb * 0.98); }'
  + 'gl_FragColor = vec4(col, 1.0);\n' + OUT;
// Moon: lit from `light`, a direction chosen so the camera sees the phase seen from Earth
// blood: 0 normally, up to 1 when the Moon is deep in the Earth's shadow (a lunar eclipse turns it copper red)
const MOON_FS = 'uniform sampler2D map; uniform vec3 light; uniform float blood; varying vec2 vUv; varying vec3 vN; varying vec3 vW;\n'
  + 'void main(){ float l = max(dot(normalize(vN), light), 0.0); vec3 c = texture2D(map, vUv).rgb * (0.03 + 1.4 * l);'
  + 'c = mix(c, c * vec3(0.9, 0.28, 0.14), blood); gl_FragColor = vec4(c, 1.0);\n' + OUT;
// sidereal rotation periods in days (negative: Venus turns backward)
const SPIN = { Sun: 25.38, Mercury: 58.646, Venus: -243.025, Mars: 1.02596, Jupiter: 0.41354, Saturn: 0.44401 };
// the Moon, and its nodes Rahu and Ketu, ride the nearer lunar orbit; the rest ride the zodiac belt
const ORBIT_R = (p) => p === 'Moon' || p === 'Rahu' || p === 'Ketu' ? MOON_R : RP;
const SIZE = { Sun: 0.085, Moon: 0.06, Mercury: 0.034, Venus: 0.045, Mars: 0.04, Jupiter: 0.08, Saturn: 0.064, Rahu: 0.036, Ketu: 0.036 };
const SKIN = { Mercury: 'mercury.jpg', Venus: 'venus.jpg', Mars: 'mars.jpg', Jupiter: 'jupiter.jpg', Saturn: 'saturn.jpg' };

export const ecl = (lon, lat, r) => new Vector3(Math.sin(lon * D2R) * Math.cos(lat * D2R) * r, Math.sin(lat * D2R) * r, Math.cos(lon * D2R) * Math.cos(lat * D2R) * r);
export const equ = (h, dec, r) => new Vector3(-Math.cos(dec) * Math.sin(h) * r, Math.sin(dec) * r, Math.cos(dec) * Math.cos(h) * r); // radians

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}
/* Turn the frames to the moment: equator tilted to the pole at this latitude, the sky turned by
 * local sidereal time, the ecliptic by the obliquity, the sidereal zodiac by the ayanamsa. */
export function orient({ equator, celestial, ecliptic, sidereal }, t, place) {
  const tilt = A.e_tilt(t);
  equator.rotation.x = (place.lat - 90) * D2R;
  celestial.rotation.y = -(A.SiderealTime(t) + place.lon / 15) * 15 * D2R;
  ecliptic.rotation.z = tilt.tobl * D2R;
  sidereal.rotation.y = (VA.ayanamsa(t) + tilt.dpsi / 3600) * D2R;
}

let GLOW, RAYS, RIMTEX;
const makeTextures = () => { GLOW = canvasTex(128, 128, (g) => {
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.22, 'rgba(255,255,255,.5)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
}); RIMTEX = canvasTex(128, 128, (g) => {   // a bright rim round a dark disc, like an eclipse
  const r = g.createRadialGradient(64, 64, 26, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(0.08, 'rgba(255,255,255,1)'); r.addColorStop(0.3, 'rgba(255,255,255,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
}); RAYS = canvasTex(256, 256, (g) => {
  g.translate(128, 128);
  for (let i = 0; i < 24; i++) {
    g.rotate(Math.PI / 12);
    const r = g.createLinearGradient(0, 0, 0, 128); r.addColorStop(0, 'rgba(255,220,150,.8)'); r.addColorStop(1, 'rgba(255,220,150,0)');
    g.fillStyle = r; g.beginPath(); g.moveTo(-3 - (i % 2) * 2, 0); g.lineTo(0, 70 + (i % 3) * 25); g.lineTo(3 + (i % 2) * 2, 0); g.fill();
  }
}); };
function glow(color, size, opacity = 1, map) {
  const s = new Sprite(new SpriteMaterial({ map: map || GLOW, color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false }));
  s.scale.setScalar(size);
  return s;
}
// A text sprite: rows of [text, px, font, colour]; always faces the camera, never hidden
function label(rows, h = 0.07) {
  const tex = canvasTex(512, 160, (g, w, hh) => {
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = 'rgba(3,6,20,.95)'; g.shadowBlur = 12;
    rows.forEach(([t, px, font, col], i) => {
      g.font = `600 ${px}px ${font || 'Mukta, system-ui, sans-serif'}`; g.fillStyle = col || '#f1e7cc';
      g.fillText(t, w / 2, hh / 2 + (i - (rows.length - 1) / 2) * px * 1.12);
    });
  });
  const s = new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
  s.scale.set(h * 3.2, h, 1); s.renderOrder = 10;
  return s;
}

// The zodiac belt: 12 rashis and 27 nakshatras engraved on open brass, longitude 0 at u = 0
function beltTexture() {
  return canvasTex(4096, 196, (g, W, H) => {
    const x = (lon) => lon / 360 * W;
    g.fillStyle = 'rgba(212,173,90,.09)'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#e8c672';
    for (let d = 0; d < 360; d++) { const len = d % 10 ? (d % 5 ? 7 : 12) : 18; g.fillRect(x(d), 0, 2, len); g.fillRect(x(d), H - len, 2, len); }
    g.fillRect(0, 118, W, 2);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let s = 0; s < 12; s++) {
      g.fillRect(x(s * 30) - 2, 0, 4, H);
      g.font = '700 50px Eczar, Georgia, serif'; g.fillText(VA.SIGNS[s], x(s * 30 + 15), 50);
      g.font = `30px ${DEVA_FONT}`; g.fillText(VA.SIGN_DEVA[s], x(s * 30 + 15), 92);
    }
    for (let n = 0; n < 27; n++) {
      const a = n * VA.NAK_LEN; g.fillRect(x(a) - 1, 118, 2, H - 118);
      let px = 25; g.font = `600 ${px}px Mukta, sans-serif`;
      const w = g.measureText(VA.NAKSHATRAS[n]).width, room = x(VA.NAK_LEN) - 14;
      if (w > room) { px = Math.floor(px * room / w); g.font = `600 ${px}px Mukta, sans-serif`; }
      g.fillText(VA.NAKSHATRAS[n], x(a + VA.NAK_LEN / 2), 152);
    }
  });
}

function build(container) {
  makeTextures();
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance', outputBufferType: HalfFloatType });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
  container.appendChild(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());   // three.js restores it
  // glow: anything brighter than white (the Sun, the live hora, the vipala spark) blooms
  renderer.setEffects([new UnrealBloomPass(new Vector2(256, 256), 0.85, 0.55, 0.9)]);

  const scene = new Scene();
  scene.background = new Color('#050a1d');
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;
  const camera = new PerspectiveCamera(38, 1, 0.05, 100);
  const HOME = new Vector3(-1.45, 1.55, -4.0);
  camera.position.copy(HOME).multiplyScalar(REDUCE ? 1 : 3.2);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.1, 0); controls.enableDamping = true; controls.enablePan = false;
  controls.minDistance = 1.4; controls.maxDistance = 10;
  controls.autoRotate = !REDUCE; controls.autoRotateSpeed = 0.22;
  let autoTurn = !REDUCE;   // the slow camera orbit, until the viewer takes the camera
  controls.addEventListener('start', () => { autoTurn = false; });
  // the page keeps scrolling over the sphere: zoom only with ctrl/cmd + wheel (trackpad pinch) or two fingers
  container.addEventListener('wheel', (e) => { controls.enableZoom = e.ctrlKey || e.metaKey; }, { capture: true });
  container.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') controls.enableZoom = true; }, { capture: true });
  renderer.domElement.style.touchAction = 'pan-y';

  // light: the real Sun lights the gems, the brass and the Earth
  const sunLight = new PointLight('#fff0d4', 2.4, 0, 0);
  scene.add(sunLight, new AmbientLight('#41508f', 0.35));

  // frames: horizon (scene) > equator (tilted to the pole) > celestial (turns) > ecliptic > sidereal zodiac
  const equator = new Group(), celestial = new Group(), ecliptic = new Group(), sidereal = new Group();
  scene.add(equator); equator.add(celestial); celestial.add(ecliptic); ecliptic.add(sidereal);
  // one group per switchable layer; text sprites in them carry userData.isLabel
  const L = { horizon: new Group(), vipala: new Group(), equator: new Group(), zodiac: new Group() };
  scene.add(L.horizon, L.vipala); equator.add(L.equator); sidereal.add(L.zodiac);
  const ringLabels = [], poleLabels = [], vPole = new Vector3();
  const brass = new MeshStandardMaterial({ color: BRASS, metalness: 0.9, roughness: 0.32 });
  const loader = new TextureLoader();
  const tex = (n) => { const t = loader.load('vendor/textures/' + n); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t; };

  // stars on the celestial sphere: they turn with the sky and twinkle
  {
    const N = 2600, pos = [], size = [], phase = [];
    for (let i = 0; i < N; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * 2 * Math.PI, s = Math.sqrt(1 - u * u);
      pos.push(s * Math.cos(a) * 14, u * 14, s * Math.sin(a) * 14);
      size.push(1 + Math.pow(Math.random(), 7) * 5.5); phase.push(Math.random() * 6.283);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
    geo.setAttribute('size', new Float32BufferAttribute(size, 1));
    geo.setAttribute('phase', new Float32BufferAttribute(phase, 1));
    const mat = new ShaderMaterial({
      uniforms: { time: { value: 0 }, dim: { value: 1 }, px: { value: renderer.getPixelRatio() } },
      vertexShader: 'attribute float size; attribute float phase; uniform float time; uniform float px; varying float vA;'
        + 'void main(){ vA = 0.6 + 0.4 * sin(time * (0.8 + fract(phase) * 1.6) + phase); gl_PointSize = size * px;'
        + 'gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float dim; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5);'
        + 'gl_FragColor = vec4(0.88, 0.92, 1.0, smoothstep(0.5, 0.0, d) * vA * dim); }',
      transparent: true, depthWrite: false, blending: AdditiveBlending,
    });
    celestial.add(new Points(geo, mat));
    scene.userData.stars = mat;
  }

  // Earth at the centre, turned so your town is on top, lit by the real Sun; a pin where you stand
  const earthMat = new ShaderMaterial({ uniforms: { day: { value: tex('earth-day.jpg') }, night: { value: tex('earth-night.jpg') }, sun: { value: new Vector3(0, 1, 0) },
    shD: { value: new Vector3(0, 0, 1) }, shO: { value: new Vector3() }, shOn: { value: 0 } }, vertexShader: VS, fragmentShader: EARTH_FS });
  const earth = new Mesh(new SphereGeometry(0.29, 128, 64), earthMat);
  equator.add(earth);
  const pin = new Mesh(new CylinderGeometry(0.004, 0.004, 0.09), new MeshBasicMaterial({ color: SINDOOR }));
  pin.position.y = 0.335; L.horizon.add(pin);
  const pinGlow = glow(new Color(SINDOOR).multiplyScalar(2), 0.09); pinGlow.position.y = 0.38; L.horizon.add(pinGlow);
  let pinLabel = null;

  // horizon: dark glass with a brass rim, the four directions and the vipala ring
  const horizon = new Mesh(new RingGeometry(0.38, 1.42, 160, 1), new MeshBasicMaterial({ color: '#0a1538', transparent: true, opacity: 0.72, side: DoubleSide, depthWrite: false }));
  horizon.rotation.x = -Math.PI / 2; L.horizon.add(horizon);
  for (const r of [1.42, 0.38]) { const t = new Mesh(new TorusGeometry(r, r > 1 ? 0.012 : 0.006, 12, 200), brass); t.rotation.x = Math.PI / 2; L.horizon.add(t); }
  {
    const pts = [];
    for (let az = 0; az < 360; az += 5) { const l = az % 45 ? 0.04 : 0.1, a = az * D2R; pts.push(new Vector3(Math.sin(a) * 1.42, 0, -Math.cos(a) * 1.42), new Vector3(Math.sin(a) * (1.42 - l), 0, -Math.cos(a) * (1.42 - l))); }
    L.horizon.add(new LineSegments(new BufferGeometry().setFromPoints(pts), new LineBasicMaterial({ color: BRASS, transparent: true, opacity: 0.7 })));
    [['पूर्व', 'East', 90], ['दक्षिण', 'South', 180], ['पश्चिम', 'West', 270], ['उत्तर', 'North', 0]].forEach(([d, e, az]) => {
      const s = label([[d, 60, DEVA_FONT, BRASS], [e, 46]], 0.14); const a = az * D2R;
      s.position.set(Math.sin(a) * 1.68, 0.02, -Math.cos(a) * 1.68); L.horizon.add(s); ringLabels.push(s);
    });
    // the Earth's poles, on its axis (the equator frame's y)
    [['N', 0.38], ['S', -0.38]].forEach(([n, y]) => {
      const s = label([[n, 92, 'Eczar, Georgia, serif', '#f6dfa4']], 0.075); s.position.set(0.05, y, 0); equator.add(s); ringLabels.push(s); poleLabels.push(s);
    });
  }
  const beads = new InstancedMesh(new SphereGeometry(0.011, 10, 8), new MeshBasicMaterial({ toneMapped: false }), 60);
  {
    const o = new Object3D();
    for (let i = 0; i < 60; i++) { const a = (90 + i * 6) * D2R; o.position.set(Math.sin(a) * RIM, 0, -Math.cos(a) * RIM); o.updateMatrix(); beads.setMatrixAt(i, o.matrix); beads.setColorAt(i, new Color('#2a3566')); }
    L.vipala.add(beads);
  }
  const spark = glow(new Color('#ffb070').multiplyScalar(2.5), 0.12); L.vipala.add(spark);

  // meridian (north-south through the zenith), celestial equator and the polar axis
  const meridian = new Mesh(new TorusGeometry(1.24, 0.008, 12, 240), brass); meridian.rotation.y = Math.PI / 2; scene.add(meridian);
  const eqRing = new Mesh(new TorusGeometry(1.1, 0.006, 10, 240), brass); eqRing.rotation.x = Math.PI / 2; L.equator.add(eqRing);
  const axis = new Mesh(new CylinderGeometry(0.006, 0.006, 2.7, 10), brass); L.equator.add(axis);
  const dhruva = glow('#dfe8ff', 0.09, 0.8); dhruva.position.y = 1.36; L.equator.add(dhruva);
  const dhruvaLabel = label([['ध्रुव', 54, DEVA_FONT, BRASS], ['Dhruva, the pole star', 40]], 0.11);
  scene.add(dhruvaLabel);

  // zodiac belt (front face bright, far face faint) with brass edges, and the Moon's own path
  const beltGeo = new CylinderGeometry(1, 1, BAND * 2, 360, 1, true), beltTex = beltTexture();
  L.zodiac.add(new Mesh(beltGeo, new MeshStandardMaterial({ map: beltTex, emissiveMap: beltTex, emissive: '#ffffff', emissiveIntensity: 0.32, metalness: 0.35, roughness: 0.4, transparent: true, depthWrite: false, side: FrontSide })));
  L.zodiac.add(new Mesh(beltGeo, new MeshBasicMaterial({ map: beltTex, transparent: true, opacity: 0.28, depthWrite: false, side: BackSide })));
  for (const y of [BAND, -BAND]) { const t = new Mesh(new TorusGeometry(1, 0.007, 10, 300), brass); t.rotation.x = Math.PI / 2; t.position.y = y; L.zodiac.add(t); }
  const moonPath = new Mesh(new TorusGeometry(MOON_R, 0.003, 8, 300).rotateX(Math.PI / 2), new MeshBasicMaterial({ color: '#c9d4f2', transparent: true, opacity: 0.55 }));
  sidereal.add(moonPath);

  // the five bright yogataras, at their real places among the nakshatras
  const starLabels = STARS.map(([name, lon, lat]) => {
    const s = glow('#e6eeff', 0.07); s.position.copy(ecl(lon, lat, RP)); L.zodiac.add(s);
    const l = label([[name, 46, null, '#c9d4f2']], 0.075); scene.add(l);
    return [s, l];
  });

  // the nine grahas: real surfaces for the seven; Rahu and Ketu are points, not bodies (where the Moon's
  // path crosses the Sun's, where eclipses happen), so they are drawn as dark eclipse discs with a glowing rim
  const G = {}, ball = new SphereGeometry(1, 64, 32);
  for (const p of VA.PLANETS) {
    const g = new Group(), col = VA.GEM[p], r = SIZE[p];
    let body;
    if (p === 'Sun') {
      body = new Mesh(ball, new MeshBasicMaterial({ map: tex('sun.jpg'), color: new Color('#ffd9a0').multiplyScalar(2.6), toneMapped: false }));
      g.add(glow('#ffb04a', 0.42, 0.9), glow('#ff6a2a', 1.0, 0.32));
      g.userData.rays = glow('#ffd28a', 0.62, 0.5, RAYS); g.add(g.userData.rays);
    } else if (p === 'Moon') {
      // lunar longitude 0, the side we always see, faces +z; the Moon then looks at the Earth
      body = new Mesh(new SphereGeometry(1, 64, 32).rotateY(-Math.PI / 2), new ShaderMaterial({ uniforms: { map: { value: tex('moon.jpg') }, light: { value: new Vector3(1, 0, 0) }, blood: { value: 0 } }, vertexShader: VS, fragmentShader: MOON_FS }));
      g.add(glow('#dfe6ff', 0.26, 0.22));
    } else if (SKIN[p]) {
      body = new Mesh(ball, new MeshStandardMaterial({ map: tex(SKIN[p]), roughness: 0.9, metalness: 0 }));
      g.add(glow(col, r * 3, 0.18));
      if (p === 'Saturn') {   // rings, with Saturn's real pole (sidereal ecliptic 55.3, +61.95)
        const rg = new RingGeometry(1.24, 2.27, 128, 1), pos = rg.attributes.position, uv = rg.attributes.uv;
        for (let i = 0; i < pos.count; i++) uv.setXY(i, (Math.hypot(pos.getX(i), pos.getY(i)) - 1.24) / 1.03, 0.5);
        rg.rotateX(-Math.PI / 2);
        const ring = new Mesh(rg, new MeshStandardMaterial({ map: tex('saturn-ring.png'), transparent: true, side: DoubleSide, roughness: 1, depthWrite: false }));
        ring.scale.setScalar(r); g.add(ring);
        g.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), ecl(55.3, 61.95, 1));
      }
    } else {
      body = new Mesh(ball, new MeshBasicMaterial({ color: '#07050d' }));
      const rim = glow(new Color(col).multiplyScalar(1.6), r * 3.4, 0.95, RIMTEX);
      g.add(rim, glow(col, r * 7, 0.18));
    }
    body.scale.setScalar(r); g.add(body);
    Object.assign(g.userData, { body, r });
    sidereal.add(g);
    G[p] = g;
  }
  // click a planet (an invisible, larger hit sphere) to see its angles to all the others
  const raycaster = new Raycaster(), hits = [];
  for (const p of VA.PLANETS) {
    const h = new Mesh(ball, new MeshBasicMaterial({ visible: false }));
    h.scale.setScalar(Math.max(SIZE[p] * 1.8, 0.07)); h.userData.planet = p; G[p].add(h); hits.push(h);
  }
  const pick = (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
    const hit = raycaster.intersectObjects(hits, false)[0];
    return hit && hit.object.userData.planet;
  };
  let down = null, lastHover = 0;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;   // a drag, not a click
    const p = pick(e); if (p) VA.sky.select(p);
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (e.buttons || performance.now() - lastHover < 80) return;
    lastHover = performance.now(); renderer.domElement.style.cursor = pick(e) ? 'pointer' : '';
  });
  const selGlow = glow(new Color(SINDOOR).multiplyScalar(1.5), 0.3, 0.75); scene.add(selGlow);
  const rayGeo = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(new Float32Array(16 * 3), 3));
  const rays = new LineSegments(rayGeo, new LineBasicMaterial({ color: BRASS, transparent: true, opacity: 0.5 }));
  const selGeo = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(new Float32Array(2 * 3), 3));
  const selRay = new LineSegments(selGeo, new LineBasicMaterial({ color: new Color(SINDOOR).multiplyScalar(2), toneMapped: false }));
  scene.add(rays, selRay);
  // an eclipse in 3D: the shadow cone (Moon to Earth for a solar one, Earth to Moon for a lunar one), sunlight
  // rays grazing past, and the path the shadow's centre draws over the ground
  const cone = new Mesh(new CylinderGeometry(1, 1, 1, 48, 1, true), new MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.4, depthWrite: false, side: DoubleSide }));
  const rayGeo2 = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(new Float32Array(24 * 3), 3));
  const sunRays = new LineSegments(rayGeo2, new LineBasicMaterial({ color: new Color('#ffcf7a').multiplyScalar(1.6), transparent: true, opacity: 0.45, toneMapped: false, depthWrite: false }));
  const trackMesh = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ color: new Color('#ff7a4a').multiplyScalar(2), toneMapped: false }));
  earth.add(trackMesh);
  const shadowMark = glow(new Color(SINDOOR).multiplyScalar(2), 0.07, 0.95, RIMTEX);
  scene.add(shadowMark);
  scene.add(cone, sunRays);
  let trackFor = 0;
  const Y = new Vector3(0, 1, 0), celDir = (a) => new Vector3(a[1], a[2], a[0]).transformDirection(celestial.matrixWorld);   // equatorial of date -> scene
  const setCone = (from, to, r0, r1) => {   // r0 at `from`, r1 at `to`
    const dir = to.clone().sub(from), len = dir.length();
    cone.geometry.dispose(); cone.geometry = new CylinderGeometry(r1, r0, 1, 48, 1, true);
    cone.scale.set(1, len, 1); cone.position.copy(from).add(to).multiplyScalar(0.5); cone.quaternion.setFromUnitVectors(Y, dir.normalize());
  };
  // an eclipse: the line of Sun, Moon and Earth, and its name by the Moon
  const eclGeo = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(new Float32Array(2 * 3), 3));
  const eclLine = new LineSegments(eclGeo, new LineBasicMaterial({ color: new Color('#ffd889').multiplyScalar(2), toneMapped: false }));
  scene.add(eclLine);
  let eclLabel = null, eclText = '';
  const angleLabels = {};
  let lastAngles = -9, hadSel = false;

  const lagna = glow(SINDOOR, 0.14); L.zodiac.add(lagna);
  const lagnaLabel = label([['लग्न', 54, DEVA_FONT, SINDOOR], ['Lagna, rising now', 40, null, '#ffd9cf']], 0.11);
  scene.add(lagnaLabel);

  // the Sun's day circle split into the 24 horas, the muhurtas beside it, the choghadiyas inside
  Object.assign(L, { hora: new Group(), muhurta: new Group(), chog: new Group() });
  equator.add(L.hora, L.muhurta, L.chog);
  const horaMat = {
    day: new MeshBasicMaterial({ color: '#b8923f' }), night: new MeshBasicMaterial({ color: '#56659e' }),
    now: new MeshBasicMaterial({ color: new Color('#ffd889').multiplyScalar(2.4), toneMapped: false }),
  };
  const lordTex = {};
  const kmat = (color, opacity) => new MeshBasicMaterial({ color, transparent: true, opacity, toneMapped: false });
  const KAAL = { rahu: [kmat(SINDOOR, 1), 'Rahu Kaal', SINDOOR], yama: [kmat(SINDOOR, 0.5), 'Yamaganda', SINDOOR],
    gulika: [kmat('#e8ae47', 0.85), 'Gulika', '#e8ae47'], dur: [kmat('#c2416e', 0.9), 'Dur Muhurtam', '#ff8fb5'],
    abhijit: [kmat('#5fc796', 1), 'Abhijit', '#5fc796'], brahma: [kmat('#8fb8ff', 1), 'Brahma muhurta', '#b9d2ff'], nishita: [kmat('#b48cff', 1), 'Nishita', '#d2bcff'] };
  const TONE = { good: '#5fc796', fair: '#d4ad5a', bad: '#ef5b3d' };
  const chogMat = Object.fromEntries(Object.entries(TONE).flatMap(([k, c]) => [[k, kmat(c, 0.45)], [k + 'Now', new MeshBasicMaterial({ color: new Color(c).multiplyScalar(2.2), toneMapped: false })]]));
  let horaMeshes = [], horaLabels = [], chogMeshes = [];
  const chogLabel = label([['', 40]], 0.08); scene.add(chogLabel);
  let chogLabelName = '';
  function buildDay(day, obs, place) {
    for (const g of [L.hora, L.muhurta, L.chog]) {
      g.children.forEach((m) => {
        if (m.isMesh) m.geometry.dispose();
        else { m.material.dispose(); if (m.userData.own) m.material.map.dispose(); }
      });
      g.clear();
    }
    ringLabels.length = 6;   // keep the compass and the poles, drop last day's muhurta names
    const hd = (ms) => {
      const t = VA.timeOf(new Date(ms)), eq = A.Equator(A.Body.Sun, t, obs, true, true);
      return [(A.SiderealTime(t) + place.lon / 15 - eq.ra) * 15 * D2R, eq.dec * D2R];
    };
    const arc = (t0, t1, r, rad, mat, into) => {
      const [h0, d0] = hd(t0); let [h1, d1] = hd(t1);
      while (h1 < h0) h1 += 2 * Math.PI;
      const pts = Array.from({ length: 25 }, (_, i) => equ(h0 + (h1 - h0) * i / 24, d0 + (d1 - d0) * i / 24, r));
      const m = new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 48, rad, 6, false), mat);
      into.add(m);
      return { m, mid: pts[12] };
    };
    horaMeshes = day.horas.map((h) => { const pad = (h.end - h.start) * 0.025; return arc(h.start + pad, h.end - pad, RP, 0.0065, h.day ? horaMat.day : horaMat.night, L.hora); });
    horaLabels = day.horas.map((h, i) => {
      if (!lordTex[h.lord]) lordTex[h.lord] = label([[VA.DEVA[h.lord], 68, DEVA_FONT, '#f6dfa4'], [h.lord, 42]], 0.07).material.map;
      const s = new Sprite(new SpriteMaterial({ map: lordTex[h.lord], transparent: true, depthWrite: false, depthTest: false }));
      s.scale.set(0.3, 0.094, 1); s.renderOrder = 9; s.position.copy(horaMeshes[i].mid).multiplyScalar(1.12);
      L.hora.add(s);
      return s;
    });
    [['rahu', day.rahu], ['yama', day.yama], ['gulika', day.gulika], ...day.dur.map((d) => ['dur', d]), ['abhijit', day.abhijit], ['brahma', day.brahma], ['nishita', day.nishita]].forEach(([k, span]) => {
      if (!span) return;
      const [mat, name, color] = KAAL[k], { mid } = arc(span[0], span[1], RP * 0.965, 0.011, mat, L.muhurta);
      const l = label([[name, 50, null, color]], 0.08); l.position.copy(mid).multiplyScalar(0.9); l.userData.own = true; L.muhurta.add(l); ringLabels.push(l);
    });
    // the 16 choghadiyas on an inner ring: green good, brass fair, red bad
    chogMeshes = day.chog.map((c) => { const pad = (c.end - c.start) * 0.015; return arc(c.start + pad, c.end - pad, RP * 0.93, 0.008, chogMat[c.tone], L.chog); });
  }

  // ---- per frame ----
  const timer = new Timer(); timer.connect(document);
  const v = new Vector3(), v2 = new Vector3(), DOWN = new Vector3(0, -0.11, 0);
  const planetLabels = {};
  let introStart = null, glowT = 0, place = null, obs = null, day = null, lastCalc = -1, lastRetro = -9, lastVip = -1, intro = REDUCE ? 1 : 0;

  const lonOf = (p, t) => p === 'Rahu' ? VA.rahuKetu(t).rahu : p === 'Ketu' ? VA.rahuKetu(t).ketu : VA.siderealLon(p, t);
  const latOf = (p, t) => p === 'Moon' ? A.EclipticGeoMoon(t).lat : (p === 'Sun' || p === 'Rahu' || p === 'Ketu') ? 0 : A.Ecliptic(A.GeoVector(A.Body[p], t, true)).elat;

  /* The chosen planet's orbit as seen from Earth: one full circuit of the zodiac centred on now, dim, with
   * its retrograde loops, and the stretch it covers next drawn bright on top. */
  const PERIOD = { Sun: 365.25, Moon: 27.32, Mercury: 365.25, Venus: 365.25, Mars: 687, Jupiter: 4333, Saturn: 10759, Rahu: 6798, Ketu: 6798 };
  const NEAR = { Sun: 60, Moon: 7, Mercury: 40, Venus: 60, Mars: 120, Jupiter: 200, Saturn: 200, Rahu: 365, Ketu: 365 };
  VA.ORBIT_DAYS = { PERIOD, NEAR };
  const orbitMesh = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ transparent: true, opacity: 0.4, toneMapped: false, depthWrite: false }));
  const nextMesh = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ toneMapped: false }));
  sidereal.add(orbitMesh, nextMesh);
  let orbitFor = '', orbitAt = 0, nextAt = 0, pathReal = -9;
  const track = (p, from, to, n) => Array.from({ length: n }, (_, i) => {
    const tt = VA.timeOf(new Date(from + (to - from) * i / (n - 1)));
    return ecl(lonOf(p, tt), latOf(p, tt), ORBIT_R(p));
  });
  const tube = (mesh, pts, rad) => { mesh.geometry.dispose(); mesh.geometry = new TubeGeometry(new CatmullRomCurve3(pts), pts.length, rad, 6, false); };
  function buildOrbit(p, ms) {   // the full circuit: about one point a day, at least 360, at most 1500
    const half = PERIOD[p] * 43200000, n = Math.max(360, Math.min(1500, Math.round(PERIOD[p])));
    tube(orbitMesh, track(p, ms - half, ms + half, n), 0.0026);
    orbitMesh.material.color.set(VA.GEM[p]);
    orbitFor = p; orbitAt = ms;
  }
  function buildNext(p, ms) {
    tube(nextMesh, track(p, ms, ms + NEAR[p] * 86400000, 160), 0.0045);
    nextMesh.material.color.set(VA.GEM[p]).multiplyScalar(1.8);
    nextAt = ms;
  }

  function placePlanets(t, ms, el) {
    const rk = VA.rahuKetu(t), lon = {};
    for (const p of VA.PLANETS) {
      lon[p] = p === 'Rahu' ? rk.rahu : p === 'Ketu' ? rk.ketu : VA.siderealLon(p, t);
      const lat = latOf(p, t);
      G[p].position.copy(ecl(lon[p], lat, ORBIT_R(p)));   // the Moon rides nearer, and Rahu and Ketu sit where its path crosses the belt
    }
    // the Moon's path crosses the belt at Rahu and Ketu, tilted 5.145 degrees
    const n = ecl(rk.rahu, 0, 1), up = ecl(rk.rahu + 90, 0, 1).applyAxisAngle(n, 5.145 * D2R).y > 0 ? 1 : -1;
    moonPath.quaternion.setFromAxisAngle(n, up * 5.145 * D2R);
    lagna.position.copy(ecl(VA.ascendant(t, place.lat, place.lon), 0, 1));
    if (el - lastRetro > 2) {   // labels carry the retrograde mark; refresh every couple of seconds
      lastRetro = el;
      for (const p of VA.PLANETS) {
        const retro = p !== 'Sun' && p !== 'Moon' && p !== 'Rahu' && p !== 'Ketu' && VA.isRetro(p, t), key = p + retro;
        if (planetLabels[p] && planetLabels[p].userData.key === key) continue;
        if (planetLabels[p]) { scene.remove(planetLabels[p]); planetLabels[p].material.map.dispose(); }
        const l = label([[p + (retro ? ' ℞' : ''), 54, null, p === 'Sun' ? '#ffe2a0' : '#f1e7cc'], [VA.DEVA[p], 44, DEVA_FONT, '#cfc6a3']], 0.12);
        l.userData.key = key; scene.add(l); planetLabels[p] = l;
      }
    }
  }

  function frame() {
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.1), el = timer.getElapsed();
    const p = VA.sky && VA.sky.place();
    if (!p) return;   // the app has not picked a place yet
    const ms = VA.sky.now(), speed = VA.sky.speed();
    if (p !== place) {
      place = p; obs = new A.Observer(p.lat, p.lon, 0); day = null;
      earth.rotation.y = (-90 - p.lon) * D2R;   // your longitude onto the local meridian
      if (pinLabel) scene.remove(pinLabel);
      pinLabel = label([[p.name, 50, 'Eczar, Georgia, serif', '#ffd9cf']], 0.1); pinLabel.position.y = 0.49; scene.add(pinLabel);
    }
    if (!day || ms >= day.nextSunrise || ms < day.sunrise) { day = VA.vedicDay(ms, place.lat, place.lon); buildDay(day, obs, place); }

    const t = VA.timeOf(new Date(ms));
    orient({ equator, celestial, ecliptic, sidereal }, t, place);
    if (Math.abs(speed) > 1 || el - lastCalc > 0.25) { lastCalc = el; placePlanets(t, ms, el); }
    scene.updateMatrixWorld();

    // the hora running now glows
    day.horas.forEach((h, i) => {
      const cur = ms >= h.start && ms < h.end;
      horaMeshes[i].m.material = cur ? horaMat.now : h.day ? horaMat.day : horaMat.night;
      horaLabels[i].material.opacity = cur ? 1 : 0.42;
      horaLabels[i].scale.set(cur ? 0.42 : 0.3, cur ? 0.13 : 0.094, 1);
    });
    day.chog.forEach((c, i) => {
      const cur = ms >= c.start && ms < c.end;
      chogMeshes[i].m.material = chogMat[cur ? c.tone + 'Now' : c.tone];
      if (cur) {
        if (chogLabelName !== c.name) {
          chogLabelName = c.name; chogLabel.material.map.dispose();
          chogLabel.material.map = label([[c.name + ' choghadiya', 46, null, TONE[c.tone]]], 0.08).material.map;
        }
        chogMeshes[i].m.parent.localToWorld(v2.copy(chogMeshes[i].mid).multiplyScalar(0.9)); chogLabel.position.copy(v2);
      }
    });

    // light from the real Sun; labels hang below their bodies
    G.Sun.getWorldPosition(v); sunLight.position.copy(v);
    earthMat.uniforms.sun.value.copy(v).normalize();
    for (const q of VA.PLANETS) if (planetLabels[q]) { G[q].getWorldPosition(v2); planetLabels[q].position.copy(v2); planetLabels[q].position.y -= G[q].userData.r + 0.07; }
    starLabels.forEach(([s, l]) => { s.getWorldPosition(v2); l.position.copy(v2).add(DOWN).add(DOWN); });
    lagna.getWorldPosition(v2); lagnaLabel.position.copy(v2).add(DOWN);
    dhruva.getWorldPosition(v2); dhruvaLabel.position.copy(v2).add(DOWN);

    // the Moon in real sunlight: the far Sun shines along the Earth-Sun line, and its near side faces Earth,
    // so from beside the Earth it shows the true phase and from anywhere else what really lights it
    G.Moon.getWorldPosition(v2);
    G.Moon.userData.body.material.uniforms.light.value.copy(v).normalize();
    G.Moon.userData.body.lookAt(0, 0, 0);

    // eclipse now? solar: the line Sun, Moon, Earth; lunar: Sun, Earth, Moon, and the Moon reddens in the shadow
    const ec = VA.sky.eclipse && VA.sky.eclipse(), inSpan = (s) => s && ms >= s[0] && ms <= s[1];
    const solar = ec && ((ms >= ec.local.start && ms <= ec.local.end) || Math.abs(ms - ec.global.peak) < 2.5 * 3600000);
    const lunar = ec && inSpan(ec.lunar.penumbral);
    G.Moon.userData.body.material.uniforms.blood.value = !lunar ? 0 : inSpan(ec.lunar.total) ? 1 : inSpan(ec.lunar.partial) ? 0.55 : 0.15;
    eclLine.visible = !!(solar || lunar);
    const text = solar ? `Solar eclipse (${ec.global.kind})` : lunar ? `Lunar eclipse (${ec.lunar.kind})` : '';
    if (text !== eclText) {
      eclText = text;
      if (eclLabel) { scene.remove(eclLabel); eclLabel.material.map.dispose(); eclLabel = null; }
      if (text) { eclLabel = label([[text, 54, 'Eczar, Georgia, serif', '#ffd889']], 0.1); scene.add(eclLabel); }
    }
    // the Moon's shadow on the ground, its cone and the grazing rays (real geometry from the ephemeris)
    const shadowOn = !!(ec && Math.abs(ms - ec.global.peak) < 4 * 3600000);
    const sh = shadowOn ? VA.moonShadow(ms) : null, onEarth = sh && sh.gamma < 1.56;
    earthMat.uniforms.shOn.value = onEarth ? 1 : 0;
    cone.visible = sunRays.visible = !!(onEarth || lunar);
    shadowMark.visible = !!onEarth;
    trackMesh.visible = !!onEarth;
    if (onEarth) {
      const D = celDir(sh.axis), O = celDir(sh.off.map((x) => x / Math.max(sh.gamma, 1e-9))).multiplyScalar(sh.gamma);
      earthMat.uniforms.shD.value.copy(D); earthMat.uniforms.shO.value.copy(O);
      const spot = sh.gamma < 1 ? O.clone().addScaledVector(D, -Math.sqrt(1 - sh.gamma * sh.gamma)) : O.clone().normalize();
      spot.multiplyScalar(0.29);
      setCone(v2, spot, SIZE.Moon, 0.29 * 0.56);   // the shadow starts at the Moon
      cone.material.color.set('#000000'); cone.material.opacity = 0.42;
      shadowMark.position.copy(spot).multiplyScalar(1.02);
      // sunlight from the far Sun arrives in parallel along the shadow, grazing the Moon's edge
      const dir = spot.clone().sub(v2).normalize(), side = new Vector3().crossVectors(dir, Y).normalize(), up = new Vector3().crossVectors(side, dir).normalize(), pa = rayGeo2.attributes.position;
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * 2 * Math.PI, ring = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
        const s0 = v2.clone().addScaledVector(dir, -0.5).addScaledVector(ring, SIZE.Moon * 1.3), s1 = spot.clone().addScaledVector(ring, 0.29 * 0.62);
        pa.setXYZ(2 * i, s0.x, s0.y, s0.z); pa.setXYZ(2 * i + 1, s1.x, s1.y, s1.z);
      }
      pa.needsUpdate = true;
      if (trackFor !== ec.global.peak) {   // the path of the shadow's centre, drawn once per eclipse
        trackFor = ec.global.peak;
        const pts = VA.shadowTrack(ec.global.peak).map(({ lat, lon }) => new Vector3(Math.cos(lat * D2R) * Math.cos(lon * D2R), Math.sin(lat * D2R), -Math.cos(lat * D2R) * Math.sin(lon * D2R)).multiplyScalar(0.2915));
        trackMesh.geometry.dispose();
        trackMesh.geometry = pts.length > 1 ? new TubeGeometry(new CatmullRomCurve3(pts), pts.length * 2, 0.0022, 6, false) : new BufferGeometry();
      }
    } else if (lunar) {   // the Earth's shadow reaching out to the Moon, which reddens inside it
      setCone(new Vector3(), v2, 0.29, 0.22);
      cone.material.color.set('#3a0d08'); cone.material.opacity = 0.35;
      const pa = rayGeo2.attributes.position, D = v2.clone().normalize(), side = new Vector3().crossVectors(D, Y).normalize(), up = new Vector3().crossVectors(side, D).normalize();
      for (let i = 0; i < 12; i++) {   // sunlight passing the Earth's edge in parallel, on past the Moon
        const a = i / 12 * 2 * Math.PI, ring = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
        const s0 = D.clone().multiplyScalar(-0.6).addScaledVector(ring, 0.31), s1 = v2.clone().addScaledVector(D, 0.1).addScaledVector(ring, 0.3);
        pa.setXYZ(2 * i, s0.x, s0.y, s0.z); pa.setXYZ(2 * i + 1, s1.x, s1.y, s1.z);
      }
      pa.needsUpdate = true;
    }

    if (eclLine.visible) {
      const pa = eclGeo.attributes.position;
      pa.setXYZ(0, v.x, v.y, v.z);   // from the Sun...
      const far = lunar ? v2.clone().multiplyScalar(1.15) : new Vector3();   // ...to the Earth, or on through it to the Moon
      pa.setXYZ(1, far.x, far.y, far.z); pa.needsUpdate = true;
      eclLabel.position.copy(v2); eclLabel.position.y += 0.16;
    }

    // a chosen planet: rays from Earth to every planet, the angle to each written beside it
    // layers the viewer switched on or off; labels follow their ring and the labels switch
    const on = VA.sky.layers ? VA.sky.layers() : {};
    const show = (k) => on[k] !== false, lab = show('labels');
    for (const k in L) L[k].visible = show(k);
    meridian.visible = show('meridian'); moonPath.visible = show('moon');
    ringLabels.forEach((s) => { s.visible = lab; });
    // a pole on the far side of the globe from the camera keeps its letter hidden
    poleLabels.forEach((s) => { if (lab) s.visible = s.getWorldPosition(vPole).dot(camera.position) > 0; });
    horaLabels.forEach((s) => { s.visible = lab; });
    for (const q in planetLabels) planetLabels[q].visible = lab;
    starLabels.forEach(([, l]) => { l.visible = lab && show('zodiac'); });
    lagnaLabel.visible = lab && show('zodiac'); dhruvaLabel.visible = lab && show('equator');
    chogLabel.visible = lab && show('chog'); if (pinLabel) pinLabel.visible = lab && show('horizon');
    const sel = VA.sky.selected();
    if (!!sel !== hadSel) { hadSel = !!sel; fit(); }
    orbitMesh.visible = nextMesh.visible = !!sel;
    if (sel && (sel !== orbitFor || (Math.abs(ms - orbitAt) > PERIOD[sel] * 4320000 && el - pathReal > 0.5))) { pathReal = el; buildOrbit(sel, ms); buildNext(sel, ms); }
    else if (sel && Math.abs(ms - nextAt) > NEAR[sel] * 2160000 && el - pathReal > 0.25) { pathReal = el; buildNext(sel, ms); }
    selGlow.visible = rays.visible = selRay.visible = !!sel;
    const v3 = new Vector3();
    if (sel) {
      G[sel].getWorldPosition(v2);
      selGlow.position.copy(v2); selGlow.scale.setScalar(SIZE[sel] * 6 * (1 + 0.12 * Math.sin(el * 3)));
      selGeo.attributes.position.setXYZ(1, v2.x, v2.y, v2.z); selGeo.attributes.position.needsUpdate = true;
      const pa = rayGeo.attributes.position, fresh = el - lastAngles > 0.25;
      if (fresh) lastAngles = el;
      let i = 0;
      for (const q of VA.PLANETS) {
        if (q === sel) { if (angleLabels[q]) angleLabels[q].visible = false; continue; }
        G[q].getWorldPosition(v3);
        pa.setXYZ(i++, 0, 0, 0); pa.setXYZ(i++, v3.x, v3.y, v3.z);
        const deg = Math.round(v2.angleTo(v3) / D2R) + '°';
        let l = angleLabels[q];
        if (fresh && (!l || l.userData.text !== deg)) {
          if (l) { scene.remove(l); l.material.map.dispose(); l.material.dispose(); }
          l = angleLabels[q] = label([[deg, 60, 'Eczar, Georgia, serif', '#ffb39f']], 0.085); l.userData.text = deg; scene.add(l);
        }
        if (l) { l.visible = true; l.position.copy(v3); l.position.y += SIZE[q] + 0.07; }
      }
      pa.needsUpdate = true;
    } else for (const q in angleLabels) angleLabels[q].visible = false;

    // the vipala ring ticks every 0.4 s: one pala (24 s) per lap
    const since = ms - day.sunrise, vip = Math.floor((since % 24000) / 400), frac = (since % 400) / 400;
    beads.visible = spark.visible = speed === 1;   // inside the vipala layer
    if (vip !== lastVip) {
      lastVip = vip;
      const c = new Color();
      for (let i = 0; i < 60; i++) beads.setColorAt(i, i === vip ? c.set(SINDOOR).multiplyScalar(3) : i < vip ? c.set('#2a3566').lerp(new Color(BRASS), 0.35 + 0.65 * (i / Math.max(vip, 1))) : c.set('#1c2550'));
      beads.instanceColor.needsUpdate = true;
    }
    const a = (90 + vip * 6) * D2R;
    spark.position.set(Math.sin(a) * RIM, 0.002, -Math.cos(a) * RIM);
    spark.scale.setScalar(0.1 + 0.16 * (1 - frac) * (1 - frac));

    // each body turns at its real rate on the shown clock: frozen when paused, true speed live, faster or
    // backward with the slider (the Moon keeps one face to Earth; Rahu and Ketu are points and do not turn)
    for (const q in SPIN) G[q].userData.body.rotation.y = ((ms / 86400000 / SPIN[q]) % 1) * 2 * Math.PI;
    if (speed) glowT += dt;   // the Sun's rays wheel and pulse only while time runs
    G.Sun.userData.rays.material.rotation = glowT * 0.08;
    G.Sun.userData.rays.scale.setScalar(0.62 + Math.sin(glowT * 1.7) * 0.04);
    scene.userData.stars.uniforms.time.value = el;

    if (intro < 1) {   // the one entrance: a 4-second glide in from deep space, on the real clock
      introStart ??= performance.now();
      intro = Math.min(1, (performance.now() - introStart) / 4000);
      const k = 1 - Math.pow(1 - intro, 3);
      camera.position.copy(HOME).multiplyScalar(3.2 - 2.2 * k);
    }
    controls.autoRotate = autoTurn && speed !== 0;   // a paused sky holds still
    controls.update(dt);
    renderer.render(scene, camera);
  }

  const fit = () => {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h); camera.aspect = w / h;
    // centred; on wide screens a little to the left while a planet card is open on the right
    const shift = w > 900 && VA.sky.selected() ? w * 0.12 : 0;
    if (shift) camera.setViewOffset(w, h, shift, 0, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(fit).observe(container); fit();
  // draw only while the sphere is on screen
  new IntersectionObserver(([e]) => renderer.setAnimationLoop(e.isIntersecting ? frame : null)).observe(container);
}

/* Start the sphere. A browser can refuse a drawing context for a moment (too many open, a graphics
 * reset), so one quiet retry comes first; after that the reason shows, with a button to try again. */
const start = (retry = true) => {
  const box = document.getElementById('cosmos');
  box.innerHTML = '';
  try { build(box); } catch (e) {
    console.error(e);
    box.innerHTML = '';
    if (retry) { setTimeout(() => start(false), 1000); return; }
    const why = String(e && e.message || e).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    box.innerHTML = `<div class="cosmos-fail"><p>The 3D view could not start. The panchang below still runs.</p>
      <p class="hint">${why}</p><button type="button">Try again</button></div>`;
    box.querySelector('button').onclick = () => start(false);
  }
};
// the engraving uses the web fonts, so wait for them
if (typeof document !== 'undefined') document.fonts.ready.then(start);
