---
name: vision-object
description: >-
  Creates a 3D object as a USDZ file from a description, purely with Node.js
  code and without Blender: for Apple Vision Pro, AR Quick Look on iPhone and
  iPad, RealityKit, or a rotating model on a web page. Models the geometry,
  materials, textures and optional looping animation, validates the file for
  Apple devices and checks rendered previews. Use it whenever the user wants a
  USDZ, USD or AR model, a "3D object for Vision Pro", "something I can place in
  my room", or an existing vision-object scene changed, even if they do not name
  the format. Not for diagrams or still pictures, and not for work inside Blender.
argument-hint: "<what to build, e.g. a 30 cm brass desk lamp> [output.usdz] [--iterate 2]"
allowed-tools:
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/vision-object/scripts/check-tools.mjs")
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/vision-object/scripts/build.mjs" *)
---

# Vision Object

Build the object described here as a `.usdz` file:

<request>
$ARGUMENTS
</request>

`--iterate <n>` in the request sets how many rounds of evaluating and improving follow the first version (section 5). The default is 2; `--iterate 0` stops after the first sound version. It may stand anywhere and is not part of the description. If its value is not a whole number from 0 up, say so and use 2.

If the rest of the request is empty, take the object from the conversation; if there is none, ask what to build.

You write a scene file (`<name>.mjs`) that describes the object in code. The bundled builder turns it into a USDZ, validates it and renders previews, which you evaluate and improve on. Everything runs in Node.js. Do not use Blender, its MCP tools, three.js or npm packages, even if they are available: the user wants a file that can be rebuilt from its source with nothing but Node.js.

## 1. Check the tools

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/vision-object/scripts/check-tools.mjs"
```

If it does not print `Ready`, **stop here**. Tell the user which tools are missing and give them the install instructions from the output. If `node` itself is not found, the message is: install Node.js 20 or later from https://nodejs.org. Do not install anything yourself, do not write the scene file, and do not work around a missing tool: without validation and a preview nobody knows whether the file works. The user can call the skill again after installing.

## 2. Plan the object

Decide before writing code, and settle open points yourself; ask only if two readings would give entirely different objects.

- **Real size.** AR shows the object at true scale, so a mug is 0.1 m high, not 1 m. Use the size in the request, otherwise that of the real thing.
- **Parts.** What makes this object recognizable at a glance, and which details does a careful maker add: rims, feet, screws, seams, a handle that really enters the body? Six to thirty parts suit most objects.
- **Shape per part.** Choose the generator from the table in the reference.
- **Materials.** Three to six, with distinct roughness. Pure black, pure white and one roughness everywhere look like plastic.
- **Animation**, only if asked for or if the object is defined by its motion.

## 3. Write the scene file

Read `${CLAUDE_PLUGIN_ROOT}/skills/vision-object/references/toolkit.md` first: it has the full API, and option names that are not in it are errors.

Put `<name>.mjs` where the USDZ goes: the path in the request, otherwise the current directory. If a file of that name exists and is not the one being changed, take another name.

```js
export default ({ Scene, lathe, tube, spline, roundCorners }) => {
  const scene = new Scene('Mug', { fit: { height: 0.095 } });
  const glaze = scene.material('Glaze', { color: '#2f5d62', roughness: 0.25, clearcoat: 0.6 });

  const R = 0.04, H = 0.095, WALL = 0.004;            // name the sizes that parts share
  const wall = [[0, 0], [R - 0.004, 0], [R, 0.006], [R, H], [R - WALL, H], [R - WALL, WALL], [0, WALL]];
  scene.mesh('Body', lathe(roundCorners(wall, 0.0018)), glaze);

  const grip = spline([[R - 0.003, 0.075, 0], [R + 0.026, 0.07, 0], [R + 0.026, 0.032, 0], [R - 0.003, 0.024, 0]]);
  scene.mesh('Handle', tube(grip, 0.005, { caps: 'flat' }), glaze);   // ends inside the wall: no gap, nothing pokes through
  return scene;
};
```

What separates a good object from a pile of primitives:

- Let touching parts overlap by about a millimeter, but less than the wall is thick. Exactly flush faces flicker, and gaps show as floating parts. For thin layers such as a gold rim use `band`.
- Round the edges (`radius`, `bevel`, `roundCorners`). The highlight on an edge is what makes a thing look real.
- Derive positions from named sizes, not from numbers typed twice, so that a change keeps everything attached.
- Give every open or thin part a wall thickness. The back of a single layer is invisible on most devices.
- Use a small, seeded irregularity for natural things: `random(seed)`, `noise`, `displace`.

## 4. Build the first version

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/vision-object/scripts/build.mjs" lamp.mjs -o lamp.usdz --preview <temp dir>/lamp-v0.png --parts
```

