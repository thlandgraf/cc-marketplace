// Triggers, actions and sounds that live inside the USDZ (Apple's Preliminary_Behavior schemas).
// The spelling of the attributes follows files known to work in AR Quick Look.
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';

const vec = (v) => typeof v === 'number' ? [v, v, v] : v;
const known = (options, keys, what) => { for (const k of Object.keys(options)) if (!keys.includes(k)) throw new Error(`${what}: unknown option "${k}". Known: ${keys.join(', ')}`); };
const oneOf = (value, list, what) => { if (!list.includes(value)) throw new Error(`${what}: "${value}" is not one of ${list.join(', ')}`); return value; };
const seconds = (value, what) => { if (!(value >= 0 && Number.isFinite(value))) throw new Error(`${what}: duration must be a number of seconds`); return value; };
const nodes = (n, what) => { const list = [n].flat(); if (!list.length || list.some((x) => typeof x?.group !== 'function')) throw new Error(`${what}: needs a node from scene.group() or scene.mesh(), or a list of them`); return list; };
const ACTION = Symbol('action'), TRIGGER = Symbol('trigger');
const action = (kind, id, fields) => ({ [ACTION]: true, kind, id, ...fields });

// ---------------------------------------------------------------- triggers
/** The viewer taps (or pinches at) one of the nodes. */
export const tap = (node) => ({ [TRIGGER]: true, id: 'TapGesture', nodes: nodes(node, 'tap') });
/** The viewer comes closer to the node than so many meters. */
export function near(node, distance) {
  if (!(distance > 0)) throw new Error('near: needs a distance in meters');
  return { [TRIGGER]: true, id: 'ProximityToCamera', nodes: nodes(node, 'near'), distance };
}
/** The object has been opened. */
export const start = () => ({ [TRIGGER]: true, id: 'SceneTransition', type: 'enter', nodes: [] });

// ---------------------------------------------------------------- actions
const EASE = ['none', 'in', 'out', 'inout'], STYLE = ['basic', 'playful', 'wild'];
/** Moves a node to a pose. What is left out is as in the scene: pose(lid) alone closes the lid again. */
export function pose(node, to = {}, { duration = 0.8, ease = 'inout', ...rest } = {}) {
  known(rest, [], 'pose'); known(to, ['position', 'rotation', 'scale'], 'pose'); oneOf(ease, EASE, 'pose ease');
  const [n, more] = nodes(node, 'pose'); if (more) throw new Error('pose: takes one node; use together(pose(a, ...), pose(b, ...))');
  return action('pose', 'Transform', { nodes: [n], to: Object.fromEntries(Object.entries(to).map(([k, v]) => [k, vec(v)])), duration: Math.max(1e-6, seconds(duration, 'pose')), ease: duration ? ease : 'none' });
}
const MOTION = ['none', 'moveLeft', 'moveRight', 'moveFront', 'moveBack', 'moveAbove', 'moveBelow', 'pop', 'scaleUp', 'scaleDown'];
const visibility = (kind) => (node, { duration = 0.4, motion = 'none', distance = 0, ...rest } = {}) => {
  known(rest, [], kind);
  return action(kind, 'Visibility', { nodes: nodes(node, kind), type: kind, duration: seconds(duration, kind), motionType: oneOf(motion, MOTION, `${kind} motion`), moveDistance: distance, style: 'basic', ease: 'none' });
};
export const show = visibility('show');
export const hide = visibility('hide');
/** A ready-made gesture that ends where it began. */
export function emphasize(node, motion = 'bounce', { duration = 1, style = 'basic', ...rest } = {}) {
  known(rest, [], 'emphasize');
  return action('emphasize', 'Emphasize', { nodes: nodes(node, 'emphasize'), duration: seconds(duration, 'emphasize'), motionType: oneOf(motion, ['pop', 'blink', 'bounce', 'flip', 'float', 'jiggle', 'pulse', 'spin'], 'emphasize motion'), style: oneOf(style, STYLE, 'emphasize style') });
}
/** Turns a node about its own origin. */
export function spin(node, { turns = 1, axis = [0, 1, 0], duration = 1, ...rest } = {}) {
  known(rest, [], 'spin');
  return action('spin', 'Spin', { nodes: nodes(node, 'spin'), revolutions: Math.abs(turns), axis: turns < 0 ? axis.map((v) => -v) : axis, duration: seconds(duration, 'spin') });
}
/** Turns the node's front (+Z) to the viewer for so long. */
export function faceViewer(node, { duration = 2, ...rest } = {}) {
  known(rest, [], 'faceViewer');
  return action('faceViewer', 'LookAtCamera', { nodes: nodes(node, 'faceViewer'), duration: seconds(duration, 'faceViewer'), front: [0, 0, 1], upVector: [0, 1, 0] });
}
/** Plays the `animate` functions of the scene once, from 0 to its duration. */
export function play({ speed = 1, ...rest } = {}) { known(rest, [], 'play'); if (!(speed > 0)) throw new Error('play: speed must be above 0'); return action('play', 'StartAnimation', { nodes: [], speed }); }
export const wait = (duration) => action('wait', 'Wait', { nodes: [], duration: seconds(duration, 'wait') });
/** Plays a clip from tone() or audioFile(), heard from the place of `from`. */
export function sound(clip, { from, gain = 1, ...rest } = {}) {
  known(rest, [], 'sound');
  if (!clip?.audio) throw new Error('sound: the first argument must come from tone() or audioFile()');
  return action('sound', 'Audio', { nodes: from ? nodes(from, 'sound') : [], clip, gain });
}
const group = (type, list, extra) => { if (!list.length || list.some((a) => !a?.[ACTION])) throw new Error(`${type === 'serial' ? 'sequence' : 'together'}: takes actions, such as pose(...) or wait(1)`); return action('group', 'Group', { type, nodes: [], actions: list, times: 1, ...extra }); };
export const sequence = (...actions) => group('serial', actions);
export const together = (...actions) => group('parallel', actions);
/** Does the actions one after the other, so many times; Infinity never stops. */
export function repeat(times, ...actions) {
  if (times !== Infinity && !(Number.isInteger(times) && times > 0)) throw new Error('repeat: the first argument is how often, or Infinity');
  return group('serial', actions, { times });
}

