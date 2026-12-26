#!/usr/bin/env node
// Builds a .usdz from a scene file, validates it and renders a preview picture.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { requireTools, runTool } from './check-tools.mjs';
import * as geometry from './geometry.mjs';
import * as interact from './interact.mjs';
import { color, image, mix, normalMap, pack, png, readPng, Scene, texture } from './usdz.mjs';

const HELP = `Usage: node build.mjs <scene.mjs> [-o out.usdz] [--preview out.png] [--parts] [--view az,el[,zoom][,@Part]]... [--times 0,0.5,1,1.5] [--after <interaction>] [--width 1400]

The scene file exports a function that gets the toolkit and returns a Scene.
--preview  where the picture goes (default: next to the .usdz, as <name>.preview.png)
--view     replaces the four standard views; repeat it for several in one picture. Azimuth and elevation in
           degrees, zoom (1 = whole object), and what to look at: a part, or fractions of the bounding box,
           e.g. --view -10,13 --view 30,20,@Lens --view 30,20,3,0.5,0.9,0.5. A part without a zoom fills the picture
--parts    lists every part with its position and triangles
--times    shows these seconds of the animation, seen from the first --view (default 30,15)
--after    shows the object after an interaction: --after "Open", or --after "Open:1" after its first step
--no-preview  only build and validate`;

// parseArgs takes the value of "--view -40,35" for an option; "--view=-40,35" is clear to it
const argv = process.argv.slice(2).reduce((all, a) => /^-\d/.test(a) && all.at(-1) === '--view' ? [...all.slice(0, -1), `--view=${a}`] : [...all, a], []);
let args;
try {
  args = parseArgs({ args: argv, allowPositionals: true, options: { output: { type: 'string', short: 'o' }, preview: { type: 'string' }, 'no-preview': { type: 'boolean' }, parts: { type: 'boolean' }, view: { type: 'string', multiple: true }, times: { type: 'string' }, after: { type: 'string' }, width: { type: 'string', default: '1400' }, help: { type: 'boolean', short: 'h' } } });
} catch (e) { console.error(`${e.message}\n\n${HELP}`); process.exit(2); }
const { values: opt, positionals: [sceneFile] } = args;
if (opt.help || !sceneFile) { console.log(HELP); process.exit(opt.help ? 0 : 2); }
const numbers = (s, name) => { const v = s.split(',').map(Number); if (v.some((x) => !Number.isFinite(x))) { console.error(`--${name}: use numbers separated by commas`); process.exit(2); } return v; };
const times = opt.times && numbers(opt.times, 'times');
let shots = opt.view?.map((v) => {
  const [, plain, part] = /^([^@]*?),?(?:@(.+))?$/.exec(v), [az, el = 15, zoom = part ? null : 1, ...focus] = numbers(plain, 'view');
  if (![0, 3].includes(focus.length) || (zoom !== null && !(zoom > 0))) { console.error('--view: use az,el or az,el,zoom or az,el,@Part or az,el,zoom,x,y,z'); process.exit(2); }
  return { az, el, zoom, part, focus: focus.length ? focus : [0.5, 0.5, 0.5], time: 0 };
}) ?? [[-8, 13, 'front'], [40, 20, 'front right'], [215, 20, 'back left'], [0, 72, 'from above']].map(([az, el, label]) => ({ az, el, label, zoom: 1, focus: [0.5, 0.5, 0.5], time: 0 }));
if (times) shots = times.map((time) => ({ ...(opt.view ? shots[0] : { ...shots[1], az: 30, el: 15, label: undefined }), time }));
if (!(Number(opt.width) >= 100)) { console.error('--width: use a number of pixels'); process.exit(2); }

requireTools();

const out = resolve(opt.output ?? sceneFile.slice(0, -extname(sceneFile).length) + '.usdz');
if (extname(out) !== '.usdz') { console.error('The output file must end in .usdz'); process.exit(2); }
if (opt.preview !== undefined && extname(opt.preview).toLowerCase() !== '.png') { console.error('The preview file must end in .png'); process.exit(2); }

