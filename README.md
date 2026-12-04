# claude-auto-handoff

A Claude Code mod that hands a long session off to a fresh one, with no action from you.

Two triggers. At a token threshold, in place of auto-compact (`thresholdHandoff`, on by default). And when the agent judges a new session makes sense: it writes its own handover and calls the mod's `handoff` tool, and the mod clears the session and starts the fresh one from that handover (see [Let the agent decide](#let-the-agent-decide)).

In threshold mode, Haiku writes a structured handoff brief to disk. Then the mod runs `/clear` and seeds the new session with one line that points at the brief. The fresh session reads the brief and keeps working.

![auto-handoff in a live session: the tool gate stops a read at the threshold, the panel walks through the brief and /clear, and the fresh session picks the work back up](docs/demo.gif)

A live run on Haiku with the threshold at 80k. The mod refuses a read at the threshold, writes the brief, clears, and the fresh session is back at work about 7 seconds later at 31k. ([video](docs/demo.mp4))

## Why not auto-compact?

Auto-compact summarizes in place, and you can't control what it keeps. A handoff brief has a fixed structure that you can edit. It covers work in progress, decisions, assumptions to verify, dead ends, your last request and whether it was answered, and the next step. The files, commits and issues sections come from the transcript in code, so they don't depend on the model's memory.

## What happens

In threshold mode (`thresholdHandoff` on):

1. **Threshold.** The mod checks the context size after each turn and before each model request, including tool output that hasn't been measured yet. Once it's past the threshold, the mod refuses new tool calls, so one burst of reads can't overflow the window. Unmeasured tool output is an estimate that can run high, so the real size sometimes comes in under the threshold. A refused call still ends in a handoff, at the next request or the end of the turn.
2. **Brief.** Haiku writes the brief from the transcript. If Haiku fails, a facts-only brief stands in. Briefs go to `~/.claude/state/auto-handoff/<session-id>.md`.
3. **Clear and seed.** The mod runs `/clear` and sends the fresh session one line: read the brief and follow its Instructions section. In the transcript, that line's brief path and viewer URL are drawn as links. Claude Code makes them clickable only when it detects a terminal that supports links. Over plain SSH it usually doesn't, so set `FORCE_HYPERLINK=1` if your terminal handles links, or use the status line link below.
4. **A panel above the prompt.** It shows each step with a braille spinner on the one still running: writing the brief, clearing, starting the fresh session. Once the new session is measured it reads `✓ handed off · 162k → 45k` with an `open brief` link, then collapses after 10 seconds. Failures, the loop-guard pause, a facts-only brief and a too-tight threshold stay up until you press Dismiss. Typing `/clear` yourself closes the panel, including one waiting for Dismiss, unless a handoff is running. The panel steps aside while a survey holds that band. The band is drawn on the terminal and desktop only, so on the mobile app or in VS Code the threshold, the result, and anything that stays up also arrive as a toast.
5. **Viewer.** Each brief also gets a readable page in `~/.claude/state/auto-handoff/pages/`. The page shows the brief and every handoff in the same run, linked in order. The served link is short, like `http://100.x.y.z:3846/1a2b3c4d`, so it fits on one line on a phone. By default the mod serves these pages on your Tailscale IP at port 3846, so you can open them from any device on your tailnet. Devices off your tailnet can't reach them. The server starts with the first session that loads the mod and runs while that session is open; if it stops, including when the mod reloads, the next session to finish a turn starts it again. A session that finds the port already taken logs one line and leaves the running server alone, since it serves the same pages. Without Tailscale, the mod serves on `127.0.0.1` instead, so the link opens only on this machine. If Tailscale comes up later, a session already serving on localhost keeps using it; the next new session can serve on the Tailscale IP.
6. **Status line link (optional).** `statusline/handoff-link.sh` wraps your status line command and adds a `↪ <link>` line when the session came from a handoff. Set it as the `statusLine` command in `~/.claude/settings.json`, with your existing command after it:

   ```json
   "statusLine": { "type": "command", "command": "~/claude-auto-handoff/statusline/handoff-link.sh ~/.claude/my-statusline.sh" }
   ```

   It needs `jq`. It finds the link in the previous brief's header, which names this session in `to:` and the page in `viewer:`.

## Let the agent decide

