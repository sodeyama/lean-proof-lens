#!/usr/bin/env python3
"""デモの操作役：plens を擬似端末で動かし、台本（秒とキー）どおりにキーを送る。
端末（Ghostty）との問い合わせのやり取りはそのまま通すので、数式やグラフの画像も描ける。
  python3 driver.py <台本.json> <コマンド...>
台本：{"keys": [[秒, "キー"], ...], "end": 秒}
"""
import fcntl, json, os, pty, select, signal, sys, termios, time, tty

plan = json.load(open(sys.argv[1]))
cmd = sys.argv[2:]
pid, fd = pty.fork()
if pid == 0:
    os.execvp(cmd[0], cmd)
size = fcntl.ioctl(sys.stdin.fileno(), termios.TIOCGWINSZ, b"\0" * 8)
fcntl.ioctl(fd, termios.TIOCSWINSZ, size)
old = termios.tcgetattr(sys.stdin.fileno())
tty.setraw(sys.stdin.fileno())
t0 = time.time()
# 一文字ずつ、0.12 秒あけて送る（まとめて送ると、アプリは貼り付けた文字として受け取る）
keys = [[t + 0.12 * i, ch] for t, ks in plan["keys"] for i, ch in enumerate(ks)]
try:
    while True:
        r, _, _ = select.select([fd, sys.stdin], [], [], 0.03)
        if fd in r:
            try:
                data = os.read(fd, 65536)
            except OSError:
                break
            if not data:
                break
            os.write(1, data)
        if sys.stdin in r:
            got = os.read(0, 1024)
            os.write(fd, got)
        now = time.time() - t0
        while keys and now >= keys[0][0]:
            os.write(fd, keys.pop(0)[1].encode())
        if now >= plan["end"]:
            break
finally:
    try:
        os.kill(pid, signal.SIGTERM)
    except ProcessLookupError:
        pass
    termios.tcsetattr(sys.stdin.fileno(), termios.TCSADRAIN, old)
