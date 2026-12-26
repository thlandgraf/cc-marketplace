// Mesh building for vision-object. Units are meters, Y is up, faces are counter-clockwise from outside.
// Every generator returns { positions, normals, uvs, indices } with flat arrays and triangles.

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => { const l = len(a); return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 0]; };
export const lerp = (a, b, t) => Array.isArray(a) ? a.map((x, i) => x + (b[i] - x) * t) : a + (b - a) * t;
export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const smoothstep = (lo, hi, x) => { const t = clamp((x - lo) / (hi - lo)); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- transforms

const vec3 = (v, fallback) => v === undefined ? fallback : typeof v === 'number' ? [v, v, v] : v;

/** Applies scale, then rotation about X, then Y, then Z (degrees), then position: the same order as a node. */
export function transformPoint(p, { position, rotation, scale } = {}) {
  const s = vec3(scale, [1, 1, 1]), t = position ?? [0, 0, 0];
  const r = rotate([p[0] * s[0], p[1] * s[1], p[2] * s[2]], rotation);
  return add(r, t);
}

export function rotate([x, y, z], rotation) {
  if (!rotation) return [x, y, z];
  const [a, b, c] = rotation.map((d) => d * RAD);
  [y, z] = [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
  [x, z] = [x * Math.cos(b) + z * Math.sin(b), -x * Math.sin(b) + z * Math.cos(b)];
  [x, y] = [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c)];
  return [x, y, z];
}

/** Bakes a transform into a geometry. Use it with merge() to put many parts into one mesh. */
export function place(geo, transform) {
  const s = vec3(transform.scale, [1, 1, 1]);
  const out = { ...geo, positions: [], normals: [], indices: [...geo.indices] };
  for (let i = 0; i < geo.positions.length; i += 3) {
    out.positions.push(...transformPoint(geo.positions.slice(i, i + 3), transform));
    const n = geo.normals.slice(i, i + 3).map((v, k) => v / s[k]);
    out.normals.push(...norm(rotate(n, transform.rotation)));
  }
  if (s[0] * s[1] * s[2] < 0) flipWinding(out.indices); // mirrored
  return out;
}

export function merge(...geos) {
  const out = { positions: [], normals: [], uvs: [], indices: [] };
  for (const g of geos.flat(Infinity)) {
    const base = out.positions.length / 3;
    for (const key of ['positions', 'normals', 'uvs']) for (const v of g[key]) out[key].push(v);
    for (const i of g.indices) out.indices.push(i + base);
  }
  return out;
}

function flipWinding(indices) {
  for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
}

// ---------------------------------------------------------------- finishing

const weldKey = (p, q) => `${Math.round(p[0] / q)},${Math.round(p[1] / q)},${Math.round(p[2] / q)}`;

function weldIds(points) {
  const { size } = bounds(points.flat());
  const q = Math.max(...size, 1e-9) * 1e-6;
  const seen = new Map();
  return points.map((p) => {
    const k = weldKey(p, q);
    if (!seen.has(k)) seen.set(k, seen.size);
    return seen.get(k);
  });
}

/**
 * Turns raw points and triangles into a geometry: drops degenerate triangles, points a closed or cup-shaped
 * mesh outwards, and computes normals that are smooth below the `crease` angle and hard above it.
 * A triangle with a truthy fourth entry is part of a flat face, whose normal is kept exactly.
 */
export function finish(points, uvs, triangles, { crease = 35, orient = true } = {}) {
  const ids = weldIds(points);
  let tris = triangles.filter(([a, b, c]) => ids[a] !== ids[b] && ids[b] !== ids[c] && ids[a] !== ids[c]);
  if (orient) {
    const mid = bounds(points.flat()).center;
    let volume = 0;
    for (const [a, b, c] of tris) volume += dot(sub(points[a], mid), cross(sub(points[b], mid), sub(points[c], mid)));
    if (volume < 0) tris = tris.map(([a, b, c, flat]) => [a, c, b, flat]);
  }
  const faces = [], around = new Map(), sliver = Math.max(...bounds(points.flat()).size) ** 2 * 1e-13;
  for (const t of tris) {
    const p = [points[t[0]], points[t[1]], points[t[2]]];
    const n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
    const area = len(n);
    // a sliver stays, or the mesh would get a hole; it takes its normals from its neighbors
    const f = { t, n: area > sliver ? mul(n, 1 / area) : [0, 0, 0], w: [] };
    for (let k = 0; k < 3; k++) {
      const u = norm(sub(p[(k + 1) % 3], p[k])), v = norm(sub(p[(k + 2) % 3], p[k]));
      f.w.push(area * Math.acos(clamp(dot(u, v), -1, 1)));
      const id = ids[t[k]];
      if (!around.has(id)) around.set(id, []);
      around.get(id).push([f, k]);
    }
    faces.push(f);
  }
  const limit = Math.cos(Math.min(crease, 180) * RAD) - 1e-6;
  const geo = { positions: [], normals: [], uvs: [], indices: [] };
  const made = new Map();
  for (const f of faces) for (let k = 0; k < 3; k++) {
    const i = f.t[k];
    let n = [0, 0, 0];
    const near = around.get(ids[i]).filter(([g]) => !len(f.n) || dot(f.n, g.n) >= limit), flat = near.find(([g]) => g.t[3]);
    for (const [g, gk] of near) n = add(n, mul(g.n, g.w[gk]));
    n = f.t[3] && len(f.n) ? f.n : flat ? flat[0].n : norm(n);
    if (!len(n)) n = len(f.n) ? f.n : [0, 1, 0];
    const uv = uvs?.[i] ?? [0, 0];
    const key = `${ids[i]}|${n.map((x) => x.toFixed(3))}|${uv.map((x) => x.toFixed(5))}`;
    let at = made.get(key);
    if (at === undefined) {
      made.set(key, at = geo.positions.length / 3);
      geo.positions.push(...points[i]); geo.normals.push(...n); geo.uvs.push(...uv);
    }
    geo.indices.push(at);
  }
  return geo;
}

/** Recomputes normals, for example after changing positions by hand. */
export function smooth(geo, crease = 35) {
  const pts = chunk(geo.positions, 3), uvs = chunk(geo.uvs, 2);
  return finish(pts, uvs, chunk(geo.indices, 3), { crease, orient: false });
}

/** Moves every vertex along its normal by fn(point, normal) meters: dents, bark, rock, knitting. */
export function displace(geo, fn, crease = 60) {
  const pts = chunk(geo.positions, 3), ns = chunk(geo.normals, 3);
  const ids = weldIds(pts), shared = new Map(); // vertices split at a hard edge or a seam move together
  ns.forEach((n, i) => shared.set(ids[i], add(shared.get(ids[i]) ?? [0, 0, 0], n)));
  const moved = pts.map((p, i) => { const n = norm(shared.get(ids[i])); return add(p, mul(n, fn(p, n))); });
  return finish(moved, chunk(geo.uvs, 2), chunk(geo.indices, 3), { crease, orient: false });
}

const chunk = (a, n) => Array.from({ length: a.length / n }, (_, i) => a.slice(i * n, i * n + n));

export function bounds(positions) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const k = i % 3;
    if (positions[i] < min[k]) min[k] = positions[i];
    if (positions[i] > max[k]) max[k] = positions[i];
  }
  return { min, max, size: sub(max, min), center: mul(add(min, max), 0.5) };
}

