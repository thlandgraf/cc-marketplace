#!/bin/bash
# Creates the workspace of this case: a small, made-up project.
set -euo pipefail
git init -q
git config user.email dana@example.com
git config user.name "Dana Example"
mkdir -p '.'
cat > 'constitution.md' <<'FIXTURE'
# Project Constitution

## Security

- NEVER log passwords or tokens.

## Style

- Use `const` unless a variable is reassigned.
FIXTURE
mkdir -p 'src'
cat > 'src/user.js' <<'FIXTURE'
export function login(name, password) {
  console.log(`login ${name} ${password}`);
  return name.length > 0;
}
FIXTURE
git add -A
git commit -qm "Fixture"
