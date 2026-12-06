// MODE DEMO (GitHub Pages): semua /api/* dijawab dari data contoh di browser.
// Versi asli jalan di Mac dan pakai Claude Code + skill virtual-office-nehruw.
(function () {
  window.VO_DEMO = true;
  window.VO_FILE_URL = (p) => 'demo-files/' + p.split('/').map(encodeURIComponent).join('/');

  const today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10); // tanggal WIB
  const PROD = 'Produk/Contoh - Planner Libur Sekolah Anak';
  const mk = (kode, niche, nama, harga, format, target, sekarang, skor, extra = {}) => ({
    kode, niche, nama, harga, format, target, kenapa_sekarang: sekarang,
    bukti: 'DATA CONTOH (di versi asli diisi hasil riset Ads Library, marketplace & tren)',
    target_cpa: harga / 2, max_cpc: Math.round((harga / 2) * 0.8 * 0.12 * 0.4), skor,
    kenapa_beli: '', terbaik: false, skor_rendah: skor < 7, ...extra,
  });
  const ideas = [
    mk('P1', 'Parenting & anak', 'Planner Libur Sekolah Anak 14 Hari', 99000, 'PDF printable', 'Ortu anak TK–SD usia 28–40 th', 'Libur semester mulai pertengahan Desember', 8, { terbaik: true }),
    mk('P2', 'Parenting & anak', 'Kartu Rutinitas Pagi Anak', 79000, 'PDF printable', 'Ortu anak 3–7 th', 'Persiapan semester baru Januari', 7),
    mk('AI1', 'AI web app', 'Kalkulator Harga Jual UMKM', 119000, 'Web app HTML single-file', 'Pemilik usaha rumahan', 'Akhir tahun banyak yang mulai usaha', 8, { terbaik: true, kenapa_beli: 'Hitung HPP + margin dalam 1 menit tanpa Excel, jalan offline di HP.' }),
    mk('AI2', 'AI web app', 'Generator Jadwal Konten 30 Hari', 99000, 'Web app HTML single-file', 'Online seller pemula', 'Persiapan konten awal tahun', 6, { kenapa_beli: 'Jadwal + ide caption sekali klik, tombol copy prompt ke ChatGPT gratis.' }),
    mk('K1', 'Kuliner & usaha rumahan', 'Resep Kue Kering Natal & Tahun Baru + HPP', 99000, 'PDF', 'Ibu rumah tangga yang jualan', 'Musim pesanan hampers akhir tahun', 8, { terbaik: true }),
    mk('B1', 'Bahasa asing', 'Drill Kosakata JFT-Basic 60 Hari', 149000, 'PDF + tracker', 'Calon pekerja SSW Jepang', 'Jadwal tes awal tahun', 7, { terbaik: true }),
    mk('T1', 'Paket 30+ template', '35 Template Notion Keuangan UMKM', 99000, 'Template Notion', 'UMKM & freelancer', 'Tutup buku akhir tahun', 8, { terbaik: true }),
    mk('O1', 'Preset / script / otomasi', 'Script Rekap Pesanan Google Sheets', 119000, 'Google Apps Script', 'Seller yang catat order manual', 'Lonjakan order 12.12 & akhir tahun', 7, { terbaik: true }),
    mk('C1', 'Kalkulator', 'Kalkulator Budget Liburan Keluarga', 79000, 'Kalkulator HTML', 'Keluarga muda', 'Musim liburan Natal & Tahun Baru', 7, { terbaik: true }),
    mk('G1', 'Tutorial skill baru', 'Panduan Hidroponik Wick di Balkon', 99000, 'PDF', 'Warga kota tanpa lahan', 'Musim hujan, cocok mulai semai', 6, { terbaik: true }),
  ];
  const riset = {
    tanggal: today,
    konteks_kalender: 'DATA CONTOH: libur sekolah mulai pertengahan Desember, musim hampers Natal & Tahun Baru, gajian akhir bulan.',
    ideas,
    top3: [
      { kode: 'P1', alasan: 'Momen libur sekolah pas banget, pain ortu jelas, produk bisa jadi 1 hari.' },
      { kode: 'AI1', alasan: 'Masalah spesifik UMKM, value tinggi dibanding harga.' },
      { kode: 'K1', alasan: 'Demand musiman akhir tahun tinggi.' },
    ],
    sumber: [],
  };

  const tree = (base, files) => files.map((f) => (Array.isArray(f) ? { name: f[0], path: `${base}/${f[0]}`, dir: true, children: tree(`${base}/${f[0]}`, f[1]) } : { name: f, path: `${base}/${f}`, size: 4200, mtime: Date.now() }));
  const produk = [{
    name: 'Contoh - Planner Libur Sekolah Anak', path: PROD, status: 'done', mtime: Date.now(),
    idea: ideas[0],
    tree: tree(PROD, [
      ['1-Produk', ['Planner Libur Sekolah Anak.html', ['Order Bump', ['Stiker Reward Anak.html']], 'Cara Kirim Produk.md']],
      ['2-Landing Page', ['landing-page.html']],
      ['3-Konten Iklan', ['Creative Iklan Planner Libur Sekolah Anak.md']],
      ['4-Prompt Custom GPT', ['Instructions Custom GPT.md', 'Conversation Starters.md', 'Knowledge - Brief Produk.md']],
      'RINGKASAN.md',
    ]),
  }];
const STEP_LABELS = [['produk', 'Bikin produk + order bump'], ['hosting', 'Upload file produk ke GitHub (link akses)'], ['lp', 'Bikin landing page'], ['scalev', 'Upload ke Scalev (LP + checkout)'], ['iklan', 'Bikin konten iklan'], ['gpt', 'Bikin prompt Custom GPT'], ['ringkasan', 'Ringkasan + checklist']];
  const mkSteps = (st) => STEP_LABELS.map(([key, label]) => ({ key, label, status: st, log: [] }));
  let acc = { P1: { status: 'done', folder: PROD, nama: ideas[0].nama } };
  let jobs = [
    { id: 'j2', type: 'acc', title: 'ACC P1 · Planner Libur Sekolah Anak 14 Hari', status: 'done', steps: mkSteps('done'), cost: 3.1, created: new Date(Date.now() - 36e5).toISOString(), source: 'manual', log: ['🔧 Skill virtual-office-nehruw', '🔧 Write 1-Produk/Planner Libur Sekolah Anak.html', '🔧 Write 2-Landing Page/landing-page.html', '🔧 Write 3-Konten Iklan/Creative Iklan Planner Libur Sekolah Anak.md', '🔧 Write 4-Prompt Custom GPT/Instructions Custom GPT.md', '🔧 Write RINGKASAN.md'], result: '**Produk jadi** (contoh). Cek folder di tab Produk.' },
    { id: 'j1', type: 'riset', title: `Riset 30 ide · ${today}`, status: 'done', created: new Date(Date.now() - 72e5).toISOString(), source: 'jadwal', log: ['🔧 Skill virtual-office-nehruw', '🔧 WebSearch Meta Ads Library parenting libur sekolah', '🔧 WebSearch tren kue kering natal 2026', '🔧 Write Riset Harian/ide.json'], result: 'Riset selesai (contoh).' },
  ];
  const chats = {
    c1: { id: 'c1', title: 'Contoh: revisi hook produk P1', updated: new Date().toISOString(), messages: [
      { role: 'user', text: 'Bikinin 3 hook baru buat Planner Libur Sekolah, angle beda-beda' },
      { role: 'assistant', tools: ['Read 3-Konten Iklan/Creative Iklan Planner Libur Sekolah Anak.md'], text: '**3 hook baru** (contoh):\n\n1. *Situasi relatable:* "Hari ke-3 libur, anak udah bilang bosen 12 kali?"\n2. *Kesalahan umum:* "Libur sekolah bukan berarti bebas gadget seharian."\n3. *Cara kerja produk:* "14 hari, 14 kegiatan, tinggal print dan tempel di kulkas."\n\nMau gue tambahin ke file Creative Iklan sebagai Batch 3?' },
    ] },
  };

  let es = null;
  window.EventSource = function () { es = this; this.onmessage = null; this.onerror = null; this.close = () => {}; };
  const emit = (d) => es && es.onmessage && es.onmessage({ data: JSON.stringify(d) });
  const ok = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, opts = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    if (!url.startsWith('/api/')) return realFetch(input, opts);
    const method = (opts.method || 'GET').toUpperCase();
    const body = opts.body ? JSON.parse(opts.body) : {};
    const path = url.split('?')[0];
    await new Promise((r) => setTimeout(r, 120));

    if (path === '/api/status') return ok({ today, schedule: '10:00', timezone: 'Asia/Jakarta', ideaCount: 30, outputDir: '/Volumes/Data/!Agent Prodig 50k Sehari (demo)', outputOk: true, busy: false, queue: 0, host: 'Mode demo', jobs });
    if (path === '/api/login') return ok({ ok: true });
    if (path === '/api/riset') return ok([{ date: today, count: ideas.length, hasJson: true, hasMd: false }]);
    if (path.startsWith('/api/riset/') && path !== '/api/riset/run') return ok({ date: today, data: riset, md: '', acc });
    if (path === '/api/riset/run') { alert('Mode demo: di versi asli ini jalanin riset 30 ide pakai Claude Code di Mac (10–30 menit).'); return ok({}); }
    if (path === '/api/acc') {
      alert('⚠️ INI DEMO, BUKAN APP ASLI.\n\nACC di sini cuma simulasi: nggak bikin produk, nggak upload ke Scalev, dan nggak masuk Output.\n\nBuat ACC beneran, buka app asli yang jalan di Mac kamu (http://<IP-Mac>:8787), bukan link github.io.');
      const idea = ideas.find((i) => i.kode === body.kode);
      acc[body.kode] = { status: 'running', folder: PROD, nama: idea.nama };
      const job = { id: 'j' + Date.now(), type: 'acc', title: `ACC ${idea.kode} · ${idea.nama}`, status: 'running', created: new Date().toISOString(), started: new Date().toISOString(), source: 'demo', log: [], steps: mkSteps('pending') };
      jobs.unshift(job); emit({ kind: 'job', job });
      const fake = { hosting: '📤 Upload PDF ke GitHub', produk: 'Write 1-Produk/produk.html', lp: 'Write 2-Landing Page/landing-page.html', scalev: 'chrome:navigate app.scalev.id', iklan: 'Write 3-Konten Iklan/Creative Iklan.md', gpt: 'Write 4-Prompt Custom GPT/Instructions Custom GPT.md', ringkasan: 'Write RINGKASAN.md' };
      job.steps.forEach((st, i) => {
        setTimeout(() => { if (job.status === 'cancelled') return; st.status = 'running'; st.started = new Date().toISOString(); st.log = ['🔧 ' + fake[st.key]]; job.current = st.key; emit({ kind: 'job', job }); }, i * 2200);
        setTimeout(() => { if (job.status === 'cancelled') return; st.status = 'done'; emit({ kind: 'job', job }); }, i * 2200 + 2000);
      });
      setTimeout(() => { if (job.status === 'cancelled') { acc[body.kode].status = 'cancelled'; return; } acc[body.kode].status = 'done'; job.status = 'done'; job.result = 'Mode demo: di versi asli semua tahap beneran dikerjain Claude di Mac.'; emit({ kind: 'job', job }); }, STEP_LABELS.length * 2200 + 200);
      return ok(acc[body.kode]);
    }
    if (path === '/api/version') return realFetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    if (/^\/api\/jobs\/[^/]+\/cancel$/.test(path)) {
      const j = jobs.find((x) => x.id === path.split('/')[3]);
      if (j) { j.status = 'cancelled'; (j.steps || []).forEach((st) => { if (st.status !== 'done') st.status = 'cancelled'; }); emit({ kind: 'job', job: j }); }
      return ok({ ok: true });
    }
    if (/^\/api\/jobs\/[^/]+$/.test(path) && method === 'DELETE') { jobs = jobs.filter((x) => x.id !== path.split('/')[3]); return ok({ ok: true }); }
    if (path === '/api/jobs' && method === 'DELETE') { jobs = jobs.filter((x) => ['running', 'queued'].includes(x.status)); return ok({ ok: true }); }
    if (path === '/api/output/delete' || path === '/api/riset/delete') { alert('Mode demo: di versi asli folder dipindah ke Trash Mac.'); return ok({ ok: true }); }
    if (/\/api\/chats\/[^/]+\/cancel$/.test(path)) return ok({ ok: true });
    if (path === '/api/scalev') { alert('Mode demo: di versi asli ini buka Chrome di Mac dan upload LP + checkout ke Scalev.'); return ok({}); }
    if (path === '/api/output') return ok([{
      name: produk[0].name, path: PROD, mtime: Date.now(), idea: ideas[0],
      produk: { nama: ideas[0].nama, harga: 99000, harga_coret: 149000, tipe: 'printable', order_bump: { nama: 'Stiker Reward Anak', harga: 24000 } },
      scalev: { status: 'ok', lp_url: new URL(window.VO_FILE_URL(PROD + '/2-Landing Page/landing-page.html'), location.href).href, checkout_url: new URL(window.VO_FILE_URL(PROD + '/2-Landing Page/landing-page.html'), location.href).href + '#order', produk_url: new URL(window.VO_FILE_URL(PROD + '/1-Produk/Planner Libur Sekolah Anak.html'), location.href).href, dashboard_url: '', pixel: 'terpasang', catatan: '⚠️ INI DEMO: link di atas cuma file contoh di GitHub. Di app asli (di Mac kamu) link-nya dari toko Scalev kamu (…myscalev.com), dibikin agent lewat Chrome.' },
      files: {
        produk: PROD + '/1-Produk/Planner Libur Sekolah Anak.html', lp: PROD + '/2-Landing Page/landing-page.html',
        iklan: PROD + '/3-Konten Iklan/Creative Iklan Planner Libur Sekolah Anak.md', gpt: PROD + '/4-Prompt Custom GPT/Instructions Custom GPT.md', ringkasan: PROD + '/RINGKASAN.md',
      },
      akses: { format: 'pdf', produk: { url: new URL(window.VO_FILE_URL(PROD + '/1-Produk/Planner Libur Sekolah Anak.html'), location.href).href } },
      job: { id: 'j2', status: 'done' }, tree: produk[0].tree,
    }]);
    if (path === '/api/produk') return ok(produk);
    if (path === '/api/chats' && method === 'GET') return ok(Object.values(chats).map(({ id, title, updated }) => ({ id, title, updated, busy: false })));
    if (path === '/api/chats' && method === 'POST') { const id = 'c' + Date.now(); chats[id] = { id, title: 'Chat baru', updated: new Date().toISOString(), messages: [] }; return ok(chats[id]); }
    const m = path.match(/^\/api\/chats\/([^/]+)(\/message)?$/);
    if (m) {
      const c = chats[m[1]];
      if (method === 'DELETE') { delete chats[m[1]]; return ok({ ok: true }); }
      if (!m[2]) return ok(c);
      c.messages.push({ role: 'user', text: body.text });
      if (c.title === 'Chat baru') c.title = body.text.slice(0, 50);
      const reply = 'Ini **mode demo** di GitHub, jadi gue belum nyambung ke Claude Code.\n\nDi versi asli (jalan di Mac lo), chat ini pakai skill `virtual-office-nehruw`: bisa `ACC K2`, `CEK` + angka iklan, revisi hook/LP/produk, dan hasilnya langsung disimpan ke folder.';
      let i = 0;
      const tick = setInterval(() => {
        const chunk = reply.slice(i, i + 6); i += 6;
        if (chunk) emit({ kind: 'chat', id: c.id, delta: chunk });
        else { clearInterval(tick); c.messages.push({ role: 'assistant', text: reply }); emit({ kind: 'chat', id: c.id, done: true }); }
      }, 25);
      return ok({ ok: true });
    }
    return ok({});
  };

  document.addEventListener('DOMContentLoaded', () => {
    const bar = document.createElement('div');
    bar.className = 'demo-bar';
    bar.innerHTML = '👀 <b>Mode demo</b> · data contoh, bukan hasil riset asli. Versi asli jalan di Mac pakai Claude Code. <a href="https://github.com/nehru99/agentprodig" target="_blank">Lihat repo →</a>';
    document.body.prepend(bar); document.body.classList.add('demo');
  });
})();
