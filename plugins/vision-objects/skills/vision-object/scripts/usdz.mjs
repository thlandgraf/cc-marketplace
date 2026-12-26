// Scene, materials, textures and the USDZ container for vision-object. No dependencies.
import { deflateSync, inflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { bounds, clamp, openEdges, transformPoint } from './geometry.mjs';
import { checkInteraction, describe, eachAction, hide, start, writeBehavior } from './interact.mjs';

const num = (x) => { if (!Number.isFinite(x)) throw new Error(`not a finite number: ${x}`); const r = Number(x.toPrecision(6)); return Math.abs(r) < 1e-9 ? '0' : String(r); };
const tuple = (v) => `(${v.map(num).join(', ')})`;
const tuples = (flat, n) => { const out = []; for (let i = 0; i < flat.length; i += n) out.push(tuple(flat.slice(i, i + n))); return `[${out.join(', ')}]`; };
const vec3 = (v) => typeof v === 'number' ? [v, v, v] : v;

/** Decodes the 8-bit, non-interlaced RGB or RGBA PNG files that usdrecord writes. */
export function readPng(file) {
  const b = readFileSync(file), parts = []; let width, height, channels;
  for (let at = 8; at < b.length;) {
    const n = b.readUInt32BE(at), type = b.toString('latin1', at + 4, at + 8), body = b.subarray(at + 8, at + 8 + n);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4); channels = { 2: 3, 6: 4 }[body[9]];
      if (body[8] !== 8 || !channels || body[12]) throw new Error(`${file}: unexpected PNG format`);
    }
    if (type === 'IDAT') parts.push(body);
    at += n + 12;
  }
  const raw = inflateSync(Buffer.concat(parts)), row = width * channels, data = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const i = y * row + x, a = x >= channels ? data[i - channels] : 0, up = y ? data[i - row] : 0, c = y && x >= channels ? data[i - row - channels] : 0;
      const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c);
      data[i] = raw[y * (row + 1) + 1 + x] + [0, a, up, a + up >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? up : c][filter];
    }
  }
  return { width, height, channels, data };
}

// ---------------------------------------------------------------- color and textures

/** '#rgb', '#rrggbb' or [r, g, b] in 0..1, both as seen on screen (sRGB). */
export function color(c) {
  if (Array.isArray(c)) return c;
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
  if (!m) throw new Error(`color: use '#rrggbb' or [r, g, b], not ${JSON.stringify(c)}`);
  const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}
export const mix = (a, b, t) => { const [x, y] = [color(a), color(b)], k = clamp(t); return x.map((v, i) => v + (y[i] - v) * k); };
const linear = (c) => color(c).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
export function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ c >>> 8; return (c ^ 0xffffffff) >>> 0; }

/** rgb or rgba bytes to PNG. */
export function png(width, height, data) {
  const channels = data.length / (width * height), row = width * channels, raw = Buffer.alloc((row + 1) * height);
  for (let y = 0; y < height; y++) Buffer.from(data.buffer, data.byteOffset + y * row, row).copy(raw, y * (row + 1) + 1);
  const part = (type, body) => {
    const b = Buffer.concat([Buffer.from(type), body]), out = Buffer.alloc(b.length + 8);
    out.writeUInt32BE(body.length, 0); b.copy(out, 4); out.writeUInt32BE(crc32(b), b.length + 4); return out;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, channels === 4 ? 6 : 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))]);
}

/**
 * Paints a texture: fn(u, v) returns a color ('#hex' or [r, g, b]) or, for roughness, metallic and occlusion,
 * a number 0..1. u runs right, v runs up, both 0..1. Repeat it over the surface with `repeat: [x, y]`.
 */
export function texture(width, height, fn, { repeat = [1, 1] } = {}) {
  const data = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const c = fn((x + 0.5) / width, 1 - (y + 0.5) / height), rgb = typeof c === 'number' ? [c, c, c] : color(c);
    rgb.forEach((v, i) => { data[(y * width + x) * 3 + i] = Math.round(clamp(v) * 255); });
  }
  return { bytes: png(width, height, data), ext: 'png', repeat };
}

