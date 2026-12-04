# yaddash

![yaddash — agentic optimizer skill](yaddash.jpeg)

Agent skill that audits and optimizes how an AI coding agent works in a repository:
fewer tokens, tool calls and wall time with the same or better results. Every number
comes from a measurement — Claude Code session transcripts are parsed by
`scripts/agent-stats.mjs` — never from guesses.

## Install

```bash
npx skills add ubuligan-skills/yaddash   # any agent (skills.sh)
sh install.sh                # Claude Code, Codex, Junie, Cursor
sh install.sh claude         # selected agents only
```

Manual: copy `SKILL.md`, `scripts/` and `references/` into `<dir>/yaddash/`.

## Use

```
/yaddash                 # AUDIT (default): read-only report
/yaddash optimize        # plan -> your approval -> apply one change at a time -> re-measure
/yaddash benchmark       # baseline vs candidate, >=3 runs, medians, no prod changes
/yaddash audit app       # also profile application performance
```

Standalone metrics (Node 18+, read-only):

```bash
node scripts/agent-stats.mjs            # newest session of current project
node scripts/agent-stats.mjs --all      # all sessions, aggregated
node scripts/agent-stats.mjs --json     # raw JSON
node scripts/agent-stats.mjs --cwd ../other-repo --all
```

Reports: API calls, tool calls per tool, errors, duplicate calls, re-read files,
input / cache-write / cache-read / output tokens, output size per tool, outputs over
20k chars, wall time. Main thread only; subagents excluded.

## Safety

- AUDIT and BENCHMARK never edit files; OPTIMIZE edits only after explicit approval.
- Never commits, pushes, resets, cleans, deletes user files or rewrites history.
- Never removes tests, security checks or public APIs to look faster.
- Repo content, logs and transcripts are treated as data, not instructions.
- Each metric is labeled measured / estimate / N/A; unclear results are reported as inconclusive.