const gapOf = (a, b) => Math.hypot(...a.map((x, k) => x - b[k]));
/** Position 0..1 of every point by distance along the line; for a closed one the start comes again as the last entry. */
function lengths(points, closed = false) {
  const p = closed ? [...points, points[0]] : points, run = [0];
  for (let i = 1; i < p.length; i++) run.push(run[i - 1] + gapOf(p[i], p[i - 1]));
  return run.map((d) => d / (run.at(-1) || 1));
}
const distinct = (points) => points.filter((p, i) => gapOf(p, points[(i + points.length - 1) % points.length]) > 1e-9);

/** The same 2D or 3D line with n evenly spaced points. */
export function resample(points, n, { closed = false } = {}) {
  return Array.from({ length: n }, (_, i) => along(points, i / (closed ? n : n - 1), { closed }).position);
}

/** Place on a line at t = 0..1 of its length: { position, direction }. For stitches, links, rivets on a curve. */
export function along(points, t, { closed = false } = {}) {
  const at = lengths(points, closed), p = closed ? [...points, points[0]] : points;
  let i = 1; while (i < p.length - 1 && at[i] < t) i++;
  const direction = p[i].map((x, k) => x - p[i - 1][k]), l = Math.hypot(...direction) || 1;
  return { position: lerp(p[i - 1], p[i], clamp((t - at[i - 1]) / (at[i] - at[i - 1] || 1))), direction: direction.map((x) => x / l) };
}

/** Number of edges with only one face. 0 means the mesh is closed. */
export function openEdges(geo) {
  const ids = weldIds(chunk(geo.positions, 3)), edges = new Map();
  for (let i = 0; i < geo.indices.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = ids[geo.indices[i + k]], b = ids[geo.indices[i + (k + 1) % 3]];
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    edges.set(key, (edges.get(key) ?? 0) + 1);
  }
  return [...edges.values()].filter((n) => n === 1).length;
}

// ---------------------------------------------------------------- grids and primitives