const { checkInteraction, describe, eachAction, writeBehavior, ...toolkit } = interact;
const make = (await import(pathToFileURL(resolve(sceneFile)).href)).default;
if (typeof make !== 'function') { console.error('The scene file must have: export default (toolkit) => { ...; return scene; }'); process.exit(2); }
const scene = await make({ ...geometry, ...toolkit, Scene, color, mix, texture, normalMap, image });
if (!(scene instanceof Scene)) { console.error('The scene function must return the Scene'); process.exit(2); }

const { files, report } = scene.build();
const shown = pictured();
mkdirSync(dirname(out), { recursive: true });
toBinary(files);
writeFileSync(out, pack(files));

const cm = (v) => (v * 100).toFixed(1);
console.log(`${out}  ${(statSync(out).size / 1e6).toFixed(2)} MB`);
console.log(`Size: ${report.size.map(cm).join(' x ')} cm (width x height x depth), ${report.triangles} triangles, ${report.materials} materials${report.duration ? `, ${report.duration} s animation` : ''}`);
if (opt.parts) console.log('Parts (cm, x y z from .. to):');
if (opt.parts) for (const p of report.parts) console.log(`  ${p.name}: ${p.min.map(cm).join(' ')} .. ${p.max.map(cm).join(' ')}  ${p.triangles} tris`);
if (report.interactions.length) console.log(`Interactions:\n${report.interactions.map((i) => `  ${i}`).join('\n')}`);
for (const w of report.warnings) console.log(`WARNING ${w}`);

const verdict = runTool('usdchecker', ['--arkit', out]);
console.log(verdict.ok ? 'usdchecker --arkit: passed' : `usdchecker --arkit: FAILED\n${verdict.output}`);
if (!opt['no-preview']) preview();
if (!verdict.ok) process.exitCode = 1;

/** What the preview shows if that is not simply the file: parts are hidden at first, or it is the state after an interaction. */
function pictured() {
  if (opt['no-preview'] || (opt.after === undefined && !/^\s*def Preliminary_Trigger/m.test(files[0].bytes.toString()))) return null;
  const [, name, steps] = opt.after === undefined ? [] : /^(.*?)(?::(\d+))?$/.exec(opt.after);
  try { scene.settle(name, steps && Number(steps)); return scene.build({ placed: report.placed }); }
  catch (e) { console.error(`--after: ${e.message}`); process.exit(2); }
  finally { scene.unsettle(); }
}

