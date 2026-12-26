// Run: node --test plugins/vision-objects/test/vision-object.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as g from '../skills/vision-object/scripts/geometry.mjs';
import { color, pack, png, readPng, Scene } from '../skills/vision-object/scripts/usdz.mjs';
import * as i from '../skills/vision-object/scripts/interact.mjs';
import { installHelp, missingTools } from '../skills/vision-object/scripts/check-tools.mjs';

const script = (name) => fileURLToPath(new URL(`../skills/vision-object/scripts/${name}`, import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'vision-object-test-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

function volume(geo) {
  const p = (i) => geo.positions.slice(i * 3, i * 3 + 3); let v = 0;
  for (let i = 0; i < geo.indices.length; i += 3) v += g.dot(p(geo.indices[i]), g.cross(p(geo.indices[i + 1]), p(geo.indices[i + 2]))) / 6;
  return v;
}
/** Normals must agree with the side that the winding shows. */
function normalsAgree(geo) {
  for (let i = 0; i < geo.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => geo.indices[i + k]), p = (j) => geo.positions.slice(j * 3, j * 3 + 3);
    const n = g.norm(g.cross(g.sub(p(b), p(a)), g.sub(p(c), p(a))));
    for (const j of [a, b, c]) if (g.dot(n, geo.normals.slice(j * 3, j * 3 + 3)) < 0) return false;
  }
  return true;
}

const cube = { min: [-1.5, -1.5, -1.5], max: [1.5, 1.5, 1.5] };
const solids = {
  box: [g.box(1, 2, 3), 6],
  'rounded box': [g.box(1, 1, 1, { radius: 0.1 }), null],
  sphere: [g.sphere(1, { segments: 96 }), 4 / 3 * Math.PI],
  cylinder: [g.cylinder(1, 2, { segments: 200 }), 2 * Math.PI],
  'beveled cylinder': [g.cylinder(1, 2, { bevel: 0.1 }), null],
  cone: [g.cylinder(1, 3, { radiusTop: 0, segments: 200 }), Math.PI],
  'beveled cone': [g.cylinder(1, 3, { radiusTop: 0, bevel: 0.1 }), null],
  capsule: [g.capsule(0.5, 2), null],
  torus: [g.torus(1, 0.25, { segments: 128, sides: 64 }), 2 * Math.PI ** 2 * 0.0625],
  cup: [g.lathe([[0, 0], [1, 0], [1, 2], [0.9, 2], [0.9, 0.1], [0, 0.1]], { segments: 200 }), Math.PI * (2 - 0.81 * 1.9)],
  'profile drawn downwards': [g.lathe([[0, 2], [1, 2], [1, 0], [0, 0]], { segments: 200 }), 2 * Math.PI],
  'round tube': [g.tube(g.spline([[0, 0, 0], [1, 1, 0], [2, 0, 1]]), 0.1), null],
  'flat tube': [g.tube([[0, 0, 0], [0, 1, 0]], 0.5, { sides: 200, caps: 'flat' }), Math.PI / 4],
  'tapered tube': [g.tube([[0, 0, 0], [1, 0, 0], [2, 1, 0]], (t) => 0.2 * (1 - t)), null],
  'closed tube': [g.tube(g.spline([[0, 0, 0], [1, 0.5, 0], [1, 0, 1], [0, 0.4, 1]], { closed: true }), 0.1, { closed: true }), null],
  strap: [g.tube([[0, 0, 0], [0, 0, 2]], 0.5, { profile: g.rect(2, 1), caps: 'flat' }), 1],
  plate: [g.extrude(g.rect(2, 1), 0.5), 1],
  'clockwise outline': [g.extrude(g.rect(2, 1).reverse(), 0.5), 1],
  'plate with holes': [g.extrude(g.rect(4, 2), 1, { holes: [g.rect(1, 1).map(([x, y]) => [x - 1, y]), g.rect(1, 1).map(([x, y]) => [x + 1, y])] }), 6],
  'beveled star': [g.extrude(g.star(5, 1, 0.5), 0.2, { bevel: 0.03 }), null],
  'beveled gear': [g.extrude(g.gear(16, 1, 0.8), 0.2, { bevel: 0.02, holes: [g.circle(0.3)] }), null],
  'thick sheet': [g.surface((u, v) => [u, 0, -v], { thickness: 0.1 }), 0.1],
  'pointed leaf': [g.surface((u, v) => [(u - 0.5) * Math.sin(v * Math.PI), 0, v], { thickness: 0.01 }), null],
  'sdf sphere': [g.sdf(g.sd.sphere(1), { bounds: cube, resolution: 60 }), 4 / 3 * Math.PI],
  'sdf with a cut': [g.sdf(g.sd.subtract(0, g.sd.box([2, 2, 2]), g.sd.cylinder(0.5, 3)), { bounds: cube, resolution: 60 }), 8 - Math.PI / 2],
  'gold band on a bowl': [g.lathe(g.band(g.spline([[0.5, 0], [0.9, 0.4], [1, 1]]).slice(-6), 0.01)), null],
  loft: [g.loft([0, 1, 2].map((z) => g.rect(1, 1).map(([x, y]) => [x, y, z]))), 2],
  'loft to a point': [g.loft([[0, 0], [1, 1], [0.5, 2], [0, 3]].map(([r, z]) => g.circle(r, 24).map(([x, y]) => [x, y * 0.4, z]))), null],
  'sheet with uneven steps': [g.surface((u, v) => [u, 0, -v], { thickness: 0.1, u: [0, 0.1, 0.5, 1], v: [0, 0.9, 1] }), 0.1],
  'tiny leaf with slivers': [g.surface((u, v) => [(u - 0.5) * 0.01 * Math.max(Math.sin(v * Math.PI), 1e-5), 0, v * 0.02], { thickness: 0.0002 }), null],
  displaced: [g.displace(g.sphere(1), (p) => 0.1 * g.fbm(p.map((x) => x * 3))), null],
  mirrored: [g.place(g.box(1, 1, 1, { radius: 0.1 }), { scale: [-1, 1, 1], rotation: [10, 20, 30] }), null],
};
for (const [name, [geo, expected]] of Object.entries(solids)) test(`${name}: closed, outwards, right volume`, () => {
  assert.equal(g.openEdges(geo), 0);
  assert.ok(geo.positions.every(Number.isFinite) && geo.normals.every(Number.isFinite));
  assert.ok(normalsAgree(geo), 'normals point to the visible side');
  const v = volume(geo); assert.ok(v > 0, `volume ${v}`);
  if (expected) assert.ok(Math.abs(v - expected) / expected < 0.02, `volume ${v}, expected ${expected}`);
});

test('sdf refuses a shape that its bounds cut off', () => {
  assert.throws(() => g.sdf(g.sd.sphere(2), { bounds: cube, resolution: 20 }), /nothing|bounds/);
  assert.throws(() => g.sdf(g.sd.sphere(1.6), { bounds: cube, resolution: 20 }), /bounds/);
});

test('beveled plate with a hole: the flat face is shaded flat', () => {
  const geo = g.extrude(g.circle(1), 0.3, { holes: [g.circle(0.3).map(([x, y]) => [x + 0.3, y])], bevel: 0.05 });
  for (let i = 0; i < geo.positions.length; i += 3) if (Math.abs(geo.positions[i + 2]) > 0.1499999) assert.ok(Math.abs(geo.normals[i + 2]) > 0.9999);
});

test('extrude names the bevel when it is too large', () => {
  assert.throws(() => g.extrude(g.gear(12, 1, 0.8), 1, { bevel: 0.4 }), /bevel/);
});

test('band and radiusAt lie where the body is', () => {
  const body = [[0, 0], [1, 0], [1, 2], [0.9, 2], [0.9, 0.1], [0, 0.1]];
  assert.equal(g.radiusAt(body, 1), 1);
  assert.deepEqual(g.offset([[1, 0], [1, 2]], 0.1), [[1.1, 0], [1.1, 2]]);
});

test('textures are not stretched where points are uneven', () => {
  const o = g.rect(2, 1, 0.1), geo = g.loft([0, 3].map((z) => o.map(([x, y]) => [x, y, z])), { caps: false });
  const us = geo.positions.flatMap((_, i) => i % 3 ? [] : [[geo.positions[i], geo.positions[i + 1], geo.uvs[i / 3 * 2]]]).filter(([, y]) => y === -0.5).map(([x, , u]) => [x, u]).sort((a, b) => a[0] - b[0]);
  const flat = us.at(-1)[1] - us[0][1]; assert.ok(Math.abs(flat - 1.8 / (5.2 + 0.2 * 1.62 * 2)) < 0.02, `the bottom takes its share of u, not ${flat}`);
  assert.deepEqual(g.resample([[0, 0], [1, 0], [4, 0]], 3), [[0, 0], [2, 0], [4, 0]]);
  assert.deepEqual(g.along([[0, 0], [0, 4]], 0.25), { position: [0, 1], direction: [0, 1] });
});

test('extrude accepts repeated points', () => {
  assert.equal(g.openEdges(g.extrude([[0, 0], [0, 0], [1, 0], [1, 1], [1, 1], [0, 1], [0, 0]], 1, { bevel: 0.1 })), 0);
});

test('a textured sharp box gives no warning, a textured sdf does', () => {
  const s = new Scene('S'), m = s.material('M', { color: { bytes: Buffer.alloc(1), ext: 'png', repeat: [1, 1] } });
  s.mesh('Box', g.box(0.1, 0.1, 0.1), m); assert.deepEqual(s.build().report.warnings, []);
  s.mesh('Blob', g.sdf(g.sd.sphere(1), { bounds: cube, resolution: 12 }), m, { scale: 0.1 }); assert.match(s.build().report.warnings.join(), /Blob has a texture/);
});

test('readPng reads what png writes', () => {
  const data = Uint8Array.from({ length: 5 * 4 * 3 }, (_, i) => i * 4), file = join(dir, 'x.png');
  writeFileSync(file, png(5, 4, data));
  assert.deepEqual(readPng(file), { width: 5, height: 4, channels: 3, data });
});

test('sd.move is the inverse of a node transform', () => {
  const t = { position: [1, 2, 3], rotation: [20, 40, 60] }, tip = [0.5, 0.1, 0.2];
  const f = g.sd.move(g.sd.sphere(0.01, tip), t.position, t.rotation);
  assert.ok(Math.abs(f(g.transformPoint(tip, t)) + 0.01) < 1e-9);
});

test('package: first file is the scene, all data starts at multiples of 64 bytes, nothing is compressed', () => {
  const buf = pack([{ name: 'model.usda', bytes: Buffer.from('#usda 1.0\n') }, ...[1, 63, 64, 100].map((n) => ({ name: `textures/${'x'.repeat(n % 9)}${n}.png`, bytes: Buffer.alloc(n, 7) }))]);
  let at = 0, count = 0;
  while (buf.readUInt32LE(at) === 0x04034b50) {
    const size = buf.readUInt32LE(at + 18), start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
    assert.equal(buf.readUInt16LE(at + 8), 0); assert.equal(start % 64, 0); at = start + size; count++;
  }
  assert.equal(count, 5);
});

test('fit and ground: real size, on the floor, centered', () => {
  const s = new Scene('A b', { fit: { height: 0.3 } }), m = s.material('M');
  s.mesh('Box', g.box(2, 4, 2), m, { position: [5, 5, 5] });
  const { report } = s.build();
  assert.ok(Math.abs(report.size[1] - 0.3) < 1e-9);
  assert.ok(Math.abs(report.parts[0].min[1]) < 1e-9 && Math.abs(report.parts[0].min[0] + 0.075) < 1e-9);
  assert.equal(report.name, 'A_b');
});

test('warnings: floating and open parts', () => {
  const s = new Scene('S'), m = s.material('M');
  s.mesh('A', g.box(0.1, 0.1, 0.1), m); s.mesh('B', g.box(0.1, 0.1, 0.1), m, { position: [0.05, 0, 0] });
  s.mesh('Far', g.surface((u, v) => [u * 0.1, 0, v * 0.1]), m, { position: [1, -0.05, 0] });
  const w = s.build().report.warnings.join('\n');
  assert.doesNotMatch(w, /floating/, 'a part that stands on the floor does not float');
  assert.match(w, /Far is not closed/);
  s.mesh('High', g.box(0.1, 0.1, 0.1), m, { position: [1, 1, 0] });
  assert.match(s.build().report.warnings.join(), /floating: High/);
});

test('mistakes are reported, not ignored', () => {
  const s = new Scene('S'), m = s.material('M');
  assert.throws(() => s.material('X', { colour: '#fff' }), /colour/);
  assert.throws(() => s.mesh('X', g.sphere(1), m, { pos: [0, 0, 0] }), /pos/);
  assert.throws(() => s.mesh('X', g.sphere(1), '#fff'), /scene.material/);
  assert.throws(() => color('red'), /#rrggbb/);
});

test('missing tools: the builder stops with code 3, writes nothing, and explains the installation', () => {
  const scene = join(dir, 'a.mjs'); writeFileSync(scene, 'throw new Error("must not run")');
  for (const [name, args] of [['check-tools.mjs', []], ['build.mjs', [scene]]]) {
    const r = spawnSync(process.execPath, [script(name), ...args], { encoding: 'utf8', env: { ...process.env, PATH: dir } });
    assert.equal(r.status, 3); assert.match(r.stderr, /usdchecker: not found/); assert.match(r.stderr, /How to install/);
  }
  assert.ok(!existsSync(join(dir, 'a.usdz')));
});

test('install help fits the system', () => {
  assert.match(installHelp('darwin').join('\n'), /macOS/);
  assert.match(installHelp('win32').join('\n'), /developer\.nvidia\.com/);
  assert.match(installHelp('linux', 'id=arch').join('\n'), /pacman -S usd/);
  assert.match(installHelp('linux', 'id=fedora').join('\n'), /dnf install usd/);
  assert.match(installHelp('linux', 'id=ubuntu id_like=debian').join('\n'), /developer\.nvidia\.com/);
});

test('build: textured, animated scene passes usdchecker and gets a preview', { skip: missingTools() ? 'USD tools are not installed' : false }, () => {
  const scene = join(dir, 'spin.mjs');
  writeFileSync(scene, `export default ({ Scene, box, texture, normalMap }) => {
    const s = new Scene('Spin', { duration: 1 });
    const m = s.material('M', { color: texture(16, 16, (u) => [u, 0.5, 0.2], { repeat: [2, 2] }), roughness: texture(8, 8, (u) => u), normal: normalMap(16, 16, (u) => Math.sin(u * 6.283)), emissive: '#111', clearcoat: 1 });
    s.mesh('Box', box(0.1, 0.1, 0.1, { radius: 0.01 }), m, { animate: { rotation: (t) => [0, t * 360, 0] } });
    return s; };`);
  const r = spawnSync(process.execPath, [script('build.mjs'), scene, '--width', '300', '--view', '-10,10', '--view', '90,20,@box', '--view', '90,10,2,0.5,1,0.5', '--view', '0,80'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /--arkit: passed/);
  assert.ok(existsSync(join(dir, 'spin.usdz')) && existsSync(join(dir, 'spin.preview.png')));
});

test('a preview that is not a .png is refused before anything is written', { skip: missingTools() ? 'USD tools are not installed' : false }, () => {
  const scene = join(dir, 'refused.mjs'), other = join(dir, 'notes.txt');
  writeFileSync(scene, "export default () => { throw new Error('scene was run'); };"); writeFileSync(other, 'keep');
  const r = spawnSync(process.execPath, [script('build.mjs'), scene, '--preview', other], { encoding: 'utf8' });
  assert.equal(r.status, 2); assert.match(r.stderr, /must end in \.png/); assert.equal(readFileSync(other, 'utf8'), 'keep');
});

const opened = () => {
  const s = new Scene('Chest', { fit: { height: 0.2 } }), m = s.material('M'), clip = i.tone(0.05, (t) => Math.sin(t * 5000));
  s.mesh('Box', g.box(2, 1, 1), m); const lid = s.group('Lid', { position: [0, 0.5, -0.5] }); lid.mesh('Board', g.box(2, 0.1, 1), m, { position: [0, 0, 0.5] });
  const coin = s.mesh('Coin', g.sphere(0.2), m, { position: [0, 5, 0], hidden: true });
  s.interaction('Open', i.tap(lid), i.together(i.pose(lid, { rotation: [-90, 0, 0] }), i.sound(clip, { from: lid })), i.show(coin), i.wait(1), i.pose(lid));
  return { s, lid, m, coin };
};

test('interaction: every path in the behaviors leads to something in the file', () => {
  const { s } = opened(), { files, report } = s.build(), usda = files[0].bytes.toString(), stack = [], prims = new Set(); let name;
  for (const l of usda.split('\n')) {
    const d = /^\s*def \w+ "(\w+)"/.exec(l); if (d) name = d[1];
    if (/^\s*\{$/.test(l) && name) { stack.push(name); prims.add(`/${stack.join('/')}`); name = null; } else if (/^\s*\}$/.test(l)) stack.pop();
  }
  const paths = [...usda.split('def Scope "Behaviors"')[1].split('def Scope "Materials"')[0].matchAll(/<([^>]+)>/g)].map((x) => x[1]);
  assert.ok(paths.length > 10); for (const p of paths) assert.ok(prims.has(p), p);
  assert.match(usda, /InputTarget/); assert.match(usda, /Hide_at_start/); assert.ok(files.some((f) => f.name === 'audio/s0.wav' && f.bytes.toString('latin1', 0, 4) === 'RIFF'));
  assert.ok(Math.abs(report.size[1] - 0.2) < 1e-9, 'a hidden part does not change the size'); assert.doesNotMatch(report.warnings.join(), /floating/);
  assert.deepEqual(report.interactions, ['Open: tap Lid -> together(pose Lid, sound Lid), show Coin, wait, pose Lid']);
});

test('settle shows the state after an interaction and keeps the scale', () => {
  const { s, lid, coin } = opened(), { placed } = s.build().report;
  s.settle('Open', 2); assert.deepEqual(lid.at(0), { position: [0, 0.5, -0.5], rotation: [-90, 0, 0], scale: [1, 1, 1] }); assert.equal(coin.state.concealed, false);
  assert.deepEqual(s.build({ placed }).report.placed, placed);
  s.settle('Open'); assert.deepEqual(lid.at(0).rotation, [0, 0, 0]);
  s.settle(); assert.equal(coin.state.concealed, true); assert.throws(() => s.settle('Shut'), /There are: Open/);
  s.unsettle(); assert.equal(coin.state, undefined);
});

test('interaction: mistakes are reported', () => {
  const { s, lid, m } = opened(), other = new Scene('O').group('Else');
  assert.throws(() => i.pose(lid, { rotate: 1 }), /rotate/); assert.throws(() => i.emphasize(lid, 'dance'), /dance/); assert.throws(() => i.tap('Lid'), /node/);
  assert.throws(() => i.wait(-1), /duration/); assert.throws(() => s.interaction('X', lid, i.wait(1)), /tap/); assert.throws(() => i.together(lid), /actions/);
  s.interaction('Far', i.tap(other), i.wait(1)); assert.throws(() => s.build(), /Else is not in this scene/);
  const p = new Scene('P'); p.mesh('Box', g.box(1, 1, 1), m); p.interaction('Go', i.start(), i.play()); assert.throws(() => p.build(), /duration/);
});

test('play: the animation waits for the trigger, an idle motion does not', () => {
  const make = (...actions) => { const s = new Scene('S', { duration: 1 }), m = s.material('M'), b = s.mesh('Box', g.box(1, 1, 1), m, { animate: { rotation: (t) => [0, t * 360, 0] } }); s.interaction('Go', i.tap(b), ...actions); return s.build().files[0].bytes.toString(); };
  assert.match(make(i.play()), /autoPlay = false/); assert.doesNotMatch(make(i.wait(1)), /autoPlay/);
});

test('different repeats in one material become UV sets, not texture transforms', () => {
  const t = (r) => ({ bytes: Buffer.alloc(1), ext: 'png', repeat: r }), usda = (o) => { const s = new Scene('S'); s.mesh('B', g.box(1, 1, 1), s.material('M', o)); return s.build(); };
  const two = usda({ color: t([1, 1]), normal: t([4, 2]) }), text = two.files[0].bytes.toString();
  assert.doesNotMatch(text, /UsdTransform2d/); assert.match(text, /primvars:st1 = \[[^\]]*\(4, 2\)/); assert.doesNotMatch(two.report.warnings.join(), /repeats/);
  assert.match(usda({ color: t([1, 1]), normal: t([4, 2]), roughness: t([3, 3]) }).report.warnings.join(), /3 different repeats/);
});

test('build: an interactive scene passes usdchecker, with a preview of the state after a tap', { skip: missingTools() ? 'USD tools are not installed' : false }, () => {
  const scene = join(dir, 'tap.mjs');
  writeFileSync(scene, `export default ({ Scene, box, tap, near, pose, spin, emphasize, faceViewer, show, hide, repeat, play, sound, tone, wait }) => {
    const s = new Scene('Tap', { duration: 1 }), m = s.material('M'), a = s.mesh('A', box(0.1, 0.1, 0.1), m), b = s.mesh('B', box(0.1, 0.1, 0.1), m, { position: [0, 0.1, 0], hidden: true });
    s.mesh('C', box(0.1, 0.1, 0.1), m, { position: [0.1, 0, 0], animate: { scale: (t) => 1 + 0.1 * Math.sin(t * 6.283) } });
    s.interaction('All', [tap(a), near(a, 0.5)], show(b, { motion: 'pop' }), pose(a, { position: [0, 0, 0.2] }), repeat(2, spin(a), emphasize(b)), faceViewer(a), play(), sound(tone(0.1, () => 0)), wait(1), hide(b), pose(a));
    return s; };`);
  const run = (...more) => spawnSync(process.execPath, [script('build.mjs'), scene, '--width', '300', '--view', '30,20', ...more], { encoding: 'utf8' });
  const r = run('--after', 'All:2'); assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /--arkit: passed/); assert.match(r.stdout, /after All:2/); assert.match(r.stdout, /tap A or near 0.5 m A/);
  const wrong = run('--after', 'None'); assert.equal(wrong.status, 2); assert.match(wrong.stderr, /There are: All/);
});