/** Normal map from a height function fn(u, v). It wraps around, so make fn periodic. Adds relief without triangles. */
export function normalMap(width, height, fn, { strength = 1, repeat = [1, 1] } = {}) {
  const at = (x, y) => fn(((x + width) % width + 0.5) / width, 1 - ((y + height) % height + 0.5) / height), k = strength * 4;
  const data = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const n = [(at(x - 1, y) - at(x + 1, y)) * k, (at(x, y + 1) - at(x, y - 1)) * k, 1], l = Math.hypot(...n);
    n.forEach((v, i) => { data[(y * width + x) * 3 + i] = Math.round((v / l * 0.5 + 0.5) * 255); });
  }
  return { bytes: png(width, height, data), ext: 'png', repeat };
}

/** Uses a PNG or JPEG file as a texture. */
export function image(file, { repeat = [1, 1] } = {}) {
  const ext = extname(file).slice(1).toLowerCase();
  if (!['png', 'jpg', 'jpeg'].includes(ext)) throw new Error(`image: only .png and .jpg work in USDZ, not ${file}`);
  return { bytes: readFileSync(file), ext, repeat };
}

// ---------------------------------------------------------------- scene

const NUMBERS = { roughness: 0.5, metallic: 0, opacity: 1, clearcoat: 0, clearcoatRoughness: 0.01, ior: 1.5, opacityThreshold: 0 };
const MATERIAL_KEYS = new Set([...Object.keys(NUMBERS), 'color', 'emissive', 'normal', 'occlusion']);
const NODE_KEYS = new Set(['position', 'rotation', 'scale', 'animate', 'doubleSided', 'hidden']);

const check = (options, keys, what) => { for (const k of Object.keys(options)) if (!keys.has(k)) throw new Error(`${what}: unknown option "${k}". Known: ${[...keys].join(', ')}`); };
const identifier = (name) => { const s = String(name).normalize('NFKD').replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '') || 'Part'; return /^\d/.test(s) ? `_${s}` : s; };
function unique(name, taken) { const base = identifier(name); let s = base; for (let i = 2; taken.has(s); i++) s = `${base}_${i}`; taken.add(s); return s; }

class Node {
  constructor(name, options) { check(options, NODE_KEYS, `node ${name}`); Object.assign(this, { name, options, children: [], names: new Set(['Materials', 'Behaviors']) }); }
  /** A joint or a unit that moves together. Children are placed relative to it. */
  group(name, options = {}) { const n = new Node(unique(name, this.names), options); this.children.push(n); return n; }
  /** A visible part. */
  mesh(name, geometry, material, options = {}) {
    if (!geometry?.indices?.length) throw new Error(`mesh ${name}: the geometry is empty`);
    if (!material?.isMaterial) throw new Error(`mesh ${name}: the third argument must come from scene.material()`);
    const n = this.group(name, options); Object.assign(n, { geometry, material }); return n;
  }
  at(time) {
    if (this.state?.pose) return this.state.pose;
    const a = this.options.animate ?? {}, pick = (k, d) => vec3(a[k] ? a[k](time) : this.options[k] ?? d);
    return { position: pick('position', [0, 0, 0]), rotation: pick('rotation', [0, 0, 0]), scale: pick('scale', 1) };
  }
}

export class Scene extends Node {
  /**
   * fit: { height | width | depth | max: meters } scales the finished object to a real size.
   * ground: true puts it on the floor (y = 0) and centers it, which is what AR placement expects.
   * duration: seconds of the looping animation; fps: its samples per second.
   */
  constructor(name, { fit, ground = true, duration = 0, fps = 30, ...rest } = {}) {
    if (Object.keys(rest).length) throw new Error(`Scene: unknown option "${Object.keys(rest)[0]}". Known: fit, ground, duration, fps`);
    super(identifier(name), {});
    Object.assign(this, { fit, ground, duration, fps, materials: [], materialNames: new Set(), interactions: [], interactionNames: new Set() });
  }

