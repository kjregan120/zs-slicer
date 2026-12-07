// Zero Sparse Slicer: STL in, G-code out, all in the browser.
// Plain JavaScript modules. Libraries live in ./lib (three.js and Polyslice, both MIT).
import * as THREE from 'three';
import { STLLoader } from 'three/addons/STLLoader.js';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import Polyslice from './lib/polyslice.js';

// Polyslice looks up three.js on window.THREE in the browser.
window.THREE = THREE;

const $ = (id) => document.getElementById(id);
const MAX_MB = 50;
const STORE = 'zs-slicer-settings-v1';

// ---------- presets ----------
// Skip resin printers: they don't use G-code.
const PRINTERS = ['Ender3', 'Ender3V2', 'Ender3Pro', 'Ender3S1', 'Ender5', 'Ender6', 'CR10', 'CR10S5', 'CR6SE',
  'CrealityK1', 'CrealityK1Max', 'PrusaI3MK3S', 'PrusaMK4', 'PrusaMini', 'PrusaXL', 'BambuLabA1', 'BambuLabA1Mini',
  'BambuLabP1P', 'BambuLabX1Carbon', 'AnycubicI3Mega', 'AnycubicKobra', 'AnycubicVyper', 'ElegooNeptune3',
  'ElegooNeptune3Pro', 'ElegooNeptune4', 'ElegooNeptune4Pro', 'ArtillerySidewinderX1', 'ArtillerySidewinderX2',
  'ArtilleryGenius', 'SovolSV06', 'SovolSV06Plus', 'Voron24', 'KingroonKP3S', 'AnkerMakeM5', 'QidiXPlus',
  'FlashForgeCreatorPro', 'FlashforgeAdventurer3', 'MonopriceSelectMiniV2', 'LulzBotMini2', 'LulzBotTAZ6',
  'UltimakerS5', 'Raise3DPro2', 'MakerbotReplicatorPlus'];
const PRINTER_NAMES = { Ender5: 'Creality Ender 5 / 5 Pro', Voron24: 'Voron 2.4', PrusaI3MK3S: 'Prusa i3 MK3S',
  CR10S5: 'CR-10 S5', CR10: 'CR-10', CR6SE: 'CR-6 SE', BambuLabX1Carbon: 'Bambu Lab X1 Carbon' };
const FILAMENTS = ['GenericPLA', 'GenericPETG', 'GenericABS', 'GenericASA', 'GenericTPU', 'GenericNylon'];

const DEFAULTS = { // matches a known-good Ender 5 Pro PLA profile
  printer: 'Ender5', filament: 'GenericPLA', nozzleTemp: 205, bedTemp: 60, layerHeight: '0.2', walls: '3',
  infill: 15, pattern: 'grid', adhesion: 'skirt', supports: false, perimeterSpeed: 30, infillSpeed: 60,
  travelSpeed: 150, retraction: 4, fan: 100, skin: 0.8,
};
const FIELDS = Object.keys(DEFAULTS);

const label = (key) => PRINTER_NAMES[key] || key.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/([0-9])([A-Z])/g, '$1 $2');
for (const p of PRINTERS) $('printer').add(new Option(label(p), p));
for (const f of FILAMENTS) $('filament').add(new Option(f.replace('Generic', 'Generic '), f));

// ---------- settings ----------
function readSettings() {
  const s = {};
  for (const k of FIELDS) {
    const el = $(k);
    s[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value;
  }
  return s;
}
function writeSettings(s) {
  for (const k of FIELDS) {
    const el = $(k);
    if (el.type === 'checkbox') el.checked = !!s[k]; else el.value = s[k];
  }
}
function loadSettings() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { saved = {}; }
  const s = { ...DEFAULTS };
  for (const k of FIELDS) if (k in saved && typeof saved[k] === typeof DEFAULTS[k]) s[k] = saved[k];
  if (!PRINTERS.includes(s.printer)) s.printer = DEFAULTS.printer;
  if (!FILAMENTS.includes(s.filament)) s.filament = DEFAULTS.filament;
  writeSettings(s);
}
function saveSettings() {
  try { localStorage.setItem(STORE, JSON.stringify(readSettings())); } catch { /* private mode */ }
}
loadSettings();

