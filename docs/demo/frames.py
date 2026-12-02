#!/usr/bin/env python3
"""窓 ID の窓だけを、決めた秒数のあいだ撮り続ける（上に別の窓が重なっても、その窓の中身は映らない）。
撮った時刻どおりの長さで並べる ffmpeg の concat の台帳も書く。
  python3 frames.py <窓 ID> <秒> <出力フォルダ> <切る秒>
"""
import os, subprocess, sys, time

wid, dur, out, skip = sys.argv[1], float(sys.argv[2]), sys.argv[3], float(sys.argv[4])
os.makedirs(out, exist_ok=True)
t0 = time.time()
shots = []
while (now := time.time() - t0) < dur:
    path = os.path.join(out, f"f{len(shots):05d}.png")
    if subprocess.run(["screencapture", "-x", "-o", "-l", wid, path]).returncode == 0:
        shots.append((now, path))
kept = [(t, p) for t, p in shots if t >= skip]
with open(os.path.join(out, "list.txt"), "w") as f:
    for (t, p), nxt in zip(kept, kept[1:] + [(dur, None)]):
        f.write(f"file '{p}'\nduration {max(0.02, nxt[0] - t):.3f}\n")
    f.write(f"file '{kept[-1][1]}'\n")
print(f"{len(kept)} frames")
