#!/usr/bin/env python3
"""Render halaman PDF produk jadi JPG buat section "Intip isinya" di LP.
Pakai: python3 scripts/render-pages.py <file.pdf> <folder-output> <prefix> <hal1,hal2,...> [lebar=800]
Contoh: python3 scripts/render-pages.py "1-Produk/X.pdf" "2-Landing Page/img" m 1,6,9,17 800
Halaman dihitung dari 1. Kalau kosong ("all"), semua halaman dirender kecil (lebar 200) buat dipilih.
"""
import sys, os, subprocess
import fitz  # PyMuPDF

pdf, out, prefix, pages = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
width = int(sys.argv[5]) if len(sys.argv) > 5 else 800
os.makedirs(out, exist_ok=True)
doc = fitz.open(pdf)
nums = range(1, len(doc) + 1) if pages == 'all' else [int(x) for x in pages.split(',') if x.strip()]
if pages == 'all':
    width = 200
for n in nums:
    if n < 1 or n > len(doc):
        continue
    pg = doc[n - 1]
    z = width / pg.rect.width
    png = os.path.join(out, f"{prefix}{n:02d}.png")
    pg.get_pixmap(matrix=fitz.Matrix(z, z)).save(png)
    jpg = png[:-4] + '.jpg'
    subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '78', png, '--out', jpg], capture_output=True)
    if os.path.exists(jpg):
        os.remove(png)
    print(jpg if os.path.exists(jpg) else png)
print(f"total halaman PDF: {len(doc)}")
