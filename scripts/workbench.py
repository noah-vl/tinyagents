# Dev tool: put one rendered strip frame (from frames.py) in a window beside a made-up chat,
# for media/workbench.gif. usage: workbench.py <frame.html> <out.html>
import sys, re, html
frame, out = sys.argv[1], sys.argv[2]
body = open(frame).read()
inner = re.search(r'<div style="position:relative.*</div>', body, re.S).group(0)
chat = [
  ('user', 'add retries to the shop crawler, and rate-limit the API calls'),
  ('gap', ''),
  ('say', "I'll add the retries first, then the rate limit, and have a helper review the diff."),
  ('gap', ''),
  ('tool', 'Read', 'src/crawler.ts'), ('out', 'Read 214 lines'),
  ('gap', ''),
  ('tool', 'Update', 'src/crawler.ts'), ('out', 'Added 18 lines, removed 3'),
  ('diff', '+   const limit = rateLimit({ perSecond: 4 })'),
  ('diff', '+   for (let attempt = 1; attempt <= 3; attempt++) {'),
  ('diff', '+     const res = await limit(() => fetch(url))'),
  ('diff', '+     if (res.ok) return res.json()'),
  ('gap', ''),
  ('tool', 'Bash', 'pnpm test crawler'), ('out', '14 passed'),
  ('gap', ''),
  ('tool', 'Task', 'Review the diff'), ('out', 'Running…'),
]
rows = []
for item in chat:
    k = item[0]
    if k == 'user': rows.append(f'<div class="user"><span class="dim">&gt;</span> {html.escape(item[1])}</div>')
    elif k == 'gap': rows.append('<div>&nbsp;</div>')
    elif k == 'say': rows.append(f'<div><span class="dot">●</span> {html.escape(item[1])}</div>')
    elif k == 'tool': rows.append(f'<div><span class="ok">●</span> <b>{item[1]}</b>({html.escape(item[2])})</div>')
    elif k == 'out': rows.append(f'<div class="dim">&nbsp;&nbsp;⎿&nbsp; {html.escape(item[1])}</div>')
    elif k == 'diff': rows.append(f'<div class="add">     {html.escape(item[1])}</div>')
page = f'''<html><head><style>
body {{ margin:0; background:#0e0d0c; }}
.win {{ position:absolute; left:24px; top:24px; width:1232px; height:872px; border-radius:12px; overflow:hidden;
        background:#141312; box-shadow:0 0 0 1px #2c2a27, 0 24px 60px rgba(0,0,0,.55); }}
.bar {{ height:40px; background:#1b1a18; border-bottom:1px solid #2c2a27; position:relative; }}
.bar i {{ position:absolute; top:14px; width:12px; height:12px; border-radius:6px; }}
.tab {{ position:absolute; top:11px; font:12px/18px -apple-system,Helvetica,sans-serif; color:#8c877e; }}
.left {{ position:absolute; top:41px; left:0; width:368px; height:831px; padding:16px 0 0 4px; box-sizing:border-box; overflow:hidden; }}
.split {{ position:absolute; top:41px; left:376px; width:1px; height:831px; background:#2c2a27; }}
.right {{ position:absolute; top:41px; left:377px; right:0; height:831px; padding:24px 28px; box-sizing:border-box;
          font:13px/20px Menlo,monospace; color:#dcd8d0; }}
.dim {{ color:#8c877e; }} .dot {{ color:#dcd8d0; }} .ok {{ color:#7fb069; }} .add {{ color:#7fb069; background:#1d2a1a; white-space:pre; }}
.user {{ color:#eee8dc; }} b {{ font-weight:bold; color:#eee8dc; }}
.spin {{ color:#d97757; }}
.input {{ position:absolute; left:28px; right:28px; bottom:44px; border-top:1px solid #3a3733; border-bottom:1px solid #3a3733; padding:10px 0; color:#8c877e; }}
.hint {{ position:absolute; left:28px; bottom:16px; color:#6c675f; font:12px/16px Menlo,monospace; }}
</style></head><body><div class="win">
<div class="bar"><i style="left:16px;background:#ff5f57"></i><i style="left:36px;background:#febc2e"></i><i style="left:56px;background:#28c840"></i>
<div class="tab" style="left:96px">tinyagents</div><div class="tab" style="left:400px">claude · ~/code/crawler</div></div>
<div class="left">{inner}</div><div class="split"></div>
<div class="right">{"".join(rows)}<div>&nbsp;</div><div><span class="spin">✻</span> <span class="dim">Working… (2m 14s)</span></div>
<div class="input">&gt; <span style="background:#dcd8d0">&nbsp;</span></div><div class="hint">? for shortcuts</div></div>
</div></body></html>'''
open(out, 'w').write(page)
