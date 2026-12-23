#!/bin/bash
# Creates the workspace of this case: a small, made-up project.
set -euo pipefail
git init -q
git config user.email dana@example.com
git config user.name "Dana Example"
mkdir -p 'todo/open'
cat > 'todo/open/001-update-readme.md' <<'FIXTURE'
# 001: Update the README

**Status:** open | **Priority:** low | **Assignee:** unassigned
**Created:** 2026-01-05 | **Branch:** 001-update-readme

## Description
Update the README
FIXTURE
git add -A
git commit -qm "Fixture"