  /** color, roughness, metallic, opacity, emissive, clearcoat, ior ... each a value or a texture; normal takes a normalMap. */
  material(name, options = {}) {
    check(options, MATERIAL_KEYS, `material ${name}`);
    const m = { isMaterial: true, name: unique(name, this.materialNames), options };
    this.materials.push(m); return m;
  }

  /** What happens when: scene.interaction('Open', tap(lid), pose(lid, { rotation: [-100, 0, 0] }), wait(2), pose(lid)). */
  interaction(name, trigger, ...actions) {
    const triggers = [trigger].flat(), root = checkInteraction(name, triggers, actions);
    this.interactions.push({ name, id: unique(name, this.interactionNames), triggers, root });
  }

  /** The state after an interaction, or after its first `steps` steps, for a preview. Without a name: as just opened. */
  settle(name, steps = Infinity) {
    const found = name === undefined ? null : this.interactions.find((i) => i.name === name || i.id === name);
    if (name !== undefined && !found) throw new Error(`no interaction is called ${name}. There are: ${this.interactions.map((i) => i.name).join(', ') || 'none'}`);
    const walk = (n) => { n.state = { concealed: !!n.options.hidden }; n.children.forEach(walk); }; walk(this);
    const apply = (a) => eachAction(a, (x) => {
      if (x.kind === 'pose') x.nodes[0].state.pose = { ...restPose(x.nodes[0]), ...x.to };
      if (x.kind === 'show' || x.kind === 'hide') for (const n of x.nodes) n.state.concealed = x.kind === 'hide';
    });
    for (const i of this.interactions) if (i !== found && i.triggers.some((t) => t.id === 'SceneTransition')) apply(i.root);
    found?.root.actions.slice(0, steps).forEach(apply);
  }
  unsettle() { const walk = (n) => { delete n.state; n.children.forEach(walk); }; walk(this); }

  /** Bounding boxes of all parts in scene units, over the whole animation. */
  parts() {
    const times = this.duration ? Array.from({ length: 13 }, (_, i) => i / 12 * this.duration) : [0], out = [];
    const walk = (node, chain, path) => {
      const here = [node, ...chain];
      if (node.geometry) {
        const boxes = times.map((t) => {
          const ms = here.map((n) => n.at(t)), p = node.geometry.positions, all = new Array(p.length);
          for (let i = 0; i < p.length; i += 3) { const q = ms.reduce((v, m) => transformPoint(v, m), [p[i], p[i + 1], p[i + 2]]); all[i] = q[0]; all[i + 1] = q[1]; all[i + 2] = q[2]; }
          return bounds(all);
        });
        out.push({ path, node, concealed: here.some((n) => n.options.hidden), rest: boxes[0], box: bounds(boxes.flatMap((b) => [...b.min, ...b.max])) });
      }
      for (const c of node.children) walk(c, here, path ? `${path}/${c.name}` : c.name);
    };
    for (const c of this.children) walk(c, [], c.name);
    return out;
  }

