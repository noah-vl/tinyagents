# Dev tool: split a captured run into frames (each ends with the sync-end marker) and
# render every nth one to HTML with ansi2html2.py.
# usage: frames.py <capture.bin> <out dir> <rows> <cols> <first frame> <count> <step>
import sys, os, subprocess
cap, out, rows, cols = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
first, count, step = int(sys.argv[5]), int(sys.argv[6]), int(sys.argv[7])
data = open(cap, 'rb').read()
mark = b'\x1b[?2026l'
ends, i = [], data.find(mark)
while i >= 0:
    ends.append(i + len(mark)); i = data.find(mark, i + 1)
here = os.path.dirname(os.path.abspath(__file__))
os.makedirs(out, exist_ok=True)
for n, k in enumerate(range(first, min(len(ends), first + count * step), step)):
    part = os.path.join(out, 'part.bin')
    open(part, 'wb').write(data[:ends[k]])
    subprocess.run(['python3', os.path.join(here, 'ansi2html2.py'), part, os.path.join(out, 'f%03d.html' % n), rows, cols], check=True)
print(len(ends), 'frames captured')
