# Toolkit of the scene file

`export default (toolkit) => scene`. The function gets everything below as one object; destructure what you need. It may be `async`. Node.js built-ins can be imported as usual.

Meters, Y up, front towards +Z, rotations in degrees (about X, then Y, then Z). Wrong option names in scenes, nodes and materials throw an error.

- [Which generator for which shape](#which-generator-for-which-shape)
- [Scene and nodes](#scene-and-nodes)
- [Materials and textures](#materials-and-textures)
- [Solids](#solids) · [Curves and surfaces](#curves-and-surfaces) · [Flat outlines](#flat-outlines) · [Organic shapes and booleans](#organic-shapes-and-booleans)
- [Working on geometry](#working-on-geometry)
- [Animation](#animation)
- [Interactions](#interactions)
- [Using the file](#using-the-file)
- [Limits](#limits)

## Which generator for which shape

| Shape | Use |
|---|---|
| Round about an axis: cup, bottle, vase, lamp shade, wheel, knob, column | `lathe` |
| Follows a path: handle, cable, pipe, stem, wire frame, leg, tentacle | `tube`, with a radius function if it tapers |
| Long with a changing cross-section: spoon, blade, shoe, boat, fuselage | `loft` |
| Gold rim, painted band, inlay on something round | `lathe(band(...))` |
| Flat with an outline: plate, gear, letter, logo, bracket, guitar body | `extrude` |
| Housings, furniture, books, bricks | `box` with `radius` |
| Animals, figures, fruit, soft or carved things, holes through solids | `sdf` with `sd.*` |
| Thin and curved: petal, leaf, cloth, sail, terrain | `surface` with `thickness` |
| Rock, bark, dents | a solid with `displace` and `noise` |
| Fine relief: weave, brushed metal, leather, wood pores | `normalMap`, not geometry |

## Scene and nodes

```js
const scene = new Scene('Desk Lamp', { fit: { height: 0.42 }, ground: true, duration: 0, fps: 30 });
```

- `fit`: scales the finished object to `{ height }`, `{ width }`, `{ depth }` or `{ max }` in meters. With it you may model in any convenient unit; without it, model in meters. All lengths in this reference are then in your unit. It scales everything together: if the user gave the size of one part, such as a cup on a saucer, leave `fit` out and model in meters, or in millimeters inside `scene.group('All', { scale: 0.001 })`.
- `ground` (default `true`): puts the lowest point on the floor and centers the object, which is what AR placement expects. It centers the bounding box; if a pot should stand in the middle despite a lopsided plant, use `false`, model from y = 0 upwards and put the pot at x = z = 0.

```js
scene.mesh(name, geometry, material, { position, rotation, scale, animate, doubleSided, hidden });  // a visible part
const arm = scene.group(name, { position, rotation, scale, animate });                      // a joint or unit
arm.mesh(...); arm.group(...);                                                              // relative to it
```

`scale` is a number or `[x, y, z]`. Rotation happens about the node's own origin: to turn a part about a hinge, put a group at the hinge and the part inside it. `rotation: [90, 0, 0]` turns a part with a Y axis (`cylinder`, `lathe`, `torus`) to face the front, `[0, 0, -90]` to point to +X.

The builder warns about floating parts, but it only compares bounding boxes. A leaf beside its stem, or one loose rivet in a `merge`, is found only by looking.

## Materials and textures

```js
scene.material(name, { color, roughness, metallic, opacity, emissive, clearcoat, clearcoatRoughness, ior, opacityThreshold, normal, occlusion })
```

Colors are `'#rrggbb'` or `[r, g, b]` in 0..1, as seen on screen. Defaults: gray, `roughness: 0.5`, `metallic: 0`. Every value may also be a texture.

| Look | Values |
|---|---|
| Polished metal / brushed metal | `metallic: 1`, roughness 0.15 / 0.4; steel `#c9cdd2`, brass `#d9a441`, copper `#c8764a`, gold `#e6b54a` |
| Glazed ceramic, car paint | roughness 0.25 to 0.4, `clearcoat: 0.6` to `1` |
| Plastic glossy / matte | roughness 0.3 / 0.6 |
| Wood, stone, clay, paper | roughness 0.7 to 0.95, with a color texture |
| Rubber, cloth | roughness 0.9 to 1, dark colors not below `#1c1c1c` |
| Glass | `opacity: 0.25`, `roughness: 0.03`, a faint tint; there is no refraction |
| Lamp, screen, LED | `emissive` with the light color, `color` dark |

Metal is either 0 or 1; values in between look dirty.

```js
texture(512, 512, (u, v) => mix('#8a5a34', '#5e3a1f', someValue01), { repeat: [1, 1] })  // returns a color
texture(256, 256, (u, v) => 0.4 + 0.3 * v)                                                // a number, for roughness, metallic, occlusion
normalMap(256, 256, (u, v) => height01, { strength: 1, repeat: [6, 6] })                 // must be periodic if repeated
image('label.png')                                                                       // .png or .jpg file; relative to the current directory
```

The textures of one material may have two different `repeat`s, not more. `u` runs to the right, `v` up, both 0..1. `mix(a, b, t)` blends two colors. `lathe`: u runs around, v along the profile by its length, hidden parts included, so another bottom or back shifts the texture. `tube`, `loft`: u around the outline, v along the path, both by length; on the sides of an `extrude` u is the outline. If writing appears mirrored, use `1 - u`. `box`: each side has the full texture, upright. `extrude`: front and back have the full texture. `surface`: the u and v of its function; both sides share them, so a different underside needs a second surface close below. Letters and labels are easiest as a texture on a thin `box` or as an `extrude`d outline; there is no font support, so draw letters as outlines or strokes (`tube`) or use an image.

Wood grain: `texture(512, 512, (u, v) => mix('#a9744a', '#6b4226', 0.5 + 0.5 * Math.sin(40 * (u + 0.15 * fbm([u * 3, v * 12, 0])))))`.

## Solids

All are centered on their origin, except `lathe`, which uses the y values as given.

```js
box(width, height, depth, { radius: 0, segments: 4 })
sphere(radius, { segments: 48 })                       // ellipsoid: scale the node
cylinder(radius, height, { radiusTop, bevel: 0, segments: 48 })   // axis Y; radiusTop: 0 is a cone
capsule(radius, height, { segments: 40 })              // height includes the ends
torus(radius, tubeRadius, { segments: 64, sides: 24 }) // lies flat, axis Y
lathe([[radius, y], ...], { segments: 64, arc: 360, crease: 35 })
```

A `lathe` profile of a solid starts and ends at radius 0. For a vessel it goes from the bottom center outwards, up the outside, over the rim, down the inside and back to the center. `roundCorners(profile, 0.002)` rounds its corners; `spline(points)` makes a flowing curve. An `arc` below 360 leaves open ends. A profile that closes on itself away from the axis gives a ring.

```js
roundCorners(profile, radius)      // the radius is limited to half of the shorter neighboring segment: round before adding fine curves
offset(profile, distance)          // moved sideways, positive is outwards
band(partOfProfile, height, depth) // closed ring profile of a thin layer that follows the body and is anchored in it
radiusAt(profile, y)               // outer radius at a height: where a handle has to touch
```

Gold rim: `lathe(band(profile.slice(i, j), 0.00015, 0.0006))`, with the points of the rim from the profile of the cup. Keep `depth` below half of the wall thickness.

`crease` is the angle in degrees up to which neighboring faces are shaded as one smooth surface.

## Curves and surfaces

```js
spline(points, { closed: false, steps: 12 })           // smooth curve through 2D or 3D points
tube(path, radius, { closed: false, sides: 20, profile, caps: 'round', crease: 35 })
loft([outline, outline, ...], { crease: 35, caps: true })
surface((u, v) => [x, y, z], { u: 32, v: 32, thickness: 0.001, crease: 60 })
```

- `loft` puts a skin over closed 3D outlines with equal point counts, for example `circle(1, 24).map(([x, y]) => [x * w, y * h, z])` for a row of `z`. The ends are closed; shrink the last outlines for a rounded end.
- `u` and `v` are step counts, or lists of positions such as `[0, 0.1, 0.5, 1]` where detail is uneven. Rows may shrink to a point.
- Split leaves, feathers and wings: a `surface` whose half width depends on v. For a cut, let the width drop to near the midrib within a few close `v` stops and come back. For a hole, build two halves that part around it.

- `radius` may be a function of the position 0..1 on the path: `(t) => 0.01 * (1 - 0.7 * t)`.
- `caps`: `'round'` (reaches one radius beyond the path), `'flat'` (ends with it; for ends inside a thin wall), `'none'`.
- `profile`: a counter-clockwise 2D outline instead of the circle, multiplied by `radius`. For a strap: `rect(8, 1)` with radius 0.002 gives 16 x 2 mm. At the start of the path its x points up and its y sideways (for a vertical path x points to +Z); from there it is carried along without twisting. Check it in the preview.

## Flat outlines

```js
extrude(outline, depth, { holes: [outline, ...], bevel: 0, bevelSegments: 3, crease: 35 })
circle(radius, segments)  rect(width, height, cornerRadius, segmentsPerCorner = 8)  star(points, outer, inner)  gear(teeth, outerRadius, rootRadius)
roundCorners(outline, radius, { closed: true, segments: 5 })
resample(points, n, { closed: false })     // the same 2D or 3D line with evenly spaced points
along(points, t, { closed: false })        // { position, direction } at 0..1 of its length: stitches, links, rivets on a curve
```

Large corners need more segments. `offset` moves an open 2D line, so `[...offset(line, w), ...offset(line, -w).reverse()]` is a band along it: a smile, a stripe, a stroke of a letter.

An outline is a list of `[x, y]` that does not cross itself. The result stands upright facing +Z; for a plate on the table use `rotation: [-90, 0, 0]`. Keep `bevel` smaller than half of the thinnest part of the outline, and smaller than the radii of rounded corners. Move a hole by mapping its points.

## Organic shapes and booleans

A distance function returns for a point how far it is from the surface, negative inside. Combine such functions, then mesh the result:

```js
const body = sd.union(0.02,                                   // 2 cm soft blend
  sd.ellipsoid([0.05, 0.06, 0.05]),
  sd.sphere(0.035, [0, 0.08, 0.01]),
  sd.mirrorX(sd.capsule([0.03, -0.03, 0.02], [0.05, -0.06, 0.04], 0.014, 0.01)));   // both legs
scene.mesh('Body', sdf(body, { bounds: { min: [-0.08, -0.09, -0.08], max: [0.08, 0.13, 0.08] }, resolution: 72 }), fur);
```

```js
sd.sphere(r, center)          sd.ellipsoid([rx, ry, rz], center)      sd.box([w, h, d], center, cornerRadius)
sd.capsule(a, b, r1, r2)      sd.cylinder(r, height, center)          sd.torus(R, r, center)
sd.union(k, ...shapes)        sd.subtract(k, base, ...cuts)           sd.intersect(k, ...shapes)
sd.shell(shape, thickness)    sd.mirrorX(shape)                       sd.move(shape, position, rotation)
(p) => sd.sphere(0.05)(p) + 0.002 * noise(p.map((x) => x * 80))      // your own
```

`k` is the blend distance in meters; 0 gives a sharp seam. `bounds` must contain the whole shape. `resolution` is the number of cells on the longest side: 48 to 72 for soft shapes, up to 120 for carved ones. Triangles grow with its square and time with its cube. Details smaller than about two cells vanish, so make eyes and buttons separate meshes. The shapes have no UVs: use plain colors, one mesh per color.

## Working on geometry

A geometry is `{ positions, normals, uvs, indices }`: flat arrays, triangles, counter-clockwise from outside. You may change `uvs` by hand; after changing `positions` call `smooth`. Attach things to a rounded `box` only within its flat area, size / 2 minus `radius`.

```js
place(geometry, { position, rotation, scale })   // bakes a transform
merge(a, b, [c, d])                              // one mesh from many: rivets, keys, grass, leaves
displace(geometry, (point, normal) => meters)    // moves the surface along its normal
smooth(geometry, creaseDegrees)                  // recomputes normals
random(seed)                                     // returns a function giving 0..1
noise([x, y, z])   fbm([x, y, z], octaves)       // -1..1, features about 1 unit wide, so multiply small coordinates
lerp(a, b, t)  clamp(x, lo, hi)  smoothstep(lo, hi, x)  add  sub  mul  dot  cross  norm  len
```

Many copies of one part belong in one `merge`: every mesh costs a draw call.

## Animation

```js
const scene = new Scene('Windmill', { duration: 4 });
scene.group('Rotor', { position: [0, 2, 0.4], animate: { rotation: (t) => [0, 0, t / 4 * 360] } });
```

`animate` has functions of the time in seconds for `position`, `rotation` and `scale`; each replaces the fixed value of that name. The viewer loops, so the value at `duration` must match the one at 0, or differ by full turns. Only whole nodes move; there is no bending of a mesh, so build a bending thing from segments in nested groups.

## Interactions

```js
scene.interaction(name, trigger, ...actions)       // the actions run one after the other
```

| Trigger | |
|---|---|
| `tap(node)` | tapped, or on Vision Pro looked at and pinched, or touched. A group reacts on all of its parts |
| `near(node, meters)` | the viewer comes closer than this; again only after going away |
| `start()` | the object was opened |

Every trigger that takes a node also takes a list of nodes, and in place of one trigger you may give a list of triggers.

| Action | |
|---|---|
| `pose(node, { position, rotation, scale }, { duration: 0.8, ease: 'inout' })` | moves to this pose. What you leave out is as in the scene, so `pose(lid)` returns it. Values as in the options of the node, not added to them |
| `spin(node, { turns: 1, axis: [0, 1, 0], duration: 1 })` | turns about its own origin; negative turns go backwards |
| `emphasize(node, 'bounce', { duration: 1, style: 'basic' })` | ends where it began: `pop`, `blink`, `bounce`, `flip`, `float`, `jiggle`, `pulse`, `spin`; style `basic`, `playful`, `wild` |
| `show(node, { duration: 0.4, motion: 'none', distance: 0 })`, `hide(...)` | motion `none`, `pop`, `moveAbove`, `moveBelow`, `moveLeft`, `moveRight`, `moveFront`, `moveBack`, `scaleUp`, `scaleDown`; distance in meters |
| `sound(clip, { from: node, gain: 1 })` | heard from the node |
| `faceViewer(node, { duration: 2 })` | turns the front (+Z) to the viewer |
| `play({ speed: 1 })` | plays the `animate` functions of the whole scene once; they then no longer run by themselves |
| `wait(seconds)`, `together(...actions)`, `sequence(...actions)`, `repeat(times, ...actions)` | `times` may be `Infinity` |

- `hidden: true` in the options of a node hides it until a `show`. It does not count for the size of the object. For a lamp that switches on, put a glowing copy, slightly larger, around the bulb and `show` it.
- `pose` and `spin` need the node's origin at the hinge or axis. A node with `animate` must not also be moved by an action: put one of the two on a group around it.
- An idle motion with `animate` runs on beside the interactions, unless one of them uses `play`.
- `near` measures from the middle of the node in real meters, whatever `fit` does.

Sounds are computed or come from a file; mono sounds best in space:

```js
const ding = tone(0.8, (t) => 0.6 * Math.exp(-6 * t) * Math.sin(2 * Math.PI * 880 * t));   // length in s, function of the time giving -1..1
const music = audioFile('music.m4a');                                                    // .m4a, .mp3, .wav; relative to the current directory
```

A bell needs partials that are no multiples (1, 2.76, 5.4), a knock is 30 ms of `random` noise with a low sine, a click 5 ms. Keep the sum below 1.

These are Apple's "preliminary" schemas. AR Quick Look on iPhone and iPad is what they were made for. On Vision Pro try it out; tapped nodes carry the component that visionOS needs for this. Preview on macOS 27 does not support them, and neither do other USD programs: they show the object at rest, including what is `hidden`.

## Using the file

- **Web page:** AR Quick Look needs a link with `rel="ar"` whose only child is an image: `<a rel="ar" href="lamp.usdz"><img src="lamp.jpg" alt="Lamp"></a>`. The server must send the type `model/vnd.usdz+zip`. `lamp.usdz#allowsContentScaling=0` keeps the visitor from resizing it.
- **App with RealityKit:** an animation does not start by itself: `if let a = entity.availableAnimations.first { entity.playAnimation(a.repeat()) }`.

## Limits

- Below 200000 triangles, about 60 meshes and 25 MB, so that it opens quickly on a phone; for a web page better below 80000. 100000 triangles take about 2 MB, plus textures. Textures of 512 or 1024 pixels are enough.
- No fonts, skeletons, physics, or lights inside the file. Light comes from the viewer's room; `emissive` glows but does not light other parts.