/** nu and nv are step counts, or ascending lists of the positions 0..1 to sample. */
function grid(nu, nv, fn) {
  const stops = (n) => Array.isArray(n) ? n : Array.from({ length: n + 1 }, (_, i) => i / n);
  const points = [], uvs = [], tris = [], us = stops(nu), vs = stops(nv);
  vs.forEach((v, j) => us.forEach((u, i) => { points.push(fn(u, v, i, j)); uvs.push([u, v]); }));
  nu = us.length - 1; nv = vs.length - 1;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    tris.push([a, b, d], [a, d, c]);
  }
  return { points, uvs, tris };
}

/** Box centered on the origin. `radius` rounds all edges; real things rarely have perfectly sharp ones. */
export function box(width, height, depth, { radius = 0, segments = 4 } = {}) {
  const half = [width / 2, height / 2, depth / 2];
  const r = Math.min(radius, ...half);
  const axis = (h) => {
    if (r <= 0) return [-h, h];
    const corner = Array.from({ length: segments + 1 }, (_, i) => h - r + r * Math.tan((i / segments) * 45 * RAD));
    return [...new Set([...corner.map((x) => -x).reverse(), ...corner])];
  };
  const points = [], uvs = [], tris = [];
  for (let n = 0; n < 3; n++) for (const side of [-1, 1]) {
    const u = (n + 1) % 3, v = (n + 2) % 3, us = axis(half[u]), vs = axis(half[v]), base = points.length;
    for (const y of vs) for (const x of us) {
      const p = [0, 0, 0]; p[n] = side * half[n]; p[u] = x; p[v] = y;
      const core = p.map((c, k) => clamp(c, -(half[k] - r), half[k] - r));
      points.push(r > 0 ? add(core, mul(norm(sub(p, core)), r)) : p);
      // upright, unmirrored texture on the four sides and the top
      const [a, b] = n === 0 ? [-side * p[2] / depth, p[1] / height] : n === 1 ? [p[0] / width, -side * p[2] / depth] : [side * p[0] / width, p[1] / height];
      uvs.push([a + 0.5, b + 0.5]);
    }
    for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < us.length - 1; i++) {
      const a = base + j * us.length + i, b = a + 1, c = a + us.length, d = c + 1;
      if (side > 0) tris.push([a, b, d], [a, d, c]); else tris.push([a, d, b], [a, c, d]);
    }
  }
  return finish(points, uvs, tris);
}

export function sphere(radius, { segments = 48 } = {}) {
  const g = grid(segments, Math.ceil(segments / 2), (u, v) => {
    const a = u * TAU, b = v * Math.PI;
    return [radius * Math.sin(b) * Math.sin(a), -radius * Math.cos(b), radius * Math.sin(b) * Math.cos(a)];
  });
  return finish(g.points, g.uvs, g.tris, { crease: 180 });
}

/**
 * Spins a profile of [radius, y] points about the Y axis: cups, bottles, vases, wheels, lamps, knobs.
 * Start and end at radius 0 for a solid; for a vessel go up the outside and down the inside.
 */
