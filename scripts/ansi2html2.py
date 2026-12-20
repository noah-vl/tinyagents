import sys,re,html
data=open(sys.argv[1],'rb').read().decode('utf8','replace')
R,C=int(sys.argv[3]),int(sys.argv[4])
cut=data.rfind('\x1b[?2026l')
if cut>0: data=data[:cut]
BG=(20,19,18); FG=(220,220,220)
def blank(): return [[(' ',None,None,False) for _ in range(C)] for _ in range(R)]
grid=blank(); r=c=0; fg=None; bg=None; bold=False
tok=re.compile(r'\x1b\[([?<0-9;]*)([A-Za-z])')
i=0;n=len(data)
while i<n:
    if data[i]=='\x1b':
        m=tok.match(data,i)
        if m:
            p,cmd=m.group(1),m.group(2); i=m.end()
            if cmd=='H':
                a=(p or '1;1').split(';'); r=int(a[0])-1; c=int(a[1])-1 if len(a)>1 else 0
            elif cmd=='m':
                a=[x for x in p.split(';')] if p else ['0']; j=0
                while j<len(a):
                    v=a[j]
                    if v=='38': fg=tuple(map(int,a[j+2:j+5])); j+=5; continue
                    if v=='48': bg=tuple(map(int,a[j+2:j+5])); j+=5; continue
                    if v=='39': fg=None
                    elif v=='49': bg=None
                    elif v=='0' or v=='': fg=None;bg=None;bold=False
                    elif v=='1': bold=True
                    elif v=='22': bold=False
                    j+=1
            elif cmd=='J' and p=='2': grid=blank()
            continue
        i+=1; continue
    ch=data[i]; i+=1
    if ch in '\r\n': continue
    if 0<=r<R and 0<=c<C: grid[r][c]=(ch,fg,bg,bold)
    c+=1
cw,chh=8,16
rgb=lambda t:'rgb(%d,%d,%d)'%t
o=[f'<html><body style="margin:0;background:{rgb(BG)}"><div style="position:relative;width:{C*cw}px;height:{R*chh}px;font:13px/16px Menlo,monospace">']
for y,row in enumerate(grid):
    for x,(ch,f,b,bo) in enumerate(row):
        f=f or FG; b=b or BG
        X,Y=x*cw,y*chh
        if ch==' ':
            if b!=BG: o.append(f'<div style="position:absolute;left:{X}px;top:{Y}px;width:{cw}px;height:{chh}px;background:{rgb(b)}"></div>')
        elif 0x1FB00 <= ord(ch) <= 0x1FB3B or ch in '▌▐':
            if ch=='▌': pat=21
            elif ch=='▐': pat=42
            else:
                i0=ord(ch)-0x1FB00; pat=i0+1
                if pat>=21: pat+=1
                if pat>=42: pat+=1
            for n in range(6):
                dx,dy=n%2,n//2
                col = f if pat>>n&1 else b
                if col!=BG or (pat>>n&1): o.append(f'<div style="position:absolute;left:{X+dx*4}px;top:{Y+dy*16/3:.2f}px;width:4px;height:{16/3+0.5:.2f}px;background:{rgb(col)}"></div>')
        elif ch in '▀▄█':
            top = f if ch in '▀█' else b; bot = f if ch in '▄█' else b
            o.append(f'<div style="position:absolute;left:{X}px;top:{Y}px;width:{cw}px;height:8px;background:{rgb(top)}"></div><div style="position:absolute;left:{X}px;top:{Y+8}px;width:{cw}px;height:8px;background:{rgb(bot)}"></div>')
        else:
            o.append(f'<div style="position:absolute;left:{X}px;top:{Y}px;width:{cw}px;height:{chh}px;color:{rgb(f)};{"font-weight:bold;" if bo else ""}">{html.escape(ch)}</div>')
o.append('</div></body></html>')
open(sys.argv[2],'w').write(''.join(o))