  /** Returns { files, report }: the package content and what is worth knowing about it. */
  build({ placed } = {}) {
    const parts = this.parts();
    if (!parts.length) throw new Error('The scene has no meshes');
    const seen = parts.some((p) => !p.concealed) ? parts.filter((p) => !p.concealed) : parts;   // what starts hidden has no say in the size
    const rest = bounds(seen.flatMap((p) => [...p.rest.min, ...p.rest.max])), all = bounds(parts.flatMap((p) => [...p.box.min, ...p.box.max]));
    let k = 1;
    if (this.fit) {
      const [key, target] = Object.entries(this.fit)[0];
      const size = { width: rest.size[0], height: rest.size[1], depth: rest.size[2], max: Math.max(...rest.size) }[key];
      if (!size || !(target > 0)) throw new Error('Scene: fit needs one of height, width, depth, max with a size in meters');
      k = target / size;
    }
    if (placed) k = placed.k;
    const offset = placed ? placed.offset : this.ground ? [-rest.center[0] * k, -all.min[1] * k, -rest.center[2] * k] : [0, 0, 0];

    const files = [], textures = new Map(), warnings = [];
    const textureFile = (t) => { if (!textures.has(t)) { const name = `textures/t${textures.size}.${t.ext}`; textures.set(t, name); files.push({ name, bytes: t.bytes }); } return textures.get(t); };
    const root = this.name, out = [];
    const line = (depth, text) => out.push('    '.repeat(depth) + text);

    const frames = this.duration ? Math.round(this.duration * this.fps) : 0;
    line(0, '#usda 1.0'); line(0, '(');
    for (const l of [`defaultPrim = "${root}"`, 'metersPerUnit = 1', 'upAxis = "Y"', 'customLayerData = {', '    string creator = "vision-object"', '}']) line(1, l);
    const active = this.interactions.map((i) => ({ ...i })), inside = new Map(), poses = new Map();
    const index = (n, path) => { inside.set(n, path); n.children.forEach((c) => index(c, `${path}/${c.name}`)); }; index(this, `/${root}`);
    const concealed = [...inside.keys()].filter((n) => n.options.hidden);
    if (concealed.length) active.unshift({ name: 'Hide at start', id: unique('Hide at start', new Set(this.interactionNames)), triggers: [start()], root: checkInteraction('', [start()], [hide(concealed, { duration: 0 })]) });
    let plays = false;
    for (const i of active) {
      for (const t of i.triggers) for (const n of t.nodes) if (!inside.has(n)) throw new Error(`interaction ${i.name}: ${n.name} is not in this scene`);
      eachAction(i.root, (a) => {
        for (const n of a.nodes) if (!inside.has(n)) throw new Error(`interaction ${i.name}: ${n.name} is not in this scene`);
        if (a.nodes.includes(this)) throw new Error(`interaction ${i.name}: put everything into a scene.group() and use that, not the scene itself`);
        if (a.kind === 'play') { plays = true; if (!frames) throw new Error(`interaction ${i.name}: play() needs a scene with a duration and animate functions`); }
        if (a.kind === 'pose' || a.kind === 'spin') for (const n of a.nodes) if (n.options.animate) warnings.push(`${n.name} has animate and is moved by "${i.name}": they fight. Animate a group inside or outside of it`);
        if (a.kind === 'pose') { const n = a.nodes[0], key = JSON.stringify(a.to); if (!poses.has(n)) poses.set(n, new Map()); if (!poses.get(n).has(key)) poses.get(n).set(key, `Pose_${n.name}_${poses.get(n).size}`); }
      });
    }
    const tapped = new Set(active.flatMap((i) => i.triggers).filter((t) => t.id === 'TapGesture').flatMap((t) => t.nodes));
    if (plays) for (const l of ['autoPlay = false', 'playbackMode = "none"']) line(1, l);
    if (frames) for (const l of ['startTimeCode = 0', `endTimeCode = ${frames}`, `timeCodesPerSecond = ${this.fps}`, `framesPerSecond = ${this.fps}`]) line(1, l);
    line(0, ')'); line(0, '');

    const attribute = (depth, type, name, node, key, value) => {
      const f = node.state?.pose ? null : node.options?.animate?.[key];
      if (!f || !frames) return line(depth, `${type} ${name} = ${tuple(value)}`);
      line(depth, `${type} ${name}.timeSamples = {`);
      for (let i = 0; i <= frames; i++) line(depth + 1, `${i}: ${tuple(vec3(f(i / this.fps)))},`);
      line(depth, '}');
    };
    const xform = (depth, node, m) => {
      attribute(depth, 'double3', 'xformOp:translate', node, 'position', m.position);
      attribute(depth, 'float3', 'xformOp:rotateXYZ', node, 'rotation', m.rotation);
      attribute(depth, 'float3', 'xformOp:scale', node, 'scale', m.scale);
      line(depth, 'uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:rotateXYZ", "xformOp:scale"]');
    };
    const written = new Set();
    const write = (node, depth) => {
      if (node.options.animate) {
        check(node.options.animate, new Set(['position', 'rotation', 'scale']), `animate of ${node.name}`);
        if (!frames) warnings.push(`${node.name} is animated, but the scene has no duration, so it stands still`);
      }
      line(depth, `def Xform "${node.name}"`); line(depth, '{'); xform(depth + 1, node, node.at(0));
      if (node.state?.concealed) line(depth + 1, 'token visibility = "invisible"');
      if (node.geometry) {
        const g = node.geometry, b = bounds(g.positions), tris = g.indices.length / 3; written.add(node.material);
        line(depth + 1, 'def Mesh "Mesh" ('); line(depth + 2, 'prepend apiSchemas = ["MaterialBindingAPI"]'); line(depth + 1, ')'); line(depth + 1, '{');
        for (const l of [`uniform bool doubleSided = ${node.options.doubleSided ? 1 : 0}`, `float3[] extent = [${tuple(b.min)}, ${tuple(b.max)}]`,
          `int[] faceVertexCounts = [${new Array(tris).fill(3).join(', ')}]`, `int[] faceVertexIndices = [${g.indices.join(', ')}]`,
          `rel material:binding = </${root}/Materials/${node.material.name}>`,
          `normal3f[] normals = ${tuples(g.normals, 3)} (`, '    interpolation = "vertex"', ')', `point3f[] points = ${tuples(g.positions, 3)}`,
          ...uvSets(node.material).flatMap(([u, v], i) => [`texCoord2f[] primvars:st${i || ''} = ${tuples(u === 1 && v === 1 ? g.uvs : g.uvs.map((x, j) => x * (j % 2 ? v : u)), 2)} (`, '    interpolation = "vertex"', ')']), 'uniform token subdivisionScheme = "none"']) line(depth + 2, l);
        line(depth + 1, '}');
      }
      if (tapped.has(node)) for (const l of ['def RealityKitComponent "InputTarget"', '{', '    bool allowsDirectInput = 1', '    bool allowsIndirectInput = 1', '    uniform token info:id = "RealityKit.InputTarget"', '}']) line(depth + 1, l);   // Vision Pro: may be touched and looked at
      for (const c of node.children) write(c, depth + 1);
      line(depth, '}');
      // empty prims beside the node that hold the poses it can take
      for (const [key, name] of poses.get(node) ?? []) { line(depth, `def Xform "${name}"`); line(depth, '{'); xform(depth + 1, {}, { ...restPose(node), ...JSON.parse(key) }); line(depth, '}'); }
    };

    line(0, `def Xform "${root}" (`); line(1, 'kind = "component"'); line(0, ')'); line(0, '{');
    xform(1, {}, { position: offset, rotation: [0, 0, 0], scale: [k, k, k] });
    for (const c of this.children) write(c, 1);
    if (active.length) {
      const sounds = new Map(), audio = (c) => { if (!sounds.has(c)) { const name = `audio/s${sounds.size}.${c.ext}`; sounds.set(c, name); files.push({ name, bytes: c.bytes }); } return sounds.get(c); };
      const target = (a) => inside.get(a.nodes[0]).replace(/[^/]+$/, poses.get(a.nodes[0]).get(JSON.stringify(a.to)));
      line(1, 'def Scope "Behaviors"'); line(1, '{');
      for (const i of active) writeBehavior(line, 2, i, { path: (n) => inside.get(n), target, sceneRoot: `/${root}`, audio, num, duration: this.duration });
      line(1, '}');
    }
    line(1, 'def Scope "Materials"'); line(1, '{');
    for (const m of this.materials) if (written.has(m)) this.#material(m, line, `/${root}/Materials/${m.name}`, textureFile);
    line(1, '}'); line(0, '}');
    files.unshift({ name: 'model.usda', bytes: Buffer.from(out.join('\n') + '\n') });

    const world = (b) => ({ min: b.min.map((v, i) => v * k + offset[i]), max: b.max.map((v, i) => v * k + offset[i]), size: b.size.map((v) => v * k) });
    const list = parts.map((p) => ({ name: p.path, concealed: p.concealed, triangles: p.node.geometry.indices.length / 3, open: openEdges(p.node.geometry), material: p.node.material, doubleSided: !!p.node.options.doubleSided, ...world(p.rest) }));
    for (const m of written) if (uvSets(m).length > 2) warnings.push(`material ${m.name}: its textures have ${uvSets(m).length} different repeats; Apple devices support two`);
    const total = world(rest), triangles = list.reduce((s, p) => s + p.triangles, 0);
    for (const p of list) {
      if (p.open && !p.doubleSided) warnings.push(`${p.name} is not closed (${p.open} open edges): its inside is invisible. Give it a thickness, or doubleSided: true; ignore this if the opening is buried in another part`);
      const o = p.material.options;
      if (Object.values(o).some((v) => v?.bytes) && this.#find(p.name).geometry.uvs.every((v) => v === 0)) warnings.push(`${p.name} has a texture, but no UVs (sdf shapes have none)`);
    }
    const gap = Math.max(...total.size) * 0.004, standing = (name) => this.ground && list.find((p) => p.name === name).min[1] <= total.min[1] + gap;
    for (const group of loose(list.filter((p) => !p.concealed), gap).filter((names) => !names.some(standing))) warnings.push(`floating: ${group.join(', ')} touch${group.length > 1 ? '' : 'es'} no other part`);
    if (triangles > 200000) warnings.push(`${triangles} triangles: stay below 200000 for a phone or headset`);
    if (list.length > 60) warnings.push(`${list.length} separate meshes: merge() the ones that share a material`);
    if (Math.max(...total.size) > 5 || Math.max(...total.size) < 0.01) warnings.push(`the object is ${num(Math.max(...total.size))} m large: is that intended? Units are meters`);
    return { files, report: { name: root, size: total.size, min: total.min, swept: world(all), parts: list, triangles, materials: written.size, duration: this.duration, interactions: this.interactions.map(describe), placed: { k, offset }, warnings } };
  }

  #find(path) { return path.split('/').reduce((n, name) => n.children.find((c) => c.name === name), this); }

  #material(m, line, path, textureFile) {
    const o = m.options, inputs = [], shaders = [];
    const input = (key, name, type, value) => {
      const v = o[key];
      if (v === undefined && value === undefined) return;
      if (!v?.bytes) return inputs.push(`${type} inputs:${name} = ${type === 'float' ? num(v ?? value) : tuple(linear(v ?? value))}`);
      const raw = key !== 'color' && key !== 'emissive', out = type === 'float' ? 'r' : 'rgb';
      inputs.push(`${type} inputs:${name}.connect = <${path}/${key}.outputs:${out}>`);
      const set = uvSets(m).findIndex((r) => r[0] === v.repeat[0] && r[1] === v.repeat[1]);
      shaders.push([key, 'UsdUVTexture', [`asset inputs:file = @${textureFile(v)}@`, `float2 inputs:st.connect = <${path}/st${set || ''}.outputs:result>`,
        'token inputs:wrapS = "repeat"', 'token inputs:wrapT = "repeat"', `token inputs:sourceColorSpace = "${raw ? 'raw' : 'sRGB'}"`,
        ...(key === 'normal' ? ['float4 inputs:scale = (2, 2, 2, 1)', 'float4 inputs:bias = (-1, -1, -1, 0)'] : []), `${out === 'r' ? 'float outputs:r' : 'float3 outputs:rgb'}`]]);
    };
    if (o.normal && !o.normal.bytes) throw new Error(`material ${m.name}: normal must come from normalMap() or image()`);
    if (o.occlusion !== undefined && !o.occlusion.bytes) throw new Error(`material ${m.name}: occlusion must be a texture`);
    input('color', 'diffuseColor', 'color3f', '#b4b4b4'); input('emissive', 'emissiveColor', 'color3f');
    for (const [k, d] of Object.entries(NUMBERS)) input(k, k, 'float', ['roughness', 'metallic'].includes(k) ? d : undefined);
    input('normal', 'normal', 'normal3f'); input('occlusion', 'occlusion', 'float');
    if (shaders.length) shaders.unshift(...uvSets(m).map((_, i) => [`st${i || ''}`, 'UsdPrimvarReader_float2', [`string inputs:varname = "st${i || ''}"`, 'float2 outputs:result']]));
    line(2, `def Material "${m.name}"`); line(2, '{'); line(3, `token outputs:surface.connect = <${path}/Surface.outputs:surface>`);
    for (const [name, id, body] of [['Surface', 'UsdPreviewSurface', [...inputs, 'token outputs:surface']], ...shaders]) {
      line(3, `def Shader "${name}"`); line(3, '{'); line(4, `uniform token info:id = "${id}"`); for (const b of body) line(4, b); line(3, '}');
    }
    line(2, '}');
  }
}