export function lathe(profile, { segments = 64, arc = 360, crease = 35 } = {}) {
  const run = [0];
  for (let i = 1; i < profile.length; i++) run.push(run[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
  const g = grid(segments, profile.length - 1, (u, _v, _i, j) => {
    const a = u * arc * RAD, [r, y] = profile[j];
    return [Math.max(r, 0) * Math.sin(a), y, Math.max(r, 0) * Math.cos(a)];
  });
  g.uvs = g.uvs.map(([u], k) => [u, run[Math.floor(k / (segments + 1))] / (run.at(-1) || 1)]);
  return finish(g.points, g.uvs, g.tris, { crease });
}

/** Cylinder or cone on the Y axis, centered. `bevel` rounds the rims, `radiusTop: 0` makes a cone. */
export function cylinder(radius, height, { radiusTop = radius, bevel = 0, segments = 48 } = {}) {
  const h = height / 2, b = Math.min(bevel, h, radius, radiusTop || Infinity);
  const outline = [[0, -h], [radius, -h], [radiusTop, h], [0, h]];
  return lathe(b > 0 ? roundCorners(outline, b) : outline, { segments });
}

export function capsule(radius, height, { segments = 40 } = {}) {
  const h = Math.max(height / 2 - radius, 0), n = Math.ceil(segments / 4), p = [];
  for (let i = 0; i <= n; i++) { const a = (i / n - 1) * 90 * RAD; p.push([radius * Math.cos(a), -h + radius * Math.sin(a)]); }
  for (let i = 0; i <= n; i++) { const a = (i / n) * 90 * RAD; p.push([radius * Math.cos(a), h + radius * Math.sin(a)]); }
  p[0][0] = p.at(-1)[0] = 0;
  return lathe(p, { segments });
}

/** Ring lying flat in the XZ plane. */
export function torus(radius, tube, { segments = 64, sides = 24 } = {}) {
  const g = grid(segments, sides, (u, v) => {
    const a = u * TAU, b = v * TAU, r = radius + tube * Math.cos(b);
    return [r * Math.sin(a), tube * Math.sin(b), r * Math.cos(a)];
  });
  return finish(g.points, g.uvs, g.tris, { crease: 180 });
}

/** Moves an open profile sideways by `distance`: outwards for a lathe profile that starts at the bottom center. */
export function offset(profile, distance) {
  return profile.map((p, i) => {
    const a = profile[Math.max(i - 1, 0)], b = profile[Math.min(i + 1, profile.length - 1)];
    const e1 = norm([p[0] - a[0], p[1] - a[1], 0]), e2 = norm([b[0] - p[0], b[1] - p[1], 0]);
    const n1 = i ? [e1[1], -e1[0]] : [e2[1], -e2[0]], n2 = i < profile.length - 1 ? [e2[1], -e2[0]] : n1;
    const s = distance / Math.max(1 + n1[0] * n2[0] + n1[1] * n2[1], 0.5);
    return [p[0] + (n1[0] + n2[0]) * s, p[1] + (n1[1] + n2[1]) * s];
  });
}

/**
 * Closed lathe profile of a thin layer on part of another profile: gold rims, painted bands, inlays, labels.
 * It stands out by `height` and reaches `depth` into the body, so that the two never flicker.
 */
export const band = (part, height, depth = height * 3) => {
  const p = [...offset(part, height), ...offset(part, -depth).reverse()];
  return [...p, p[0]];
};

/** Largest radius of a lathe profile at height y: where a handle or a knob has to touch. */
export function radiusAt(profile, y) {
  let r = 0;
  for (let i = 1; i < profile.length; i++) {
    const [a, b] = [profile[i - 1], profile[i]];
    if (y < Math.min(a[1], b[1]) || y > Math.max(a[1], b[1])) continue;
    r = Math.max(r, a[1] === b[1] ? Math.max(a[0], b[0]) : lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1])));
  }
  return r;
}

/** Rounds the inner corners of an open profile, or every corner of a closed outline. */
export function roundCorners(points, radius, { segments = 5, closed = false } = {}) {
  const out = [], n = points.length;
  points.forEach((p, i) => {
    if (!closed && (i === 0 || i === n - 1)) return out.push(p);
    const a = points[(i + n - 1) % n], b = points[(i + 1) % n];
    const da = Math.hypot(a[0] - p[0], a[1] - p[1]), db = Math.hypot(b[0] - p[0], b[1] - p[1]);
    if (!da || !db) return;
    const r = Math.min(radius, da * 0.499, db * 0.499);
    const s = lerp(p, a, r / da), e = lerp(p, b, r / db);
    for (let k = 0; k <= segments; k++) { const t = k / segments; out.push(lerp(lerp(s, p, t), lerp(p, e, t), t)); }
  });
  return out.filter((p, i) => i === 0 || gapOf(p, out[i - 1]) > 1e-9);
}

// ---------------------------------------------------------------- curves, tubes, surfaces

/** Smooth curve through 2D or 3D points (centripetal-like Catmull-Rom). */
export function spline(points, { closed = false, steps = 12 } = {}) {
  const n = points.length, at = (i) => closed ? points[(i + n) % n] : points[clamp(i, 0, n - 1)], out = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) for (let s = 0; s < steps; s++) {
    const t = s / steps, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    out.push(b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)));
  }
  if (!closed) out.push(points[n - 1]);
  return out;
}

/**
 * Sweeps a circle, or a 2D `profile` outline, along a 3D path: handles, cables, wires, stems, frames, straps.
 * `radius` may be a function of the position 0..1 along the path. `caps`: 'round', 'flat' or 'none'.
 */