The mod also gives the agent a `handoff` tool (`mcp__auto-handoff__handoff`). When the agent judges that a new session makes sense, for example after a finished unit of work, at the end of a phase or before a long run, it writes its own handover document and calls the tool with that document's path and a one-line reason. The mod answers the tool call itself, so no permission dialog appears. When the turn ends, the mod runs `/clear` and sends the fresh session one line: resume from the handover at that path. No Haiku brief is written, and the mod never rewrites the handover file, so a handover committed in your project stays exactly as the agent wrote it.

Tell the agent when to use it, in your `CLAUDE.md` or memory, for example: *"When a new session makes sense, write and commit the handover, then call the handoff tool with its path."*

To make the agent's call the only trigger, turn off **Hand off at the token threshold** (`thresholdHandoff`) in `/config`. Auto-compact then works as it does without the mod, except in the moment between the agent's call and the `/clear`, when compacting would be wasted work.

If the `/clear` does not happen (refused, or answered by another mod), the session carries on, its tools run again, and the agent can try again later.

By default agent handoffs chain with no limit while you are away: that is the point. To stop a loop, a session started by a handoff (either kind) must add 20k tokens of work beyond its starting size (`agentMinProgress`) before its agent can hand off again; earlier calls, including one in its very first response, are refused with that reason. Once such a session has been compacted, the check no longer applies to it. To cap a chain as well, set `maxConsecutiveAgentHandoffs`: past it, the tool refuses until you send a message.

The two caps count separately: `maxConsecutiveHandoffs` counts threshold handoffs and `maxConsecutiveAgentHandoffs` counts agent handoffs, and a message from you resets both.

In threshold mode, loop guards stop a fresh session that starts large from handing off again right away, and `maxConsecutiveHandoffs` caps how many threshold handoffs run in a row before you type something.

## Install

Requires a Claude Code build with mods (function-hook plugins).

```sh
git clone https://github.com/alexknowshtml/claude-auto-handoff.git ~/claude-auto-handoff
claude --plugin-dir ~/claude-auto-handoff
```

To load it in every session, set `CLAUDE_CODE_PLUGIN_DIRS` to the folder in your shell environment, or in the `env` block of `~/.claude/settings.json`:

```json
{ "env": { "CLAUDE_CODE_PLUGIN_DIRS": "~/claude-auto-handoff" } }
```

## Configure

Every setting is a row in `/config` under auto-handoff. They're stored in `~/.claude/settings.json` under `pluginConfigs`.

| Setting | Default | What it does |
|---|---|---|
| `thresholdHandoff` | `true` | Hand off when the context passes `threshold`, in place of auto-compact. Off: only the agent's `handoff` tool hands off, and auto-compact runs as usual |
| `threshold` | `160000` | Context tokens that trigger a handoff. Sized for a 200k window: it leaves room for the brief and the turn in flight. A seeded session hands off no sooner than 40k past its own starting size, whatever this says; set it lower than that and the panel tells you where the line actually is |
| `maxConsecutiveHandoffs` | `2` | Threshold handoffs allowed before you type a prompt; past this, the mod pauses until you do |
| `maxConsecutiveAgentHandoffs` | `0` | Agent handoffs allowed before you type a prompt; past this, the tool refuses until you do. `0`: no cap |
| `agentMinProgress` | `20000` | Tokens a session started by a handoff must add before its agent can hand off again, so it can't hand straight back in a loop. `0`: no check |
| `briefTemplate` | `~/.claude/auto-handoff/brief.md` | Your copy of the sections Haiku writes |
| `instructionsTemplate` | `~/.claude/auto-handoff/instructions.md` | Your copy of what the fresh session is told to do |
| `ignoreFiles` | blank | Regex for edited files to leave out of the brief, such as caches or synced state |
| `viewer` | `tailscale:3846` | Where to serve the brief pages, as `host:port`. `tailscale` as the host means this machine's Tailscale IP, or `127.0.0.1` when Tailscale isn't set up. Leave blank for no server; the link is then the local file |

Environment variables:

- `AUTO_HANDOFF_TOKENS=60000` overrides the threshold for one run, so you can watch a handoff without filling 160k first. It stays set in that shell after the test. Seeded sessions start near 45k, so a value under about 85k leaves them less than 40k of room: the mod then hands off at start + 40k instead and the panel shows `threshold 60k (AUTO_HANDOFF_TOKENS) leaves 15k ...` so you know the override is still live.
- `AUTO_HANDOFF_DISABLE=1` turns the mod off for one session, viewer server included.
- `DISABLE_AUTO_COMPACT` also turns it off. When something else manages the context limit, such as a wrapper that pipes the session, `/clear` would break that pipe. The viewer server still runs there.

