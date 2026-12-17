"""Kareleri ileri-geri döngüye dizip siteye konacak videoyu yapar: üst yarı renk, alt yarı saydamlık.
Kullanım: python tasarim/video.py kare_klasörü public/karakter  (opencv, ffmpeg gerekir)"""
import cv2, glob, subprocess, sys
import numpy as np
src, out = sys.argv[1:3]; frames = []
for f in sorted(glob.glob(f"{src}/karakter-*.png")):
    im = cv2.imread(f, cv2.IMREAD_UNCHANGED); a = im[..., 3:].astype(np.float32) / 255; c = im[..., :3].astype(np.float32)
    # Kenarın dışına yakın rengi yayar; sıkıştırma sonrası siyah çizgi kalmaz.
    b, w = cv2.GaussianBlur(c * a, (0, 0), 9), cv2.GaussianBlur(a, (0, 0), 9)[..., None]; fill = b / np.maximum(w, 1e-3) * np.clip(w * 20, 0, 1)
    frames.append(np.vstack([np.where(a > .6, c, c * a + fill * (1 - a)).clip(0, 255).astype(np.uint8), np.repeat((a * 255).astype(np.uint8), 3, 2)]))
h, w = frames[0].shape[:2]; loop = frames + frames[-2:0:-1]
raw = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", "30", "-i", "-", "-an", "-pix_fmt", "yuv420p", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]
for tail in (["-c:v", "libx264", "-crf", "23", "-preset", "slow", "-movflags", "+faststart", f"{out}/karakter.mp4"], ["-c:v", "libvpx-vp9", "-crf", "33", "-b:v", "0", "-row-mt", "1", "-cpu-used", "2", f"{out}/karakter.webm"]):
    p = subprocess.Popen(raw + tail, stdin=subprocess.PIPE); [p.stdin.write(f.tobytes()) for f in loop]; p.stdin.close(); assert p.wait() == 0