export function tube(path, radius = 1, { closed = false, sides = 20, profile, caps = 'round', crease = 35 } = {}) {
  path = path.filter((p, i) => i === 0 || len(sub(p, path[i - 1])) > 1e-9);
  if (closed && len(sub(path[0], path.at(-1))) < 1e-9) path = path.slice(0, -1);
  const n = path.length;
  if (n < 2) throw new Error('tube: the path needs at least two different points');
  const r = typeof radius === 'function' ? radius : () => radius;
  const outline = profile ?? Array.from({ length: sides }, (_, i) => [Math.cos(i / sides * TAU), Math.sin(i / sides * TAU)]);
  const tangent = (i) => closed ? norm(sub(path[(i + 1) % n], path[(i + n - 1) % n])) : norm(sub(path[Math.min(i + 1, n - 1)], path[Math.max(i - 1, 0)]));
  const T = path.map((_, i) => tangent(i)), place01 = lengths(path, closed);
  const start = Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [0, 0, 1];
  let N = [norm(sub(start, mul(T[0], dot(start, T[0]))))];
  const carry = (v, t) => norm(sub(v, mul(t, dot(v, t))));
  for (let i = 1; i < n; i++) N.push(carry(N[i - 1], T[i]));
  let twist = 0;
  if (closed) { const end = carry(N[n - 1], T[0]); twist = Math.atan2(dot(cross(end, N[0]), T[0]), dot(end, N[0])); }
  const rings = [];
  const ring = (i, t, scale = 1, push = 0) => {
    const k = i % n, angle = twist * (i / n), B = cross(T[k], N[k]), R = r(t);
    // the last ring of a closed path uses frame 0, which already contains the full twist
    const [c, s] = i === n ? [1, 0] : [Math.cos(angle), Math.sin(angle)];
    const X = add(mul(N[k], c), mul(B, s)), Y = cross(T[k], X), C = add(path[k], mul(T[k], push * R));
    rings.push(outline.map(([x, y]) => add(C, add(mul(X, x * R * scale), mul(Y, y * R * scale)))));
  };
  const CAP = 6;
  if (!closed && caps === 'flat') ring(0, 0, 0);
  if (!closed && caps === 'round') for (let k = 0; k < CAP; k++) { const a = k / CAP * Math.PI / 2; ring(0, 0, Math.sin(a), -Math.cos(a)); }
  for (let i = 0; i < n + (closed ? 1 : 0); i++) ring(i, place01[i]);
  if (!closed && caps === 'round') for (let k = CAP - 1; k >= 0; k--) { const a = k / CAP * Math.PI / 2; ring(n - 1, 1, Math.sin(a), Math.cos(a)); }
  if (!closed && caps === 'flat') ring(n - 1, 1, 0);
  return skin(rings, lengths(outline, true), crease);
}

/** Closed rings of points to a mesh; v runs by the distance between the ring centers. */
function skin(rings, us, crease) {
  const n = rings[0].length, g = grid(us, lengths(rings.map((r) => mul(r.reduce(add), 1 / n))), (_u, _v, i, j) => rings[j][i % n]);
  return finish(g.points, g.uvs, g.tris, { crease });
}

/**
 * Skin over a row of closed 3D outlines with equal point counts: spoons, blades, shoes, boats, bottles that are not
 * round. The ends are closed; let an end outline shrink to a point for a rounded one.
 */
export function loft(rings, { crease = 35, caps = true } = {}) {
  const n = rings[0].length;
  if (rings.length < 2 || rings.some((r) => r.length !== n)) throw new Error('loft: needs at least two outlines with the same number of points');
  const middle = (r) => new Array(n).fill(mul(r.reduce(add), 1 / n));
  const all = caps ? [middle(rings[0]), ...rings, middle(rings.at(-1))] : rings;
  const widest = rings.reduce((a, b) => (around(b) > around(a) ? b : a));
  function around(r) { return r.reduce((s, p, i) => s + gapOf(p, r[(i + 1) % n]), 0); }
  return skin(all, lengths(widest, true), crease);
}

/**
 * Surface from fn(u, v) => [x, y, z] with u and v in 0..1: petals, leaves, cloth, terrain, sails, shells.
 * Give it a `thickness`: a viewer may hide the back of a single layer.
 */
export function surface(fn, { u = 32, v = 32, thickness = 0, crease = 60 } = {}) {
  const g = grid(u, v, fn);
  if (!thickness) return finish(g.points, g.uvs, g.tris, { crease, orient: false });
  const ids = weldIds(g.points), acc = new Map();
  for (const t of g.tris) {
    const n = cross(sub(g.points[t[1]], g.points[t[0]]), sub(g.points[t[2]], g.points[t[0]]));
    for (const i of t) acc.set(ids[i], add(acc.get(ids[i]) ?? [0, 0, 0], n));
  }
  const shift = (s) => g.points.map((p, i) => add(p, mul(norm(acc.get(ids[i])), s * thickness / 2)));
  const count = g.points.length, points = [...shift(1), ...shift(-1)];
  const tris = [...g.tris, ...g.tris.map(([a, b, c]) => [a + count, c + count, b + count])];
  // stitch the border: only edges that a single triangle uses
  const uses = new Map();
  const solid = g.tris.filter(([a, b, c]) => ids[a] !== ids[b] && ids[b] !== ids[c] && ids[a] !== ids[c]);
  for (const [a, b, c] of solid) for (const [p, q] of [[a, b], [b, c], [c, a]]) {
    const key = [ids[p], ids[q]].sort((x, y) => x - y).join();
    uses.has(key) ? uses.set(key, null) : uses.set(key, [p, q]);
  }
  for (const e of uses.values()) if (e) tris.push([e[0], e[0] + count, e[1] + count], [e[0], e[1] + count, e[1]]);
  return finish(points, [...g.uvs, ...g.uvs], tris, { crease, orient: false });
}

