# Contributing

Plain Node 22, no dependencies.

```sh
npm test                      # the whole suite
node bin/tinyagents --demo    # made-up chats; also --trades, --lab
node bin/tinyagents install-hooks   # from a clone, installs the plugin from this folder
```

## How it works

- `src/sources.mjs` lists chats with `claude agents --json` (only when Claude Code's session
  files change) and reads each transcript once, then only what's appended.
- `src/state.mjs` turns hook events, or the files when there are no hooks, into a state.
- `src/view.mjs` and `src/layout.mjs` draw; `src/anim.mjs` animates; `src/trades.mjs` holds the
  twelve trades.
- `plugin/` is the hooks plugin; `.claude-plugin/marketplace.json` lets Claude Code install it
  from this repo.

## Jumping to a chat's tab

Every chat runs on a tty. `src/terminals.mjs` walks up the chat's parent processes to find its
terminal, then asks that terminal to switch to the tab on that tty.

| Terminal | How | Checked on a real install |
|---|---|---|
| cmux | `cmux tree`, then `focus-panel` | yes |
| tmux (inside any terminal) | `list-panes`, `switch-client`, `select-pane`, then the client's tab | yes, on Linux |
| Terminal.app | AppleScript, matching each tab's `tty` | not yet |
| iTerm2 | AppleScript, matching each session's `tty` | not yet |
| WezTerm | `wezterm cli list`, then `activate-pane` | not yet |
| kitty | `kitten @ focus-window --match pid:…` | not yet |
| anything else on macOS | brings the app forward | |

To add a terminal, add a matcher to `KINDS` and an adapter to `ADAPTERS` in
`src/terminals.mjs`, with a test in `test/terminals.test.mjs`.

## Screenshots

`scripts/shot.sh` runs tinyagents in a pseudo-terminal and screenshots the last frame (needs
Chrome). `scripts/frames.py` splits a capture into frames, which is how the README GIFs are made.
