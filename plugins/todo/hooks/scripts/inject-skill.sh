#!/bin/bash
# Todo Skill Injection Hook (PreToolUse, Read|Write|Edit)
# Points Claude at the todo-format skill when it touches a todo task file.

# Claude Code passes the tool call as JSON on stdin.
FILE_PATH=$(jq -r '.tool_input.file_path // .tool_input.path // ""' 2>/dev/null)

case "$FILE_PATH" in
  */todo/open/* | */todo/wip/* | */todo/done/*)
    # additionalContext reaches Claude; systemMessage is only shown to the user.
    cat << 'EOF'
{
  "hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "additionalContext": "Working with a todo task file. Follow the todo:todo-format skill: header format (Status/Priority/Assignee/Created/Branch), Tasks checklist with [ ]/[x], Implementation Log entries with timestamps (YYYY-MM-DD HH:MM), dependencies by ID only."
  }
}
EOF
    ;;
esac
exit 0