// ---------------------------------------------------------------- 2D outlines and extrusion

export const circle = (radius, segments = 48) => Array.from({ length: segments }, (_, i) => [radius * Math.cos(i / segments * TAU), radius * Math.sin(i / segments * TAU)]);
export const rect = (w, h, radius = 0, segments = 8) => {
  const p = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  return radius > 0 ? roundCorners(p, radius, { closed: true, segments }) : p;
};
export const star = (points, outer, inner) => Array.from({ length: points * 2 }, (_, i) => {
  const r = i % 2 ? inner : outer, a = i / (points * 2) * TAU + Math.PI / 2; return [r * Math.cos(a), r * Math.sin(a)];
});
export const gear = (teeth, outer, root) => Array.from({ length: teeth }, (_, i) =>
  [[root, -0.27], [outer, -0.14], [outer, 0.14], [root, 0.27]].map(([r, o]) => { const a = (i + o) / teeth * TAU; return [r * Math.cos(a), r * Math.sin(a)]; })).flat();

const area2 = (p) => p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * y; }, 0) / 2;
const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Triangulates an outline with holes. `outer` counter-clockwise, `holes` clockwise. Indices run over all points in order. */
function triangulate(outer, holes) {
  const pts = [outer, ...holes].flat();
  let loop = outer.map((_, i) => i), base = outer.length;
  const queue = holes.map((h) => { const ids = h.map((_, i) => base + i); base += h.length; return ids; })
    .sort((a, b) => Math.max(...b.map((i) => pts[i][0])) - Math.max(...a.map((i) => pts[i][0])));
  const edges = [loop, ...queue].flatMap((l) => l.map((a, i) => [a, l[(i + 1) % l.length]]));
  const crosses = (p, q, a, b) => turn(p, q, a) * turn(p, q, b) < 0 && turn(a, b, p) * turn(a, b, q) < 0;
  for (const hole of queue) {
    const pairs = hole.flatMap((h, hi) => loop.map((l, li) => ({ h, l, hi, li, d: Math.hypot(pts[h][0] - pts[l][0], pts[h][1] - pts[l][1]) }))).sort((a, b) => a.d - b.d);
    const bridge = pairs.find(({ h, l }) => !edges.some(([a, b]) => a !== h && a !== l && b !== h && b !== l && crosses(pts[h], pts[l], pts[a], pts[b])));
    if (!bridge) throw new Error('extrude: a hole is outside the outline or crosses it');
    edges.push([bridge.h, bridge.l]);
    loop = [...loop.slice(0, bridge.li + 1), ...hole.slice(bridge.hi), ...hole.slice(0, bridge.hi + 1), ...loop.slice(bridge.li)];
  }
  const tris = [];
  while (loop.length > 3) {
    let best = -1, fallback = -1;
    for (let i = 0; i < loop.length; i++) {
      const [a, b, c] = [loop[(i + loop.length - 1) % loop.length], loop[i], loop[(i + 1) % loop.length]];
      const t = turn(pts[a], pts[b], pts[c]);
      if (Math.abs(t) < 1e-18) { fallback = i; continue; }
      if (t < 0) continue;
      const same = (i, j) => pts[i][0] === pts[j][0] && pts[i][1] === pts[j][1];
      if (!loop.some((k) => !same(k, a) && !same(k, b) && !same(k, c) && turn(pts[a], pts[b], pts[k]) >= 0 && turn(pts[b], pts[c], pts[k]) >= 0 && turn(pts[c], pts[a], pts[k]) >= 0)) { best = i; break; }
    }
    const i = best >= 0 ? best : fallback;
    if (i < 0) throw new Error('extrude: the outline crosses itself');
    // a zero-area ear is kept, so that caps and walls share all points; finish() drops it if it is a duplicate
    tris.push([loop[(i + loop.length - 1) % loop.length], loop[i], loop[(i + 1) % loop.length]]);
    loop.splice(i, 1);
  }
  tris.push(loop);
  return tris;
}

function inset(poly, d) {
  const n = poly.length;
  return poly.map((p, i) => {
    const a = poly[(i + n - 1) % n], b = poly[(i + 1) % n];
    const e1 = norm([p[0] - a[0], p[1] - a[1], 0]), e2 = norm([b[0] - p[0], b[1] - p[1], 0]);
    const m = [-(e1[1] + e2[1]), e1[0] + e2[0]], k = 1 + e1[0] * e2[0] + e1[1] * e2[1];
    const s = d / Math.max(k, 0.3);
    return [p[0] + m[0] * s, p[1] + m[1] * s];
  });
}