// ---------------------------------------------------------------- sounds
/** A mono sound from a function of the time in seconds, giving -1..1. A few milliseconds at both ends are faded against clicks. */
export function tone(length, fn, { rate = 44100 } = {}) {
  if (!(length > 0 && length <= 30)) throw new Error('tone: the length must be between 0 and 30 seconds');
  const n = Math.round(length * rate), b = Buffer.alloc(44 + n * 2), edge = Math.min(n / 2, rate * 0.004);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const v = fn(i / rate); if (!Number.isFinite(v)) throw new Error(`tone: the function gives ${v} at ${i / rate} s`);
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * Math.min(1, i / edge, (n - 1 - i) / edge) * 32767), 44 + i * 2);
  }
  return { audio: true, bytes: b, ext: 'wav' };
}
/** A sound file; mono sounds best in space. */
export function audioFile(file) {
  const ext = extname(file).slice(1).toLowerCase();
  if (!['m4a', 'mp3', 'wav'].includes(ext)) throw new Error(`audioFile: only .m4a, .mp3 and .wav work in USDZ, not ${file}`);
  return { audio: true, bytes: readFileSync(file), ext };
}

// ---------------------------------------------------------------- for the scene
export function checkInteraction(name, triggers, actions) {
  if (!triggers.length || triggers.some((t) => !t?.[TRIGGER])) throw new Error(`interaction ${name}: the second argument must be tap(node), near(node, meters) or start()`);
  if (!actions.length) throw new Error(`interaction ${name}: has no actions`);
  return sequence(...actions);
}
export const eachAction = (a, fn) => { fn(a); a.actions?.forEach((x) => eachAction(x, fn)); };

const label = (a) => a.kind === 'group' ? `${a.type === 'parallel' ? 'together' : a.times === 1 ? 'sequence' : `repeat ${a.times}`}(${a.actions.map(label).join(', ')})` : [a.kind, ...a.nodes.map((n) => n.name)].join(' ');
export const describe = ({ name, triggers, root }) => `${name}: ${triggers.map((t) => [{ TapGesture: 'tap', ProximityToCamera: `near ${t.distance} m`, SceneTransition: 'start' }[t.id], ...t.nodes.map((n) => n.name)].join(' ')).join(' or ')} -> ${root.actions.map(label).join(', ')}`;