// Picking a filament fills in its temperatures and fan.
$('filament').addEventListener('change', () => {
  const f = new Polyslice.Filament($('filament').value);
  $('nozzleTemp').value = f.getNozzleTemperature();
  $('bedTemp').value = f.getBedTemperature();
  $('fan').value = f.getFan();
});
$('resetSettings').addEventListener('click', () => { writeSettings(DEFAULTS); onSettingsChanged(); });
for (const k of FIELDS) $(k).addEventListener('change', onSettingsChanged);

function onSettingsChanged() {
  saveSettings();
  setPlate();
  clearToolpaths();
  checkFit();
}

// Number limits keep obviously unsafe values out of the G-code.
const LIMITS = { nozzleTemp: [170, 260], bedTemp: [0, 110], infill: [0, 100], perimeterSpeed: [10, 150],
  infillSpeed: [10, 200], travelSpeed: [50, 300], retraction: [0, 8], fan: [0, 100], skin: [0.4, 3] };
function validate(s) {
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) {
    if (!Number.isFinite(s[k]) || s[k] < lo || s[k] > hi) {
      return `${$(k).parentElement.firstChild.textContent.trim()} must be between ${lo} and ${hi}.`;
    }
  }
  return '';
}

// ---------- 3D scene (Z is up, like the printer) ----------
const view = $('view');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
view.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0f1218);
const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 5000);
camera.up.set(0, 0, 1);
camera.position.set(-180, -260, 240);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(-150, -200, 400);
scene.add(sun);

const plateGroup = new THREE.Group();
scene.add(plateGroup);
let plate = { x: 220, y: 220, z: 300 };

function setPlate() {
  const p = new Polyslice.Printer($('printer').value);
  plate = { x: p.getSizeX(), y: p.getSizeY(), z: p.getSizeZ() };
  plateGroup.clear();
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(plate.x, plate.y),
    new THREE.MeshStandardMaterial({ color: 0x1d232e, roughness: 0.9 }));
  bed.position.z = -0.05;
  plateGroup.add(bed);
  const step = 10;
  const pts = [];
  for (let x = -plate.x / 2; x <= plate.x / 2 + 0.01; x += step) pts.push(x, -plate.y / 2, 0, x, plate.y / 2, 0);
  for (let y = -plate.y / 2; y <= plate.y / 2 + 0.01; y += step) pts.push(-plate.x / 2, y, 0, plate.x / 2, y, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  plateGroup.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x2c3442 })));
  const box = new THREE.Box3Helper(new THREE.Box3(new THREE.Vector3(-plate.x / 2, -plate.y / 2, 0),
    new THREE.Vector3(plate.x / 2, plate.y / 2, plate.z)), 0x2a303c);
  plateGroup.add(box);
}
setPlate();

function resize() {
  const w = view.clientWidth, h = view.clientHeight;
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = w + 'px';
  renderer.domElement.style.height = h + 'px';
  camera.aspect = w / Math.max(h, 1);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(view);
resize();
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });

// ---------- model ----------
let model = null;        // THREE.Mesh on the plate
let original = null;     // geometry as loaded, for Reset
let fileBase = 'model';

const modelMat = new THREE.MeshStandardMaterial({ color: 0xff8a3d, roughness: 0.55, metalness: 0.05,
  transparent: true, opacity: 1 });

function placeOnPlate(geom) {
  geom.computeBoundingBox();
  const b = geom.boundingBox;
  geom.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -b.min.z);
  geom.computeBoundingBox();
  geom.computeVertexNormals();
}

function showModel(geom) {
  if (model) { scene.remove(model); model.geometry.dispose(); }
  placeOnPlate(geom);
  model = new THREE.Mesh(geom, modelMat);
  model.visible = $('showModel').checked;
  scene.add(model);
  clearToolpaths();
  checkFit();
}