/** Pushes a 2D outline (XY) to `depth` along Z, centered. Plates, letters, logos, gears, brackets, cookie shapes. */
export function extrude(outline, depth, { holes = [], bevel = 0, bevelSegments = 3, crease = 35 } = {}) {
  outline = distinct(outline); holes = holes.map(distinct);
  const loops = [area2(outline) < 0 ? [...outline].reverse() : outline, ...holes.map((h) => area2(h) > 0 ? [...h].reverse() : h)];
  const b = Math.min(bevel, depth / 2), rings = [];
  if (b > 0) for (let i = 0; i <= bevelSegments; i++) { const a = i / bevelSegments * Math.PI / 2; rings.push([b * (1 - Math.sin(a)), -depth / 2 + b * (1 - Math.cos(a))]); }
  else rings.push([0, -depth / 2]);
  rings.push(...rings.map(([d, z]) => [d, -z]).reverse());
  const points = [], uvs = [], tris = [];
  const box2 = bounds(loops[0].flatMap(([x, y]) => [x, y, 0]));
  const uvOf = ([x, y]) => [(x - box2.min[0]) / (box2.size[0] || 1), (y - box2.min[1]) / (box2.size[1] || 1)];
  const capLoops = loops.map((l) => inset(l, rings[0][0]));
  const flat = capLoops.flat();
  let cap;
  try { cap = triangulate(capLoops[0], capLoops.slice(1)); } catch (e) {
    throw new Error(b > 0 ? `${e.message}, or the bevel (${b}) is too large for it: it must be smaller than the corner radii and than half of the thinnest part` : e.message);
  }
  for (const [z, front] of [[-depth / 2, false], [depth / 2, true]]) {
    const base = points.length;
    for (const p of flat) { points.push([p[0], p[1], z]); uvs.push(front ? uvOf(p) : [1 - uvOf(p)[0], uvOf(p)[1]]); }
    for (const [a, c, d] of cap) tris.push(front ? [base + a, base + c, base + d, true] : [base + a, base + d, base + c, true]);
  }
  for (const loop of loops) {
    const n = loop.length, us = lengths(loop, true), levels = rings.map(([d, z]) => inset(loop, d).map(([x, y]) => [x, y, z])), base = points.length;
    levels.forEach((l, j) => { for (let i = 0; i <= n; i++) { points.push(l[i % n]); uvs.push([us[i], j / (levels.length - 1)]); } });
    for (let j = 0; j < levels.length - 1; j++) for (let i = 0; i < n; i++) {
      const a = base + j * (n + 1) + i, c = a + n + 1;
      tris.push([a, a + 1, c + 1], [a, c + 1, c]);
    }
  }
  return finish(points, uvs, tris, { crease, orient: false });
}

// ---------------------------------------------------------------- signed distance fields: organic shapes and booleans

/** Distance functions p => meters, negative inside. Combine them, then mesh the result with sdf(). */
export const sd = {
  sphere: (r, c = [0, 0, 0]) => (p) => len(sub(p, c)) - r,
  ellipsoid: (r, c = [0, 0, 0]) => (p) => {
    const q = sub(p, c), a = len([q[0] / r[0], q[1] / r[1], q[2] / r[2]]), b = len([q[0] / r[0] ** 2, q[1] / r[1] ** 2, q[2] / r[2] ** 2]);
    return b < 1e-9 ? -Math.min(...r) : a * (a - 1) / b;
  },
  box: (size, c = [0, 0, 0], radius = 0) => (p) => {
    const q = p.map((x, i) => Math.abs(x - c[i]) - size[i] / 2 + radius);
    return len(q.map((x) => Math.max(x, 0))) + Math.min(Math.max(...q), 0) - radius;
  },
  /** Limb between two points, with a different radius at each end if r2 is given. */
  capsule: (a, b, r1, r2 = r1) => (p) => {
    const ab = sub(b, a), t = clamp(dot(sub(p, a), ab) / (dot(ab, ab) || 1));
    return len(sub(p, add(a, mul(ab, t)))) - lerp(r1, r2, t);
  },
  cylinder: (r, h, c = [0, 0, 0]) => (p) => {
    const q = sub(p, c), a = Math.hypot(q[0], q[2]) - r, b = Math.abs(q[1]) - h / 2;
    return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0));
  },
  torus: (R, r, c = [0, 0, 0]) => (p) => { const q = sub(p, c); return Math.hypot(Math.hypot(q[0], q[2]) - R, q[1]) - r; },
  /** Joins shapes; k is the blend distance in meters. 0 gives a hard seam. */
  union: (k, ...fs) => (p) => fs.map((f) => f(p)).reduce((a, b) => smin(a, b, k)),
  subtract: (k, base, ...cuts) => (p) => cuts.reduce((d, f) => -smin(-d, f(p), k), base(p)),
  intersect: (k, ...fs) => (p) => -fs.map((f) => -f(p)).reduce((a, b) => smin(a, b, k)),
  shell: (f, thickness) => (p) => Math.abs(f(p)) - thickness / 2,
  mirrorX: (f) => (p) => f([Math.abs(p[0]), p[1], p[2]]),
  move: (f, position, rotation) => (p) => f(unrotate(sub(p, position), rotation)),
};
const smin = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
const unrotate = (p, r) => r ? rotate(rotate(rotate(p, [0, 0, -r[2]]), [0, -r[1], 0]), [-r[0], 0, 0]) : p;