/** Text is easy to write, binary is a quarter of the size and opens faster. */
function toBinary(files) {
  const dir = mkdtempSync(join(tmpdir(), 'vision-object-')), text = join(dir, 'model.usda'), binary = join(dir, 'model.usdc');
  try {
    writeFileSync(text, files[0].bytes);
    const r = runTool('usdcat', [text, '-o', binary]);
    if (!r.ok) throw new Error(`usdcat could not read the scene:\n${r.output}`);
    files[0] = { name: 'model.usdc', bytes: readFileSync(binary) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/**
 * usdrecord has a lamp at the camera. It glares on glossy flat faces seen head-on, so the standard views are at
 * least 12 degrees off every axis. (--disableCameraLight is no way out: on macOS 27 it does the opposite.)
 *
 * Every view is one frame of a small stage around the finished file; the frames are then tiled into one picture. */
function preview() {
  const picture = resolve(opt.preview ?? out.replace(/\.usdz$/, '.preview.png')), dir = mkdtempSync(join(tmpdir(), 'vision-object-'));
  try {
    let object = out;
    if (shown) { object = join(dir, 'state.usdz'); toBinary(shown.files); writeFileSync(object, pack(shown.files)); }
    const { min, size } = times ? report.swept : shown?.report ?? report, fps = scene.fps, n = (v) => Number(v.toFixed(6));
    const extent = ([az, el], size) => { // half width and height of a box as seen from there
      const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => geometry.rotate(geometry.rotate(size.map((s, i) => (c >> i & 1 ? s : -s) / 2), [0, -az, 0]), [el, 0, 0]));
      return [0, 1].map((k) => Math.max(...corners.map((p) => p[k])));
    };
    for (const s of shots) if (s.part) {
      const found = (shown?.report ?? report).parts.filter((p) => p.name.toLowerCase().includes(s.part.toLowerCase()));
      if (!found.length) { console.log(`preview: FAILED, no part is called ${s.part}. Parts: ${report.parts.map((p) => p.name).join(', ')}`); process.exitCode = 1; return; }
      const b = geometry.bounds(found.flatMap((p) => [...p.min, ...p.max]));
      s.target = b.center;
      if (s.zoom === null) { const [a, c] = [extent([s.az, s.el], size), extent([s.az, s.el], b.size)]; s.zoom = Math.max(1.01, n(Math.min(a[0] / c[0], a[1] / c[1]) * 0.8)); }
    }
    const whole = shots.filter((s) => s.zoom === 1), sizes = (whole.length ? whole : shots).map((s) => extent([s.az, s.el], size));
    const half = [0, 1].map((k) => Math.max(...sizes.map((e) => e[k])) * 1.08), aspect = geometry.clamp(half[0] / half[1], 0.6, 1.8);
    const spanX = 2 * Math.max(half[0], half[1] * aspect), spanY = spanX / aspect;
    // as few columns as fill a roughly square picture
    const columns = [1, 2, 3, 4].filter((c) => c <= shots.length).sort((a, b) => ratio(a) - ratio(b))[0];
    function ratio(c) { return Math.abs(Math.log(c * aspect / Math.ceil(shots.length / c))) + (c * Math.ceil(shots.length / c) - shots.length) * 0.3; }
    const width = Math.floor(Number(opt.width) / columns), deep = Math.hypot(...size) * 1.2 * Math.max(...shots.map((s) => s.zoom)), far = deep * 4;
    writeFileSync(join(dir, 'studio.png'), studio());
    const copies = shots.map(({ az, el, zoom, focus, time, target: aim }, i) => {
      const target = aim ?? min.map((v, k) => v + size[k] * focus[k]);
      return `def Xform "V${i}"
{
    token visibility.timeSamples = { ${shots.map((_, k) => `${k}: "${k === i ? 'inherited' : 'invisible'}"`).join(', ')} }
    float3 xformOp:scale = (${zoom}, ${zoom}, ${zoom})
    float xformOp:rotateX = ${el}
    float xformOp:rotateY = ${-az}
    double3 xformOp:translate = (${target.map((v) => n(-v)).join(', ')})
    uniform token[] xformOpOrder = ["xformOp:scale", "xformOp:rotateX", "xformOp:rotateY", "xformOp:translate"]
    def Xform "Object" (prepend references = @${object}@ (offset = ${n(i - time * fps)}))
    {
    }
}`;
    });
    const plane = spanX * 2;
    writeFileSync(join(dir, 'stage.usda'), `#usda 1.0
(
    metersPerUnit = 1
    upAxis = "Y"
    timeCodesPerSecond = ${fps}
    startTimeCode = 0
    endTimeCode = ${shots.length - 1}
)
${copies.join('\n')}
def Mesh "Backdrop" (prepend apiSchemas = ["MaterialBindingAPI"])
{
    int[] faceVertexCounts = [4]
    int[] faceVertexIndices = [0, 1, 2, 3]
    point3f[] points = [(${-plane}, ${-plane}, ${-deep}), (${plane}, ${-plane}, ${-deep}), (${plane}, ${plane}, ${-deep}), (${-plane}, ${plane}, ${-deep})]
    rel material:binding = </BackdropColor>
}
def Material "BackdropColor"
{
    token outputs:surface.connect = </BackdropColor/S.outputs:surface>
    def Shader "S"
    {
        uniform token info:id = "UsdPreviewSurface"
        color3f inputs:diffuseColor = (0, 0, 0)
        color3f inputs:emissiveColor = (0.36, 0.38, 0.41)
        float inputs:roughness = 1
        color3f inputs:specularColor = (0, 0, 0)
        int inputs:useSpecularWorkflow = 1
        token outputs:surface
    }
}
def DomeLight "Studio"
{
    float inputs:intensity = 1
    asset inputs:texture:file = @${join(dir, 'studio.png')}@
    token inputs:texture:format = "latlong"
}
def DistantLight "Key"
{
    float inputs:intensity = 1.2
    float inputs:angle = 2
    float3 xformOp:rotateXYZ = (-42, 35, 0)
    uniform token[] xformOpOrder = ["xformOp:rotateXYZ"]
}
def Camera "Cam"
{
    token projection = "orthographic"
    float horizontalAperture = ${spanX * 10}
    float verticalAperture = ${spanY * 10}
    float2 clippingRange = (${n(deep * 0.1)}, ${n(far * 2)})
    double3 xformOp:translate = (0, 0, ${far})
    uniform token[] xformOpOrder = ["xformOp:translate"]
}
`);
    const shot = runTool('usdrecord', ['--camera', 'Cam', '--imageWidth', String(width), '--complexity', 'high', '--frames', `0:${shots.length - 1}`, join(dir, 'stage.usda'), join(dir, 'shot.#.png')]);
    let tiles;
    try { tiles = shots.map((_, i) => readPng(join(dir, `shot.${i}.png`))); } catch (e) { console.log(`preview: FAILED\n${shot.output}\n${e.message}`); process.exitCode = 1; return; }
    const gap = 4, W = tiles[0].width, H = tiles[0].height, rows = Math.ceil(shots.length / columns), full = columns * W + (columns - 1) * gap;
    const data = new Uint8Array(full * (rows * H + (rows - 1) * gap) * 3).fill(255);
    tiles.forEach((t, i) => {
      const left = i % columns * (W + gap), top = Math.floor(i / columns) * (H + gap);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) data[((top + y) * full + left + x) * 3 + c] = t.data[(y * W + x) * t.channels + c];
    });
    mkdirSync(dirname(picture), { recursive: true });
    writeFileSync(picture, png(full, rows * H + (rows - 1) * gap, data));
    console.log(`preview: ${picture}${opt.after === undefined ? '' : ` after ${opt.after}`}\n  ${columns} per row: ${shots.map((s) => `${s.label ?? `${s.az},${s.el}${s.part ? ` ${s.part}` : ''}${s.zoom === 1 ? '' : ` zoom ${Number(s.zoom.toFixed(1))}`}`}${times ? ` at ${s.time} s` : ''}`).join(' | ')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** Soft room with a bright window and a strip light, so that metal and glass have something to reflect. */
function studio() {
  const W = 256, H = 128, data = new Uint8Array(W * H * 3);
  const soft = (x, a, b, s) => geometry.smoothstep(a - s, a, x) * (1 - geometry.smoothstep(b, b + s, x));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = 1 - y / H; // v: 0 below, 1 above
    let g = 0.38 + 0.35 * geometry.smoothstep(0.35, 1, v);
    g += 0.75 * soft(u, 0.1, 0.24, 0.03) * soft(v, 0.55, 0.82, 0.04) + 0.6 * soft(u, 0.6, 0.65, 0.02) * soft(v, 0.35, 0.85, 0.04);
    for (let c = 0; c < 3; c++) data[(y * W + x) * 3 + c] = Math.round(255 * geometry.clamp(g * [0.98, 1, 1.03][c]));
  }
  return png(W, H, data);
}
