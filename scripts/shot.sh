#!/bin/sh
# Dev tool: run tinyagents in a pseudo-terminal and save a screenshot of the last frame.
# usage: scripts/shot.sh <name> <rows> <cols> <seconds> '<keys separated by |>' [tinyagents args]
set -e
here=$(cd "$(dirname "$0")" && pwd); out=${SHOT_DIR:-/tmp}
name=$1 rows=$2 cols=$3 secs=$4 keys=$5; shift 5
python3 "$here/pty_run2.py" "$secs" "$rows" "$cols" "$keys" "$here/../bin/tinyagents" "$@" > "$out/$name.bin" 2>&1 || true
python3 "$here/ansi2html2.py" "$out/$name.bin" "$out/$name.html" "$rows" "$cols"
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --hide-scrollbars --window-size=$((cols * 8)),$((rows * 16)) --screenshot="$out/$name.png" "file://$out/$name.html" >/dev/null 2>&1
grep -a -c -E "Error|crashed" "$out/$name.bin" || true