function checkFit() {
  if (!model) return true;
  const s = model.geometry.boundingBox.getSize(new THREE.Vector3());
  const tris = model.geometry.attributes.position.count / 3;
  const fits = s.x <= plate.x - 4 && s.y <= plate.y - 4 && s.z <= plate.z;
  $('modelInfo').hidden = false;
  $('modelInfo').innerHTML = `<b>${esc(fileBase)}.stl</b><br>${s.x.toFixed(1)} × ${s.y.toFixed(1)} × ${s.z.toFixed(1)} mm · ${tris.toLocaleString()} triangles` +
    (fits ? '' : `<br><span class="bad">Too big for this printer (${plate.x} × ${plate.y} × ${plate.z} mm). Turn it or pick another printer.</span>`);
  $('slice').disabled = !fits;
  return fits;
}

function frame() {
  const r = model ? model.geometry.boundingBox.getSize(new THREE.Vector3()).length() : Math.max(plate.x, plate.y);
  const d = Math.max(r * 1.6, 120);
  const h = model ? model.geometry.boundingBox.max.z / 2 : 0;
  controls.target.set(0, 0, h);
  camera.position.set(-d * 0.55, -d * 0.85, h + d * 0.7);
  controls.update();
}

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function loadFile(file) {
  if (!file) return;
  if (!/\.stl$/i.test(file.name)) return setStatus('That isn\'t an .stl file.', 'err');
  if (file.size > MAX_MB * 1024 * 1024) return setStatus(`That file is over ${MAX_MB} MB.`, 'err');
  setStatus('Reading the model…');
  try {
    const geom = new STLLoader().parse(await file.arrayBuffer());
    if (!geom.attributes.position || geom.attributes.position.count < 3) throw new Error('no triangles');
    fileBase = file.name.replace(/\.stl$/i, '').replace(/[^\w.-]+/g, '_').slice(0, 80) || 'model';
    original = geom.clone();
    showModel(geom);
    frame();
    $('tools').hidden = false;
    setStatus('Ready. Check the settings, then press Slice.');
  } catch (e) {
    console.error(e);
    setStatus('Couldn\'t read that STL. Is it a valid file?', 'err');
  }
}

