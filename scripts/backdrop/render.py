"""Renders the home-screen background loop: assets/video/backdrop.mp4 (+ backdrop-poster.jpg).

Needs: python3 with playwright (and its Chromium), ffmpeg.   Run from the project folder:
    python3 scripts/backdrop/render.py
"""
import json, os, shutil, subprocess, sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
OUT = ROOT / 'assets' / 'video'
FPS, SECONDS, W, H = 24, 12, 540, 960
FONT = ROOT / 'node_modules' / '@expo-google-fonts' / 'lalezar' / '400Regular' / 'Lalezar_400Regular.ttf'
if not FONT.exists():
    FONT = next((ROOT / 'node_modules' / '@expo-google-fonts' / 'lalezar').rglob('*.ttf'))

tmp = Path(tempfile.mkdtemp(prefix='backdrop-'))
html = (HERE / 'scene.html').read_text()
html = html.replace('__SHAPES__', (HERE / 'shapes.json').read_text()).replace('__FONT__', FONT.as_uri())
(tmp / 'scene.html').write_text(html)

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={'width': W, 'height': H}, device_scale_factor=1)
    page.goto((tmp / 'scene.html').as_uri())
    page.evaluate('document.fonts.ready')
    for f in range(FPS * SECONDS):
        page.evaluate(f'render({f / FPS})')
        page.screenshot(path=str(tmp / f'f_{f:04d}.png'))
    b.close()

OUT.mkdir(parents=True, exist_ok=True)
subprocess.run([
    'ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(FPS), '-i', str(tmp / 'f_%04d.png'),
    '-c:v', 'libx264', '-profile:v', 'main', '-level', '4.0', '-preset', 'slow', '-crf', '28',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', str(OUT / 'backdrop.mp4'),
], check=True)
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(tmp / 'f_0000.png'), '-q:v', '4', str(OUT / 'backdrop-poster.jpg')], check=True)
shutil.rmtree(tmp)
print('wrote', OUT / 'backdrop.mp4', (OUT / 'backdrop.mp4').stat().st_size // 1024, 'KB')