/**
 * The different repeats of a material's textures; each becomes a set of UVs. (RealityKit applies only the first
 * UsdTransform2d of a material to all of its textures, so the repeat has to be in the UVs.)
 */
function uvSets(material) {
  const sets = [];
  for (const v of Object.values(material.options)) if (v?.bytes && !sets.some((r) => r[0] === v.repeat[0] && r[1] === v.repeat[1])) sets.push(v.repeat);
  return sets.length ? sets : [[1, 1]];
}

const restPose = (node) => { const { position = [0, 0, 0], rotation = [0, 0, 0], scale = 1 } = node.options; return { position: vec3(position), rotation: vec3(rotation), scale: vec3(scale) }; };

/** Groups of parts whose boxes touch no box of the largest connected group. */
function loose(parts, gap) {
  const group = parts.map((_, i) => i), find = (i) => group[i] === i ? i : (group[i] = find(group[i]));
  for (let i = 0; i < parts.length; i++) for (let j = 0; j < i; j++) if ([0, 1, 2].every((a) => parts[i].min[a] - gap <= parts[j].max[a] && parts[j].min[a] - gap <= parts[i].max[a])) group[find(i)] = find(j);
  const sets = new Map(); parts.forEach((p, i) => { const g = find(i); sets.set(g, [...(sets.get(g) ?? []), p.name]); });
  return [...sets.values()].sort((a, b) => b.length - a.length).slice(1);
}

