<div align="center">

# tinyagents

**Your Claude Code chats, working away as tiny characters in your terminal.**

<img src="https://raw.githubusercontent.com/noah-vl/tinyagents/main/media/hero.gif" width="100%" alt="Six little orange characters at work in a terminal: one waters a plant, one paints, one raises its hand because its chat needs you">

</div>

tinyagents gives every Claude Code chat you have open a little character with a trade of its
own. While the chat works, so does its character. When the chat needs you, the character turns
around and puts its hand up, and when the chat has been idle for a while, it nods off. Any
helpers (subagents) the chat sends out work right beside it.

Keep it open in a narrow tab or split next to your chats, and you can tell at a glance what's
busy, what's finished and what's waiting on you.

<img src="https://raw.githubusercontent.com/noah-vl/tinyagents/main/media/workbench.gif" width="100%" alt="tinyagents as a narrow strip on the left of a terminal window, with a Claude Code chat on the right">

## Install

To try it without installing anything:

```sh
npx @noah-vl/tinyagents
```

To keep it, install it once and start it whenever you like:

```sh
npm i -g @noah-vl/tinyagents
tinyagents install-hooks    # optional, see below
tinyagents
```

`install-hooks` adds a small plugin to Claude Code, so tinyagents knows the moment a chat is
waiting for you. It works without it, just less precisely.

You'll need Node 22 or newer and Claude Code, on macOS or Linux.

**Or let Claude install it.** Paste this into any chat:

```text
Install tinyagents for me. Check that `node -v` is 22 or newer; if not, tell me and stop.
Run `npm i -g @noah-vl/tinyagents`, then `tinyagents install-hooks`.
Then tell me to open a new terminal tab and run `tinyagents`.
```

## Using it

Click a chat, or pick one with the arrow keys, to open its card. It tells you where the chat
stands, what it's doing right now, which helpers are out working, and how much it has written.
Press Enter to jump straight to that chat's tab.

<img src="https://raw.githubusercontent.com/noah-vl/tinyagents/main/media/card.png" width="100%" alt="A selected chat with its card open: a recap, what it's doing now, its helpers and its token count">

| Key | |
|---|---|
| ← → or click | select a chat |
| Enter | jump to that chat's tab |
| Esc | close the card |
| + − | bigger or smaller characters |
| g | hide or show the graphs |
| q | quit |

## Twelve trades

A chat keeps the same trade for as long as it's open, so after a while you know who's who.

<img src="https://raw.githubusercontent.com/noah-vl/tinyagents/main/media/trades.gif" width="100%" alt="Twelve characters mining, painting, typing, reading, juggling, gardening, fishing, smithing, cooking, knitting, sweeping and stargazing">

## Good to know

- **It only watches.** tinyagents reads the files Claude Code already keeps, and never
  changes anything in your chats.
- **What the hooks keep.** For each event, the plugin adds one short line to
  `~/.tinyagents/events.jsonl`: what happened, which chat (and helper) it came from, the
  tool's name, an error message if a turn failed, and the question when a chat asks you
  something. It never keeps your prompts, tool input or output, folders or file paths. The
  folder is private to you, and the file trims itself once it passes 20 MB. Claude Code will
  warn you that the hook can read your prompts: it does receive them, and throws them away.
  To remove it, run `tinyagents uninstall-hooks`.
- **Jumping to a chat** works in cmux, tmux, Terminal.app, iTerm2, WezTerm and kitty. kitty
  needs `allow_remote_control` turned on, and macOS asks once before tinyagents can switch
  tabs in Terminal.app or iTerm2. In other terminals, Enter brings the app to the front.
- **Your plan's limits.** tinyagents can show how much of your 5-hour and weekly limits
  you've used, just under the usage graph. Claude Code only shares these with a status line,
  so point yours at tinyagents. `tinyagents statusline --quiet` records them without showing
  anything in your chats, `tinyagents statusline` also shows `5h 48% · week 21%` at the
  bottom of each chat, and `tinyagents statusline -- <your command>` keeps the status line
  you already have. This works on Pro, Max and Ultra plans.
- **Updates.** Once a day, tinyagents asks npm for the newest version number and lets you
  know in the top right when there's a new one. Run `tinyagents update` to get it, along with
  the newest hooks. To turn the check off, set `TINYAGENTS_NO_UPDATE_CHECK=1`.
- **It's light.** Once it has read your history, it uses about 1 to 3% CPU and 60 MB of memory.
- **No chats open?** `tinyagents --demo` shows a set of made-up chats, `--trades` shows all
  twelve trades, and `--lab` lets you play with a single character.

tinyagents is an unofficial fan project and isn't affiliated with Anthropic. MIT licence.
