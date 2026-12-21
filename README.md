<div align="center">

# tinyagents

**Watch your Claude Code chats at work, as tiny characters in your terminal.**

<img src="https://raw.githubusercontent.com/noah-vl/tinyagents/main/media/hero.gif" width="928" alt="Six little orange characters at work in a terminal: one waters a plant, one paints, one raises its hand because its chat needs you">

</div>

Every open chat gets a character with its own trade. It works while the chat works,
puts its hand up when the chat needs you, and dozes off when it's idle.
Its helpers (subagents) work beside it.

## Install

```sh
npx @noah-vl/tinyagents
```

Like it? Keep it:

```sh
npm i -g @noah-vl/tinyagents
tinyagents install-hooks    # optional: know the moment a chat needs you
tinyagents
```

Needs Node 22+ and Claude Code, on macOS or Linux.

**Or let Claude do it.** Paste this into a chat:

```text
Install tinyagents for me. Check that `node -v` is 22 or newer; if not, tell me and stop.
Run `npm i -g @noah-vl/tinyagents`, then `tinyagents install-hooks`.
Then tell me to open a new terminal tab and run `tinyagents`.
```

## Use it

| Key | |
|---|---|
| ← → or click | select a chat |
| Enter | jump to that chat's tab |
| Esc | close the card |
| + − | bigger or smaller characters |
| g | hide or show the graphs |
| q | quit |

Select a chat to see where it stands:

<img src="https://raw.githubusercontent.com/noah-vl/tinyagents/main/media/card.png" width="928" alt="A selected chat with its card open: a recap, what it's doing now, its helpers and its token count">

## Twelve trades

Each chat keeps its trade for life, so you learn who's who.

<img src="https://raw.githubusercontent.com/noah-vl/tinyagents/main/media/trades.gif" width="928" alt="Twelve characters mining, painting, typing, reading, juggling, gardening, fishing, smithing, cooking, knitting, sweeping and stargazing">

## Good to know

- **It only watches.** tinyagents reads Claude Code's own files and never touches your chats.
- **The hooks** are a small Claude Code plugin. Per event it writes one short line to
  `~/.tinyagents/events.jsonl`: the event, which chat (and helper) it came from, the tool's
  name, an error message if a turn fails, and the question when a chat asks you something.
  Never your prompts, tool input or output, folders or file paths. The folder is private to
  you, and the file trims itself past 20 MB. Claude Code warns that the hook can read
  your prompts; it receives them and drops them. Remove it with `tinyagents uninstall-hooks`.
- **Enter jumps to the chat's tab** in cmux, tmux, Terminal.app, iTerm2, WezTerm and kitty
  (kitty needs `allow_remote_control`; macOS asks once before Terminal.app or iTerm2).
  Other terminals come to the front.
- **Your plan's limits** (5-hour and weekly) show under the usage graph if you let tinyagents
  see them. Claude Code only hands them to a status line, so set your status line command to
  `tinyagents statusline --quiet` (shows nothing in your chats), `tinyagents statusline`
  (shows `5h 48% · week 21%`), or `tinyagents statusline -- <your command>` to keep your own.
  Pro, Max and Ultra plans only.
- **Updates:** once a day it asks npm for the newest version number, and the top right says
  when there's one. `tinyagents update` gets it (and the newest hooks). Turn the check off with
  `TINYAGENTS_NO_UPDATE_CHECK=1`.
- **It's light:** about 1% CPU and 60 MB once it has read your history.
- **No chats open?** Try `tinyagents --demo`, `--trades`, or `--lab` to play with one character.

An unofficial fan project, not affiliated with Anthropic. MIT licence.
