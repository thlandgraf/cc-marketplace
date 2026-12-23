#!/bin/bash
# speclan-engineering dependency check
# Verifies the speclan plugin is installed and ships the frontmatter helper
# (scripts/spec-frontmatter.mjs). speclan-engineering
# reuses speclan's skills (speclan-format, speclan-query) and that helper for
# every read, create and status change, and cannot function without them.
# Emits a warning via systemMessage if speclan is missing or too old; stays
# silent when the dependency is satisfied.

# Same lookup the skills use: next to this plugin (marketplace checkout:
# ../speclan; plugin cache: ../../speclan/<version>), then the plugin dirs.
helper_found() {
    local root="${CLAUDE_PLUGIN_ROOT:-}"
    if [[ -n "$root" ]]; then
        for d in "$root/../speclan" "$root"/../../speclan/*; do
            [[ -f "$d/scripts/spec-frontmatter.mjs" ]] && return 0
        done
    fi
    return 1
}

check_speclan_installed() {
    local plugin_dirs=(
        "$HOME/.claude/plugins"
        "$HOME/.claude-plugins"
        ".claude-plugins"
    )
    for pdir in "${plugin_dirs[@]}"; do
        if [[ -d "$pdir" ]]; then
            if find "$pdir" -maxdepth 4 -type d -name "speclan" 2>/dev/null | grep -q .; then
                return 0
            fi
        fi
    done
    return 1
}

emit_warning() {
    local json_msg
    json_msg=$(printf '%s' "$1" | jq -Rs . 2>/dev/null || printf '"speclan-engineering: speclan plugin not found or too old."')
    cat << EOF
{
  "continue": true,
  "suppressOutput": false,
  "systemMessage": ${json_msg}
}
EOF
}

if helper_found; then
    cat << 'EOF'
{
  "continue": true,
  "suppressOutput": true
}
EOF
    exit 0
fi

if check_speclan_installed; then
    emit_warning "speclan-engineering needs the speclan plugin's frontmatter helper (scripts/spec-frontmatter.mjs), which was not found next to this plugin; the installed speclan may be too old or installed from another location. Update the speclan plugin from digital-dividend-marketplace (via /plugin)."
    exit 0
fi

emit_warning "speclan-engineering requires the speclan plugin, which does not appear to be installed. Install it with: /plugin install speclan@digital-dividend-marketplace"
