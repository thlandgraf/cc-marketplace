# todo

Claude Code plugin for task management in plain files. Every task is a Markdown file that moves through `todo/open/`, `todo/wip/` and `todo/done/`, with its own git branch and a log of what was done.

## Install

```
/plugin marketplace add thlandgraf/cc-marketplace
/plugin install todo@digital-dividend-marketplace
```

The hooks need `bash` and `jq`.

## Skills

| Skill | What it does |
|---|---|
| `/todo:add <description>` | Creates a task in `todo/open/` with the next ID, asks for priority and dependencies |
| `/todo:start [ID]` | Moves the task to `todo/wip/`, creates its branch and assigns it to you. Needs a clean working tree |
| `/todo:update` | Logs progress from the git diff and the session |
| `/todo:done [ID]` | Finishes the log and moves the task to `todo/done/` |
| `todo-format` | The file format, which Claude uses by itself |

The plugin never commits for you.

## Hooks

At session start it shows how many tasks are open, in progress and done. When Claude touches a task file, a hook reminds it of the format.