// ---------------------------------------------------------------- container

/** USDZ is an uncompressed zip whose files start at multiples of 64 bytes; the first file is the scene. */
export function pack(files) {
  const chunks = [], central = []; let at = 0;
  for (const { name, bytes } of files) {
    const n = Buffer.from(name), crc = crc32(bytes), start = at + 30 + n.length;
    let pad = (64 - start % 64) % 64; if (pad > 0 && pad < 4) pad += 64;
    const extra = Buffer.alloc(pad); if (pad) { extra.writeUInt16LE(0x1986, 0); extra.writeUInt16LE(pad - 4, 2); }
    const common = (b, o) => { b.writeUInt16LE(20, o); b.writeUInt16LE(0, o + 2); b.writeUInt16LE(0, o + 4); b.writeUInt16LE(0, o + 6); b.writeUInt16LE(0x21, o + 8); b.writeUInt32LE(crc, o + 10); b.writeUInt32LE(bytes.length, o + 14); b.writeUInt32LE(bytes.length, o + 18); b.writeUInt16LE(n.length, o + 22); };
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); common(local, 4); local.writeUInt16LE(pad, 28);
    const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); common(entry, 6); entry.writeUInt32LE(at, 42);
    chunks.push(local, n, extra, bytes); central.push(entry, n); at += 30 + n.length + pad + bytes.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...chunks, dir, end]);
}
