# vision-objects

Claude Code plugin that builds 3D objects as USDZ files for Apple Vision Pro, AR Quick Look on iPhone and iPad, and RealityKit. You describe the object, Claude models it in a Node.js script. Blender is not involved, and no npm packages are needed.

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

You get two files: the `.usdz`, and the `.mjs` it was built from. Ask for changes, or edit the script yourself; Claude rebuilds the object from it.

It can do solid and organic shapes, booleans, metal, glass and textured materials, and looping animation of parts. It cannot do fonts, skeletons, sound or physics.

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