Keep previews in a temporary or scratch directory. **Open the picture with the Read tool.** It shows the object from the front, front right, back left and above. `--parts` lists where every part is, which helps to find misplaced ones. Fix what is plainly broken (errors, a failed check, a part in the wrong place) until there is a sound first version. That is version 0, and it does not count as an iteration.

## 5. Iterate: evaluate, then improve

Do as many rounds as `--iterate` says. One round is:

1. **Keep the current version**: copy the scene file to `<temp dir>/<name>-v<n>.mjs`, with n = 0 for the first version, so that a round that makes things worse can be undone.
2. **Look closely.** Render the areas that carry the object, several in one picture:

   ```bash
   node ".../build.mjs" lamp.mjs -o lamp.usdz --preview <temp dir>/lamp-v0-close.png --width 2000 --view 30,15,@Shade --view 200,20,2.5,@Base --view -40,35
   ```

   A view is azimuth, elevation, an optional zoom, and the name of the part to look at (or a point as fractions of the bounding box, `30,15,3,0.5,0.9,0.5`). The front faces +Z, azimuth 0. Stay about 12 degrees off the straight axes: seen exactly head-on, glossy flat faces turn white from the lamp at the camera. Most faults are too small for the four-view picture: gaps at joints, parts poking through, faceted shading, missing edges.
3. **Evaluate as a critic who did not build it.** Go through the request word by word, then through these points, and write down what you see, not what the code intends:
   - *Request:* is every named property there: kind, count, color, size, text, motion?
   - *Recognition:* would a stranger name the object at once? Compare its proportions with the real thing.
   - *Construction:* does every part touch what holds it, without gaps or poking through? Would it stand?
   - *Form:* are there soft edges, varying thickness, characteristic curves, or only plain primitives?
   - *Material:* does each surface read as its material, with distinct roughness and color?
   - *Detail:* what would a careful maker add that is still missing? Does the back look finished?
   - every `WARNING` of the build that is not intended
4. **Improve.** Tell the user in one or two lines what the evaluation found. Fix the faults first, then make the one to three changes that raise the quality most: a better form or a missing characteristic part counts for more than another row of rivets. Keep what the user asked for; do not add things that change the object.
5. **Rebuild and compare** with the picture before. If something got worse, undo that change; if a good change has a flaw, repair it now and do not carry it into the next round.

If an evaluation finds no fault and nothing worth improving, stop early and say so; changes for their own sake make objects worse. The repairs of a round belong to it, also in the last one.

For an animated object add `--times 0,0.5,1,1.5` to at least one build. It shows these seconds from the first `--view`, so choose the side where the motion is, and include two close moments (0 and 0.2) to see direction and speed. The last moment must lead back into the first, because viewers loop it.

The preview has no shadows or refraction, and metals look darker than in a real room. Judge form, color and placement by it, and do not change a correct material because of that.

## 6. Report

Finished means: the last build printed `usdchecker --arkit: passed`, and you have looked at the four standard views of that very version. Then tell the user briefly:

- the path of the `.usdz` and its real size in cm, and the path of the `.mjs` they can change and rebuild
- what each iteration improved, one line per round
- what you decided for them, and any part of the request that is simplified or missing
- how to see it: on a Mac select the file and press space; on iPhone, iPad or Vision Pro send it by AirDrop or open it in Files
- for an app or a web page only: the matching lines from "Using the file" in the reference
