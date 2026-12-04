#!/bin/sh
# Install yaddash for Claude Code, Codex, Junie and Cursor (user level).
# Usage: sh install.sh             -> all agents
#        sh install.sh codex junie -> selected agents
# Existing, different files are kept as *.bak.
set -e
src=$(cd "$(dirname "$0")" && pwd)
ver=$(sed -n 's/^  version: //p' "$src/SKILL.md")
files="SKILL.md scripts/agent-stats.mjs references/report.md"
[ $# -eq 0 ] && set -- claude codex junie cursor
for a in "$@"; do
  case $a in
    claude) d="$HOME/.claude/skills" ;;
    codex)  d="$HOME/.codex/skills" ;;
    junie)  d="$HOME/.junie/skills" ;;
    cursor) d="$HOME/.cursor/skills" ;;
    *) echo "unknown agent: $a (claude|codex|junie|cursor)"; exit 1 ;;
  esac
  t="$d/yaddash"
  for f in $files; do
    mkdir -p "$(dirname "$t/$f")"
    if [ -f "$t/$f" ] && ! cmp -s "$src/$f" "$t/$f"; then cp "$t/$f" "$t/$f.bak"; fi
    cp "$src/$f" "$t/$f"
    cmp -s "$src/$f" "$t/$f" || { echo "$a: verify failed for $t/$f"; exit 1; }
  done
  echo "$a -> $t (v$ver)"
done