/** Writes one behavior. `path(node)` gives the prim path, `target(action)` the prim that holds the pose to reach. */
export function writeBehavior(line, depth, { id, triggers, root }, { path, target, sceneRoot, audio, num, duration }) {
  const here = `${sceneRoot}/Behaviors/${id}`, tuple = (v) => `(${v.map(num).join(', ')})`;
  const paths = (list) => list.length === 1 ? `<${path(list[0])}>` : `[${list.map((n) => `<${path(n)}>`).join(', ')}]`;
  let count = 0;
  const write = (a, d, at, name) => {
    line(d, `def Preliminary_Action "${name}"`); line(d, '{');
    const put = (text) => line(d + 1, text), affected = a.nodes.length ? paths(a.nodes) : ['play', 'sound'].includes(a.kind) ? `<${sceneRoot}>` : null;
    const names = a.actions?.map((x) => `${x.id}_${count++}`);
    if (names) put(`rel actions = [${names.map((n) => `<${at}/${name}/${n}>`).join(', ')}]`);
    if (affected) put(`rel affectedObjects = ${affected}`);
    put(`token info:id = "${a.id}"`);
    if (a.kind === 'group') { put(`bool loops = ${a.times === Infinity ? 1 : 0}`); put(`int performCount = ${a.times === Infinity ? 0 : a.times}`); put(`token type = "${a.type}"`); }
    if (a.kind === 'pose') { put('token type = "absolute"'); put(`rel xformTarget = <${target(a)}>`); }
    if (a.kind === 'play') { put(`double duration = ${num(duration / a.speed)}`); put('double start = 0'); put(`double animationSpeed = ${num(a.speed)}`); put('bool reversed = 0'); put('token multiplePerformOperation = "allow"'); }
    if (a.kind === 'sound') { put('token type = "play"'); put(`asset audio = @${audio(a.clip)}@`); put(`double gain = ${num(a.gain)}`); put(`token auralMode = "${a.nodes.length ? 'spatial' : 'nonSpatial'}"`); put('token multiplePerformOperation = "allow"'); }
    if (a.kind === 'show' || a.kind === 'hide') put(`token type = "${a.type}"`);
    if (a.duration !== undefined) put(`double duration = ${num(a.duration)}`);
    if (a.ease) put(`token easeType = "${a.ease}"`);
    if (a.motionType) put(`token motionType = "${a.motionType}"`);
    if (a.moveDistance !== undefined) put(`double moveDistance = ${num(a.moveDistance)}`);
    if (a.style) put(`token style = "${a.style}"`);
    if (a.revolutions !== undefined) put(`double revolutions = ${num(a.revolutions)}`);
    for (const k of ['axis', 'front', 'upVector']) if (a[k]) put(`vector3d ${k} = ${tuple(a[k])}`);
    a.actions?.forEach((x, i) => write(x, d + 1, `${at}/${name}`, names[i]));
    line(d, '}');
  };
  line(depth, `def Preliminary_Behavior "${id}"`); line(depth, '{');
  line(depth + 1, `rel triggers = [${triggers.map((_, i) => `<${here}/Trigger_${i}>`).join(', ')}]`); line(depth + 1, `rel actions = <${here}/Actions>`); line(depth + 1, 'uniform bool exclusive = 0');
  triggers.forEach((t, i) => {
    line(depth + 1, `def Preliminary_Trigger "Trigger_${i}"`); line(depth + 1, '{');
    if (t.nodes.length) line(depth + 2, `rel affectedObjects = ${paths(t.nodes)}`);
    line(depth + 2, `token info:id = "${t.id}"`);
    if (t.type) line(depth + 2, `token type = "${t.type}"`);
    if (t.distance) line(depth + 2, `double distance = ${num(t.distance)}`);
    line(depth + 1, '}');
  });
  write(root, depth + 1, here, 'Actions'); line(depth, '}');
}