## Change the brief's structure and rules

The brief is shaped by two markdown files. The defaults live in this repo's [`templates/`](templates/) folder:

- **[`templates/brief.md`](templates/brief.md)** is the prompt Haiku gets after the transcript. Each `## ` heading is a section of the brief.
- **[`templates/instructions.md`](templates/instructions.md)** goes at the top of the brief and tells the fresh session what to do with it.

On a session's first start, the mod copies both files to `~/.claude/auto-handoff/` if they aren't there yet. Edit those copies, not the ones in the repo, so a `git pull` never overwrites your changes. The next handoff uses your version.

To get the current default back, delete your copy. The next start copies it fresh. To keep your files somewhere else, point `briefTemplate` or `instructionsTemplate` in `/config` at them.

### Editing `brief.md`

Add, remove, rename or reorder `## ` sections. The text under each heading tells Haiku what to put there. A Haiku reply counts as valid if it contains at least one of your headings. Otherwise the mod falls back to a facts-only brief.

Leave out files and commits sections. The mod adds them from the transcript in code.

### Editing `instructions.md`

It has one switch:

```md
{{#priority}}Shown when the last request is not fully answered.{{/priority}}
{{^priority}}Shown when it is.{{/priority}}
```

The switch reads the brief's `## Last Request from the User` section and its `Status:` line. Keep both in `brief.md` if you want it to work.

## Logs

Everything the mod does is logged to `~/.claude/state/auto-handoff/auto-handoff.log`.

## Develop

```sh
claude plugin validate .
claude plugin test .
```

The mod hot-reloads when you save while it's loaded with `--plugin-dir`.

## Changelog

- **0.9.0** The agent can hand off on its own judgment. It writes a handover and calls the `handoff` tool, and the mod clears the session and seeds the fresh one with that file. By default they chain with no cap on handoffs in a row (`maxConsecutiveAgentHandoffs` sets one), and a session started by a handoff must do 20k tokens of work before its agent can hand off again (`agentMinProgress`). The kill switches cover them too. A new setting, `thresholdHandoff` (on by default), turns the token-threshold handoff off and gives auto-compact back. The handoff tool now registers at `session.start`, so it is there from a fresh start or a resume.
- **0.8.6** On a machine without `sh` (Windows), the brief page is still written, and the link opens it as a local file instead of a server that never started. The viewer no longer shells out to `mkdir`.
- **0.8.5** Windows support, from [@davidboomcycle](https://github.com/davidboomcycle) (#3). The mod falls back to `USERPROFILE` when `HOME` is unset, so briefs no longer land in `<project>/undefined/`. Where there is no `sh`, the log is written through `$.fs`. The tests pass on Windows. The viewer server still needs a POSIX shell.
- **0.8.4** Any token figure in Haiku's brief that isn't in Handoff Numbers is marked `[unverified: not in Handoff Numbers]` and logged. The figure is marked, not removed.
- **0.8.3** The brief gets the real numbers: tokens at handoff, the threshold and where it came from, the session's starting size, and how many handoffs ran with no message from you. Haiku must copy them or write "unknown", so a brief can no longer invent a figure like "burned its 200k budget".
- **0.8.2** A refused tool call always ends in a handoff, even when the real size measures under the threshold. Your own `/clear` closes the panel. A second session that finds the viewer port taken exits quietly instead of logging a stack trace.
- **0.8.1** On the mobile app and in VS Code, which don't draw the panel, the threshold, the result and anything that stays up also arrive as toasts.
- **0.8.0** A panel above the prompt replaces the toasts, with a spinner on each step and an `open brief` link.
- **0.7.0** A seeded session hands off no sooner than 40k past its starting size. When the threshold is set tighter than that, the panel says so and names the setting. The viewer serves on `127.0.0.1` when Tailscale isn't available.
- **0.6.0** A viewer page for each brief, served on your Tailscale IP with short links. The pages in a chain link to each other. The seed row's links are clickable, and the status line script adds a handoff link.
- **0.5.0** First release: a Haiku brief, `/clear` and a seed prompt. It includes the tool gate, the check before each request, auto-compact replaced by a handoff, and the loop guards.

## License

MIT
