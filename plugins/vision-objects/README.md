# vision-objects

Claude Code plugin that builds 3D objects as USDZ files for Apple Vision Pro, AR Quick Look on iPhone and iPad, and RealityKit. You describe the object, Claude models it in a Node.js script.

**No Blender needed.** The skill writes the USDZ file directly instead of using Blender as a rendering pipeline. So there is no Blender to install and no Blender MCP server to set up and keep running.

<p align="center">
  <img src="../../_README.gfx/jewelled-egg.gif" width="680" alt="A blue enamel egg with a gold trellis opens its six petals, a golden bird rises out of it, turns and flaps its wings inside a ring of rubies, and the egg closes again">
</p>

<p align="center"><em>A jewelled egg with a golden bird: one <code>.usdz</code> file of 1.8 MB, modeled and animated in a Node.js script, rendered here with RealityKit</em></p>

## Why without Blender?

| | With Blender and Blender MCP | With this plugin |
|---|---|---|
| To set up | Blender, its MCP add-on, the MCP server and its entry in Claude Code | The plugin. Node.js and the OpenUSD tools must be there; current macOS versions already include the latter |
| While you work | Blender must be open and connected | Nothing runs in the background |
| The way to the file | Model in Blender, then export to USDZ | The script writes the USDZ directly |
| What Apple devices need | Depends on what the export carries over | Materials, animations and tap reactions are written for them, and every file is checked with `usdchecker --arkit` |

Blender remains the better choice for sculpting by hand, photorealistic rendering and characters with skeletons.

## Install

```
/plugin marketplace add thlandgraf/cc-marketplace
/plugin install vision-objects@digital-dividend-marketplace
```

## Skills

| Skill | What it does |
|---|---|
| `/vision-objects:vision-object <description>` | Models the object, writes `<name>.usdz`, validates it for Apple devices, then evaluates rendered previews and improves the object |

```
/vision-objects:vision-object a brass desk lamp, 42 cm high, with a green glass shade --iterate 3
```

`--iterate <n>` sets how often Claude evaluates its result and improves it after the first version. The default is 2, `--iterate 0` stops after the first version. More rounds give a better object and take longer.

`--interactive` (experimental) makes the object move and react: a chest opens when you tap it, a bell rings, something turns when you come closer. Animation, reactions and sound are all inside the `.usdz`; no app is needed.

```
/vision-objects:vision-object a small treasure chest, 20 cm wide, with gold coins inside --interactive
```

The reactions use Apple's preliminary USD schemas, made for AR Quick Look on iPhone and iPad. Preview on macOS 27 shows the object, but does not support interactions. Apple may still change these schemas.

You get one file, the `.usdz`. The Node.js script that generated it is deleted at the end, unless you add `--keep-source`.

### Keep the source if you want to refine the object

```
/vision-objects:vision-object a brass desk lamp, 42 cm high --keep-source
```

**Limitation without `--keep-source`:** the `.usdz` cannot be turned back into its script. In a later session Claude cannot change that object, only model it again from a description, and the result will look different.

**Recommendation:** add `--keep-source` whenever you plan to go on working on the object by hand or in several sessions. You then also get `<name>.mjs` beside the `.usdz`, and can

- ask Claude for a change: `/vision-objects:vision-object make the shade in lamp.mjs wider and matte`. It edits this script, so everything else stays as it is
- change sizes, colors or timing in the script yourself, and ask Claude to rebuild the `.usdz` from it
- put the script under version control and go back to an earlier version

Leave the flag out for objects that you need only once. A script that already existed is never deleted, with or without the flag.

It can do solid and organic shapes, booleans, metal, glass and textured materials, looping animation of parts, and reactions to tapping and coming closer, with sound. It cannot do fonts, skeletons or physics.

## Requirements

- Node.js 20 or later
- the OpenUSD command line tools `usdchecker`, `usdrecord` and `usdcat`

The skill checks for them first. If one is missing, it stops and tells you how to install it:

| System | Installation |
|---|---|
| macOS | Part of current macOS versions, in `/usr/bin`. Update macOS if they are missing |
| Arch Linux | `sudo pacman -S usd` |
| Fedora | `sudo dnf install usd` |
| Other Linux (x86_64), Windows | [Prebuilt OpenUSD binaries](https://developer.nvidia.com/usd), with their `scripts` folder on the `PATH` |

`pip install usd-core` is not enough: it does not contain these tools. The plugin is developed and tested on macOS.

[![Security: A — Skills Directory](https://www.skillsdirectory.com/api/skills/thlandgraf-vision-object/badge)](https://www.skillsdirectory.com/skills/thlandgraf-vision-object)
