#!/bin/sh
# Dev tool: remake the README images in media/ from the current code (needs Chrome and ffmpeg).
# usage: scripts/media.sh
set -e
here=$(cd "$(dirname "$0")" && pwd); root="$here/.."; out=$(mktemp -d)
chrome="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

# name rows cols tinyagents-args...: record 10 s, keep 72 frames (6 s at 12 fps) as a GIF
gif() {
  name=$1 rows=$2 cols=$3; shift 3
  python3 "$here/pty_run2.py" 10 "$rows" "$cols" '' "$root/bin/tinyagents" "$@" > "$out/$name.bin" 2>&1 || true
  python3 "$here/frames.py" "$out/$name.bin" "$out/$name" "$rows" "$cols" 40 72 1 > /dev/null
  for f in "$out/$name"/f*.html; do
    "$chrome" --headless --disable-gpu --hide-scrollbars --window-size=$((cols * 8)),$((rows * 16)) --screenshot="${f%.html}.png" "file://$f" > /dev/null 2>&1
  done
  ffmpeg -y -loglevel error -framerate 12 -i "$out/$name/f%03d.png" \
    -vf "split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle" "$root/media/$name.gif"
}

gif hero 39 124 --demo
gif trades 55 116 --trades
SHOT_DIR="$out" "$here/shot.sh" card 30 124 6 '\x1b[C' --demo > /dev/null
cp "$out/card.png" "$root/media/card.png"
rm -rf "$out"
ls -la "$root/media"