$('file').addEventListener('change', (e) => loadFile(e.target.files[0]));
const drop = $('drop');
['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (e) => loadFile(e.dataTransfer.files[0]));
// Also accept a drop anywhere on the 3D view.
view.addEventListener('dragover', (e) => e.preventDefault());
view.addEventListener('drop', (e) => { e.preventDefault(); loadFile(e.dataTransfer.files[0]); });

$('tools').addEventListener('click', (e) => {
  const r = e.target.dataset.rot;
  if (!r || !model) return;
  const g = r === 'reset' ? original.clone() : model.geometry.clone();
  if (r === 'x') g.rotateX(Math.PI / 2);
  if (r === 'y') g.rotateY(Math.PI / 2);
  showModel(g);
  frame();
});

$('showModel').addEventListener('change', () => { if (model) model.visible = $('showModel').checked; });

// ---------- slicing ----------
let gcode = '';

function setStatus(msg, cls = '') {
  $('status').textContent = msg;
  $('status').className = 'status ' + cls;
}

$('slice').addEventListener('click', async () => {
  if (!model || !checkFit()) return;
  const s = readSettings();
  const bad = validate(s);
  if (bad) return setStatus(bad, 'err');
  saveSettings();
  $('slice').disabled = true;
  $('result').hidden = true;
  clearToolpaths();
  setStatus('Slicing… this can take a little while for big models.');
  // Let the page draw the message before the slicer takes over.
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
  const t0 = performance.now();
  try {
    const printer = new Polyslice.Printer(s.printer);
    const nozzle = printer.getNozzle(0).diameter;
    const slicer = new Polyslice.Polyslice({
      printer,
      filament: new Polyslice.Filament(s.filament),
      nozzleTemperature: s.nozzleTemp,
      bedTemperature: s.bedTemp,
      fanSpeed: s.fan,
      layerHeight: Number(s.layerHeight),
      shellWallThickness: Number(s.walls) * nozzle,
      shellSkinThickness: s.skin,
      infillDensity: s.infill,
      infillPattern: s.pattern,
      perimeterSpeed: s.perimeterSpeed,
      infillSpeed: s.infillSpeed,
      travelSpeed: s.travelSpeed,
      retractionDistance: s.retraction,
      supportEnabled: s.supports,
      adhesionEnabled: s.adhesion !== 'none',
      adhesionType: s.adhesion === 'none' ? 'skirt' : s.adhesion,
      skirtType: 'shape',   // follows the part outline; a circle can run off the bed
      skirtLineCount: 1,
      verbose: true,
      progressCallback: null,
    });
    // Slice a copy so the preview model stays untouched.
    const mesh = new THREE.Mesh(model.geometry.clone(), new THREE.MeshBasicMaterial());
    mesh.updateMatrixWorld(true);
    gcode = slicer.slice(mesh);
    if (!gcode || !/G1 .*E/.test(gcode)) throw new Error('The slicer produced no print moves.');
    const off = offBed(gcode);
    if (off) {
      drawToolpaths(gcode);
      gcode = '';
      setStatus(`Not safe to print: ${off} Try no bed adhesion, or turn the model.`, 'err');
      return;
    }
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    const paths = drawToolpaths(gcode);
    showStats(gcode, paths.layers);
    setStatus(`Done in ${secs} s. Scrub the layer slider to check it.`, 'ok');
    $('result').hidden = false;
  } catch (e) {
    console.error(e);
    gcode = '';
    setStatus('Slicing failed: ' + (e && e.message ? e.message : e), 'err');
  } finally {
    $('slice').disabled = !checkFit();
  }
});

// Safety check: every move must stay on the bed and under the height limit.
function offBed(text) {
  let x = 0, y = 0, z = 0, rel = false;
  for (const raw of text.split('\n')) {
    const l = raw.split(';')[0].trim();
    if (l.startsWith('G91')) { rel = true; continue; }
    if (l.startsWith('G90')) { rel = false; continue; }
    if (!/^G[01]\s/.test(l)) continue;
    for (const w of l.split(/\s+/).slice(1)) {
      const v = Number(w.slice(1));
      if (!Number.isFinite(v)) continue;
      if (w[0] === 'X') x = rel ? x + v : v;
      if (w[0] === 'Y') y = rel ? y + v : v;
      if (w[0] === 'Z') z = rel ? z + v : v;
    }
    if (rel) continue; // relative moves are the slicer's own end-of-print park moves
    if (x < 0 || y < 0 || x > plate.x || y > plate.y) return `a move goes off the bed (X${x} Y${y}).`;
    if (z > plate.z) return `a move goes above the printer's height (Z${z}).`;
  }
  return '';
}

function showStats(text, layers) {
  const head = text.slice(0, 6000);
  const pick = (re) => { const m = head.match(re); return m ? m[1].trim() : ''; };
  const rows = [
    ['Layers', pick(/; Total Layers: *(.+)/) || String(layers)],
    ['Print time', pick(/; Estimated Print Time: *(.+)/)],
    ['Filament', pick(/; Filament Length: *(.+)/)],
    ['Weight', pick(/; Material Weight: *(.+)/)],
    ['File size', (text.length / 1024 / 1024).toFixed(2) + ' MB'],
  ].filter((r) => r[1]);
  $('stats').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
}

$('download').addEventListener('click', () => {
  if (!gcode) return;
  const url = URL.createObjectURL(new Blob([gcode], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileBase}.gcode`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
});

// ---------- toolpath preview ----------
const TYPE_COLORS = {
  'WALL-OUTER': 0xff8a3d, 'WALL-INNER': 0xffc38f, SKIN: 0x5fb3ff, FILL: 0x7fd18b, SUPPORT: 0xc792ea,
  SKIRT: 0x9aa3b2, BRIM: 0x9aa3b2, RAFT: 0x9aa3b2, OTHER: 0xd0d4dc,
};
const TYPE_NAMES = { 'WALL-OUTER': 'Outer wall', 'WALL-INNER': 'Inner wall', SKIN: 'Top/bottom', FILL: 'Infill',
  SUPPORT: 'Support', SKIRT: 'Skirt/brim/raft' };
let paths = null;     // THREE.LineSegments
let layerEnds = [];   // vertex count at the end of each layer

function clearToolpaths() {
  if (paths) { scene.remove(paths); paths.geometry.dispose(); paths = null; }
  layerEnds = [];
  gcode = '';
  $('result').hidden = true;
  $('layersBox').hidden = true;
  $('legend').hidden = true;
  $('showPaths').disabled = true;
  modelMat.opacity = 1;
  if (model) setStatus('Ready. Press Slice to make G-code.');
}

function drawToolpaths(text) {
  const pos = [], col = [];
  const used = new Set();
  let x = 0, y = 0, z = 0, e = 0, relE = false, relXYZ = false;
  let type = 'OTHER', layerZ = null;
  const c = new THREE.Color();
  const lines = text.split('\n');
  for (let raw of lines) {
    const semi = raw.indexOf(';');
    if (semi >= 0) {
      const m = raw.slice(semi).match(/^; ?TYPE: ?([A-Z-]+)/);
      if (m) type = TYPE_COLORS[m[1]] ? m[1] : 'OTHER';
      raw = raw.slice(0, semi);
    }
    raw = raw.trim();
    if (!raw) continue;
    const cmd = raw.split(/\s+/)[0].toUpperCase();
    if (cmd === 'M82') { relE = false; continue; }
    if (cmd === 'M83') { relE = true; continue; }
    if (cmd === 'G90') { relXYZ = false; relE = false; continue; }
    if (cmd === 'G91') { relXYZ = true; relE = true; continue; }
    if (cmd === 'G92') { const m = raw.match(/E(-?[\d.]+)/i); if (m) e = Number(m[1]); continue; }
    if (cmd !== 'G0' && cmd !== 'G1') continue;
    let nx = x, ny = y, nz = z, ne = e, hasE = false;
    for (const w of raw.split(/\s+/).slice(1)) {
      const k = w[0].toUpperCase(), v = Number(w.slice(1));
      if (!Number.isFinite(v)) continue;
      if (k === 'X') nx = relXYZ ? x + v : v;
      else if (k === 'Y') ny = relXYZ ? y + v : v;
      else if (k === 'Z') nz = relXYZ ? z + v : v;
      else if (k === 'E') { ne = relE ? e + v : v; hasE = true; }
    }
    const extruding = cmd === 'G1' && hasE && ne > e + 1e-6 && (nx !== x || ny !== y);
    if (extruding) {
      if (layerZ === null || nz > layerZ + 1e-4) {
        if (layerZ !== null) layerEnds.push(pos.length / 3);
        layerZ = nz;
      }
      pos.push(x - plate.x / 2, y - plate.y / 2, z, nx - plate.x / 2, ny - plate.y / 2, nz);
      c.setHex(TYPE_COLORS[type]);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      used.add(type);
    }
    x = nx; y = ny; z = nz; e = ne;
  }
  layerEnds.push(pos.length / 3);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  paths = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true }));
  paths.visible = $('showPaths').checked;
  scene.add(paths);

  // Fade the solid model so the paths show through.
  modelMat.opacity = 0.12;
  $('showPaths').disabled = false;
  const n = layerEnds.length;
  $('layer').max = n;
  $('layer').value = n;
  $('layerNum').textContent = `${n} / ${n}`;
  $('layersBox').hidden = false;
  const seen = new Set();
  $('legend').innerHTML = [...used].map((t) => (t === 'BRIM' || t === 'RAFT') ? 'SKIRT' : t)
    .filter((t) => TYPE_NAMES[t] && !seen.has(t) && seen.add(t))
    .map((t) => `<span><i style="background:#${TYPE_COLORS[t].toString(16).padStart(6, '0')}"></i>${TYPE_NAMES[t]}</span>`).join('');
  $('legend').hidden = !$('legend').innerHTML;
  return { layers: n };
}

$('layer').addEventListener('input', () => {
  if (!paths) return;
  const n = Number($('layer').value);
  paths.geometry.setDrawRange(0, layerEnds[n - 1]);
  $('layerNum').textContent = `${n} / ${layerEnds.length}`;
});
$('showPaths').addEventListener('change', () => { if (paths) paths.visible = $('showPaths').checked; });

frame();