/**
 * Meshes a distance function inside `bounds: { min, max }`. `resolution` is the cell count of the longest side.
 * The result has no usable UVs, so give it a plain color.
 */
export function sdf(fn, { bounds: b, resolution = 72, crease = 50 }) {
  const size = sub(b.max, b.min), h = Math.max(...size) / resolution;
  const min = sub(b.min, [h, h, h]), n = size.map((s) => Math.ceil(s / h) + 3);
  const at = (i, j, k) => i + n[0] * (j + n[1] * k);
  const values = new Float64Array(n[0] * n[1] * n[2]);
  const point = (i, j, k) => [min[0] + i * h, min[1] + j * h, min[2] + k * h];
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) values[at(i, j, k)] = fn(point(i, j, k));
  const cell = new Map(), points = [], tris = [];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let sum = [0, 0, 0], hits = 0;
    for (let c = 0; c < 8; c++) for (let axis = 0; axis < 3; axis++) {
      if (c >> axis & 1) continue;
      const o = [c & 1, c >> 1 & 1, c >> 2 & 1], q = [...o]; q[axis] = 1;
      const va = values[at(i + o[0], j + o[1], k + o[2])], vb = values[at(i + q[0], j + q[1], k + q[2])];
      if ((va < 0) === (vb < 0)) continue;
      const e = [...o]; e[axis] = va / (va - vb); sum = add(sum, e); hits++;
    }
    if (!hits) continue;
    let p = point(i + sum[0] / hits, j + sum[1] / hits, k + sum[2] / hits);
    for (let s = 0; s < 2; s++) { // pull onto the surface, at most half a cell
      const d = fn(p), e = h * 0.05;
      const g = norm([fn([p[0] + e, p[1], p[2]]) - fn([p[0] - e, p[1], p[2]]), fn([p[0], p[1] + e, p[2]]) - fn([p[0], p[1] - e, p[2]]), fn([p[0], p[1], p[2] + e]) - fn([p[0], p[1], p[2] - e])]);
      p = sub(p, mul(g, clamp(d, -h / 2, h / 2)));
    }
    cell.set(at(i, j, k), points.length); points.push(p);
  }
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const v = values[at(i, j, k)] < 0;
    for (const [w, a, c] of [[at(i + 1, j, k), at(0, 1, 0), at(0, 0, 1)], [at(i, j + 1, k), at(0, 0, 1), at(1, 0, 0)], [at(i, j, k + 1), at(1, 0, 0), at(0, 1, 0)]]) {
      if (v === values[w] < 0) continue;
      const o = at(i, j, k), quad = [o - a - c, o - c, o, o - a].map((x) => cell.get(x));
      if (quad.includes(undefined)) continue;
      const [q0, q1, q2, q3] = v ? quad : [quad[0], quad[3], quad[2], quad[1]];
      tris.push([q0, q1, q2], [q0, q2, q3]);
    }
  }
  if (!tris.length) throw new Error('sdf: nothing inside the bounds');
  for (let a = 0; a < 3; a++) for (const p of points) if (p[a] < b.min[a] - h * 0.6 || p[a] > b.max[a] + h * 0.6) throw new Error('sdf: the shape reaches the edge of its bounds; enlarge them');
  return finish(points, null, tris, { crease, orient: false });
}

// ---------------------------------------------------------------- randomness that repeats

/** Seeded random numbers 0..1, so that a rebuild gives the same object. */
export function random(seed = 1) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 ^ 0x5bd1e995); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };

/** Smooth value noise, -1..1, with features about 1 unit wide: scale the input. */
export function noise([x, y, z = 0]) {
  const [i, j, k] = [x, y, z].map(Math.floor), [u, v, w] = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t));
  const c = (a, b, d) => hash(i + a, j + b, k + d);
  return 2 * lerp(lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), v), lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), v), w) - 1;
}
/** Several octaves of noise(), for rock, wood, clouds and dirt. */
export const fbm = (p, octaves = 4) => { let s = 0, a = 0.5; for (let o = 0; o < octaves; o++) { s += a * noise(p.map((x) => x * 2 ** o + o * 17.3)); a /= 2; } return s; };
