import os, pty, sys, time, select, fcntl, termios, struct, signal
secs=float(sys.argv[1]); rows=int(sys.argv[2]); cols=int(sys.argv[3]); keys=sys.argv[4].encode().decode('unicode_escape').encode('latin1') if sys.argv[4] else b''; args=sys.argv[5:]
pid, fd = pty.fork()
if pid==0:
    os.execvp(os.environ.get('NODEBIN','node'), ['node']+args)
fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', rows, cols, 0, 0))
os.kill(pid, signal.SIGWINCH)
buf=b''; end=time.time()+secs; sent=False; start=time.time()
while time.time()<end:
    if keys and not sent and time.time()-start>secs*0.5:
        for k in keys.split(b'|'):
            os.write(fd,k); time.sleep(0.2)
        sent=True
    r,_,_=select.select([fd],[],[],0.1)
    if r:
        try: buf+=os.read(fd,1<<20)
        except OSError: break
os.kill(pid, signal.SIGTERM)
end2=time.time()+3
while time.time()<end2:
    r,_,_=select.select([fd],[],[],0.3)
    if not r: continue
    try:
        d=os.read(fd,1<<20)
        if not d: break
        buf+=d
    except OSError: break
sys.stdout.buffer.write(buf)
