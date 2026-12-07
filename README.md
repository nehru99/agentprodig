# agentprodig — Virtual Office @nehruw

Web app + PWA buat ngontrol agent produk digital (Meta Ads Rp50rb/hari) dari HP.
Server jalan di Mac dan pakai **Claude Code** (`claude -p`) + skill `virtual-office-nehruw`,
jadi hasilnya sama kayak ngobrol langsung di Claude Code.

### 👉 [Coba demo live](https://nehru99.github.io/agentprodig/demo/)
Demo pakai **data contoh** (bukan riset asli) dan nggak nyambung ke Claude. Semua tombol bisa diklik:
pilih ide, ACC, buka folder produk, preview landing page, chat.

| Ide hari ini | Folder produk | Chat agent | Preview LP |
|---|---|---|---|
| ![Ide](docs/screenshots/mobile-ide.png) | ![Produk](docs/screenshots/mobile-produk.png) | ![Chat](docs/screenshots/mobile-chat.png) | ![LP](docs/screenshots/mobile-lp.png) |

![Desktop](docs/screenshots/desktop-ide.png)

## Fitur
- **Riset otomatis tiap jam 10:00 WIB**: 30 ide (4 ide untuk P/AI/K/B/T/O, 3 ide untuk C/G), lengkap skor, CPA, Max CPC, ⭐ terbaik, dan TOP 3.
  Kalau jam 10 Mac lagi mati/tidur, riset jalan otomatis begitu Mac nyala lagi (catch-up).
- **Tap ACC → menu Antrian**: progres 6 tahap kelihatan live (produk → landing page → **upload Scalev via Chrome di Mac** → konten iklan → prompt Custom GPT → ringkasan).
- **Menu Output**: link **LP + checkout Scalev (1 halaman, form checkout nyatu di LP) dan link akses produk** (buka/copy), plus file produk (PDF otomatis), konten iklan, prompt Custom GPT. Kalau upload Scalev gagal (misal belum login), ada tombol "Upload ke Scalev sekarang".
- **Folder** `Produk/<Nama Produk>/` berisi:
  - `1-Produk/` produk jadi + `Order Bump/`
  - `2-Landing Page/landing-page.html` (Scalev HTML Mode, form pemesanan, tanpa WA)
  - `3-Konten Iklan/Creative Iklan <nama>.md` (brief, 10 hook, 3 script, primary text, headline, ide gambar, batch 1 & 2)
  - `4-Prompt Custom GPT/` (Instructions, Conversation Starters, Knowledge) buat bikin konten iklan di ChatGPT: beda angle ala Andromeda, ngejar CTR tinggi
  - `RINGKASAN.md` + checklist yang tinggal kamu kerjain (upload Scalev, campaign PAUSED, Publish)
- **Chat** langsung ke Claude Code di Mac (riwayat tersimpan, bisa `ACC K2`, `CEK` + angka iklan, revisi, dll). Khusus topik Virtual Office; pertanyaan di luar itu ditolak.
- **Banner Install app** (Android: tombol install langsung; iPhone: panduan Add to Home Screen).
- **Viewer file**: preview landing page, baca markdown, copy, download, semua dari HP.
- Responsive (HP/tablet/desktop), bisa di-install sebagai PWA.

## Struktur output
```
/Volumes/Data/!Agent Prodig 50k Sehari/
├── Riset Harian/2026-12-07/{ide.json, ide.md}
└── Produk/<Nama Produk>/{1-Produk, 2-Landing Page, 3-Konten Iklan, 4-Prompt Custom GPT, RINGKASAN.md}
```

## Setup (sekali)
```bash
npm install
bash scripts/install-skill.sh "/Volumes/Data/!Agent Prodig 50k Sehari/virtual-office-nehruw.zip"
bash scripts/install-launchd.sh     # auto-start tiap Mac login
```
PIN login ada di `data/config.json` (field `pin`, dibuat otomatis, nggak ikut ke git).
Jam riset, jumlah ide, folder output, dan port juga bisa diubah di file itu, lalu restart:
`bash scripts/restart.sh` (nunggu dulu kalau ada riset/ACC/chat yang lagi jalan)

## Akses dari HP
- **Satu WiFi sama Mac:** buka `http://<IP-Mac>:8787` (IP-nya ada di `data/server.log`).
- **Dari mana aja (disarankan): Tailscale**
  1. Install Tailscale di Mac dan HP, login pakai akun yang sama.
  2. Di Mac: `tailscale serve --bg 8787`, nanti dapat URL `https://<nama-mac>.<tailnet>.ts.net`.
  3. Buka URL itu di HP → Share → **Add to Home Screen**. HTTPS bikin PWA bisa ter-install penuh.
- Biar riset jam 10 tetap jalan walau Mac lagi tidur:
  `sudo pmset repeat wakeorpoweron MTWRFSU 09:55:00` (Mac harus dicolok charger).

## Update demo
`bash scripts/deploy-demo.sh`: build `public/` + `demo-src/` (mock API & file contoh) ke folder `demo/`, lalu commit + push. GitHub Pages nampilin folder itu di `/agentprodig/demo/`.

## Catatan
- Upload Scalev jalan otomatis lewat Claude in Chrome di Mac (Chrome harus nyala & login Scalev). Agent nggak nyentuh rekening/pembayaran. Campaign Ads Manager masih manual (checklist di `RINGKASAN.md`).
- Agent cuma ngurus **produk dan LP (checkout nyatu di LP)** di Scalev. Meta Pixel nggak disentuh.
- **Pilihan format produk waktu ACC**: PDF, Web App, atau dua-duanya. File di-hosting di GitHub Pages (repo terpisah, folder acak, noindex). Di Scalev pembeli dapat tombol/teks "Akses / Download produk di sini" yang ngarah ke halaman akses: auto-download PDF atau langsung buka web app. Hapus output = file di GitHub ikut dihapus.
- **Cancel & hapus** ada di semua menu: cancel job yang lagi jalan, hapus riwayat antrian, hapus output/riset (folder dipindah ke Trash Mac, bisa dikembalikan; produk di Scalev nggak ikut kehapus), stop chat.
- **Auto update**: tiap commit, demo dibuild ulang (git hook `pre-commit`) dan service di Mac di-restart (`post-commit`). Web/PWA yang lagi kebuka ngecek versi dan reload sendiri ke versi terbaru.
- Tiap riset/ACC/chat pakai kuota Claude Code kamu.
