const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = (n) => (typeof n === 'number' ? 'Rp' + n.toLocaleString('id-ID') : esc(n));
const md = (s) => (window.marked && window.DOMPurify ? DOMPurify.sanitize(marked.parse(String(s || ''))) : `<pre>${esc(s)}</pre>`);
const NICHE = { P: 'Parenting', AI: 'AI Web App', K: 'Kuliner', B: 'Bahasa', T: 'Template', O: 'Otomasi', C: 'Kalkulator', G: 'Tutorial' };

function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.remove('hidden'); clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.add('hidden'), 2600); }

async function api(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  if (r.status === 401 && url !== '/api/login') { showLogin(); throw new Error('login'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

// ---------- login ----------
function showLogin() { $('#login').classList.remove('hidden'); $('#app').classList.add('hidden'); $('#pin').focus(); }
$('#loginForm').onsubmit = async (e) => {
  e.preventDefault();
  try { await api('/api/login', { method: 'POST', body: { pin: $('#pin').value.trim() } }); $('#login').classList.add('hidden'); boot(); }
  catch (err) { $('#loginErr').textContent = err.message; }
};

// ---------- tabs ----------
let currentTab = ['ide', 'antrian', 'output', 'chat'].includes(localStorage.vo_tab) ? localStorage.vo_tab : 'ide';
function setTab(t) {
  currentTab = t; localStorage.vo_tab = t;
  $$('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.tab === t));
  $$('.tab').forEach((s) => s.classList.toggle('active', s.id === 'tab-' + t));
  if (t === 'output') loadOutput();
  if (t === 'antrian') loadStatus();
  if (t === 'chat') loadChats();
  if (t === 'ide') loadRisetList();
}
$$('#nav a').forEach((a) => (a.onclick = () => setTab(a.dataset.tab)));

// ---------- status / jobs ----------
let status = { jobs: [] };
async function loadStatus() {
  status = await api('/api/status');
  checkVersion(status.version);
  $('#hostName').textContent = status.host;
  $('#settingsInfo').textContent = `Riset otomatis tiap ${status.schedule} WIB · ${status.ideaCount} ide · output: ${status.outputDir}${status.outputOk ? '' : ' ⚠️ drive nggak ketemu'}`;
  $('#ideSub').textContent = `Riset otomatis tiap jam ${status.schedule} WIB, ${status.ideaCount} ide per hari. Pilih satu, tap ACC, sisanya agent yang kerjain.`;
  $('#sideFoot').innerHTML = `Jadwal riset <b class="hl">${status.schedule} WIB</b><br>${status.outputOk ? 'Drive Data terhubung' : '⚠️ Drive Data nggak ketemu'}`;
  renderJobs(); renderBanner();
}
// countdown ke riset berikutnya (WIB)
function tickCountdown() {
  if (!status.schedule) return;
  const [h, m] = status.schedule.split(':').map(Number);
  const now = new Date();
  const wib = new Date(now.getTime() + (now.getTimezoneOffset() + 420) * 60000);
  const next = new Date(wib); next.setHours(h, m, 0, 0);
  if (next <= wib) next.setDate(next.getDate() + 1);
  const d = Math.floor((next - wib) / 1000);
  const pad = (n) => String(n).padStart(2, '0');
  $('#nextRiset').textContent = `${pad(Math.floor(d / 3600))}:${pad(Math.floor(d / 60) % 60)}:${pad(d % 60)}`;
}
setInterval(tickCountdown, 1000);

const ST_LABEL = { queued: 'antre', running: 'jalan…', done: 'selesai', error: 'gagal', warning: 'selesai, ada catatan', pending: 'nunggu', skipped: 'dilewati', cancelled: 'dibatalin' };
const ST_ICON = { done: '✓', running: '', error: '!', pending: '', skipped: '–', cancelled: '✕' };
const ago = (t) => { if (!t) return ''; const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? 'barusan' : m < 60 ? `${m} mnt` : `${Math.floor(m / 60)} jam ${m % 60} mnt`; };
function jobCard(j) {
  const steps = j.steps || [{ key: 'main', label: j.type === 'riset' ? `Riset ${status.ideaCount || 30} ide (web search + skill)` : 'Proses', status: j.status === 'queued' ? 'pending' : j.status === 'warning' ? 'done' : j.status, log: j.log, progress: j.progress, started: j.started }];
  const doneN = steps.filter((x) => x.status === 'done').length;
  const pct = Math.round((doneN / steps.length) * 100);
  const cur = steps.find((x) => x.status === 'running');
  return `<div class="job ${j.status}">
    <div class="h"><b>${esc(j.title)}</b><span class="st ${j.status}">${ST_LABEL[j.status] || j.status}</span></div>
    <small class="muted">${j.status === 'running' ? 'jalan ' + ago(j.started) : new Date(j.created).toLocaleString('id-ID')}${j.cost ? ' · $' + j.cost.toFixed(2) : ''}</small>
    <div class="bar"><i style="width:${j.status === 'done' || j.status === 'warning' ? 100 : pct}%"></i></div>
    <ol class="stepper">${steps.map((x, i) => `<li class="${x.status}">
      <span class="dotc">${x.status === 'running' ? '<span class="spin"></span>' : ST_ICON[x.status] || i + 1}</span>
      <div><b>${esc(x.label)}</b>${x.status === 'running' ? ` <small class="hl">· lagi dikerjain ${ago(x.started)}</small>` : x.status === 'error' ? ` <small class="err-t">· gagal</small>` : ''}
      ${x.note ? `<p class="muted note">${esc(x.note)}</p>` : ''}
      ${x.status === 'running' && ((x.log && x.log.length) || x.progress) ? `<div class="joblog">${esc([...(x.log || []).slice(-4), x.progress].filter(Boolean).join('\n'))}</div>` : ''}</div></li>`).join('')}</ol>
    ${(j.status === 'done' || j.status === 'warning') && j.type !== 'riset' ? `<button class="btn primary sm" data-go="output">Lihat output <span>→</span></button>` : ''}
    ${(j.status === 'done' || j.status === 'warning') && j.type === 'riset' ? `<button class="btn primary sm" data-go="ide">Lihat ide <span>→</span></button>` : ''}
    ${cur ? '' : j.result ? `<details><summary>Catatan agent</summary><div class="md">${md(j.result)}</div></details>` : ''}
    <div class="job-actions">${['running', 'queued'].includes(j.status)
      ? `<button class="btn sm danger" data-cancel="${j.id}">${j.cancelled ? 'Lagi dibatalin…' : '✕ Cancel'}</button>`
      : `<button class="btn sm ghost-danger" data-deljob="${j.id}">🗑 Hapus dari riwayat</button>`}</div>
  </div>`;
}
function renderJobs() {
  const active = status.jobs.filter((j) => j.status === 'running' || j.status === 'queued').reverse();
  const hist = status.jobs.filter((j) => !(j.status === 'running' || j.status === 'queued'));
  $('#queueList').innerHTML = active.length ? active.map(jobCard).join('') : '<div class="card"><b>Antrian kosong.</b><p class="muted" style="margin:6px 0 0">ACC ide di tab Ide, nanti progresnya muncul di sini.</p></div>';
  $('#historyList').innerHTML = hist.length ? hist.slice(0, 15).map(jobCard).join('') : '<p class="muted">Belum ada.</p>';
  $$('#tab-antrian [data-go]').forEach((b) => (b.onclick = () => setTab(b.dataset.go)));
  $$('#tab-antrian [data-cancel]').forEach((b) => (b.onclick = async () => {
    if (!confirm('Cancel kerjaan ini? Tahap yang lagi jalan langsung dihentikan.')) return;
    try { await api(`/api/jobs/${b.dataset.cancel}/cancel`, { method: 'POST' }); toast('Dibatalin'); loadStatus(); } catch (e) { toast(e.message); }
  }));
  $$('#tab-antrian [data-deljob]').forEach((b) => (b.onclick = async () => {
    if (!confirm('Hapus dari riwayat? (File output nggak ikut kehapus)')) return;
    try { await api(`/api/jobs/${b.dataset.deljob}`, { method: 'DELETE' }); loadStatus(); } catch (e) { toast(e.message); }
  }));
  const n = active.length; $('#qBadge').textContent = n; $('#qBadge').classList.toggle('hidden', !n);
}
$('#clearHistory').onclick = async () => {
  if (!confirm('Hapus semua riwayat di Antrian? (File output nggak ikut kehapus)')) return;
  await api('/api/jobs', { method: 'DELETE' }); toast('Riwayat dibersihin'); loadStatus();
};
function renderBanner() {
  const run = status.jobs.find((j) => j.status === 'running' || j.status === 'queued');
  const b = $('#runningBanner');
  if (run) { b.innerHTML = `<div class="spin"></div><span>${esc(run.title)} — ${run.status === 'running' ? 'lagi dikerjain' : 'antre'}… (bisa 10–30 menit)</span>`; b.classList.remove('hidden'); }
  else b.classList.add('hidden');
  const risetBusy = !!status.jobs.find((j) => j.type === 'riset' && (j.status === 'running' || j.status === 'queued'));
  $('#runRiset').disabled = risetBusy; $('#promoRun').disabled = risetBusy;
  $('#promoRun').textContent = risetBusy ? 'Lagi riset…' : 'Riset sekarang';
  tickCountdown();
}
$('#promoRun').onclick = () => $('#runRiset').click();
$('#runRiset').onclick = async () => {
  if (!confirm('Mulai riset ide sekarang? Prosesnya bisa 10–30 menit.')) return;
  await api('/api/riset/run', { method: 'POST' }); toast('Riset dimulai'); loadStatus();
};

// ---------- ide ----------
let risetData = null, nicheFilter = 'ALL', risetDays = [], openDay, daysInit = false;
const fmtDay = (d) => new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
async function loadRisetList() {
  risetDays = await api('/api/riset');
  if (!daysInit) { openDay = risetDays.length ? risetDays[0].date : null; daysInit = true; } // pertama buka: tanggal terbaru kebuka
  if (openDay && !risetDays.some((d) => d.date === openDay)) openDay = null;
  renderDays();
  if (openDay) loadRiset(openDay); else { risetData = null; renderIdeas(); }
}
function renderDays() {
  const box = $('#ideDays'), body = $('#dayBody');
  $('#dayHold').appendChild(body); // amankan isi sebelum list digambar ulang
  box.innerHTML = risetDays.length ? risetDays.map((d) => `<div class="day ${d.date === openDay ? 'open' : ''}">
      <div class="day-h" data-day="${d.date}"><span class="chev">›</span>
        <div class="t"><b>${esc(fmtDay(d.date))}${d.date === (status && status.today) ? ' <span class="tag-acc done">hari ini</span>' : ''}</b>
        <small class="muted">${d.count ? `${d.count} ide` : 'lagi diriset…'}${d.acc ? ` · <span class="hl">${d.acc} di-ACC</span>` : ''}</small></div>
        <button class="iconbtn" title="Hapus riset tanggal ini" data-delday="${d.date}">🗑</button></div>
      <div class="day-b"></div></div>`).join('')
    : '<div class="card muted">Belum ada riset. Tunggu jadwal jam 10 pagi, atau tap <b>Riset sekarang</b>.</div>';
  const openB = $('.day.open .day-b', box);
  if (openB) openB.appendChild(body);
  $$('.day-h', box).forEach((h) => (h.onclick = (e) => {
    if (e.target.closest('[data-delday]')) return;
    const d = h.dataset.day;
    openDay = openDay === d ? null : d;
    renderDays();
    if (openDay) { risetData = null; loadRiset(openDay); setTimeout(() => h.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }
    else { risetData = null; renderIdeas(); }
  }));
  $$('[data-delday]', box).forEach((b) => (b.onclick = async (e) => {
    e.stopPropagation();
    const d = b.dataset.delday;
    if (!confirm(`Hapus hasil riset ${fmtDay(d)}?\n\nFolder riset dipindah ke Trash Mac (masih bisa dikembalikan). Produk yang udah di-ACC nggak ikut kehapus.`)) return;
    try { await api('/api/riset/delete', { method: 'POST', body: { date: d } }); toast('Riset dihapus'); if (openDay === d) { openDay = null; risetData = null; } loadRisetList(); } catch (err) { toast(err.message); }
  }));
}
async function loadRiset(date) { const r = await api('/api/riset/' + date); if (date !== openDay) return; risetData = r; renderIdeas(); }

function renderStats(items) { $('#stats').innerHTML = items.map(([n, l]) => `<div class="stat"><b>${esc(n)}</b><span>${esc(l)}</span></div>`).join(''); }
function renderIdeas() {
  const d = risetData && risetData.data;
  const list = $('#ideList'), mdBox = $('#ideMd');
  $('#ideCtx').classList.toggle('hidden', !(d && d.konteks_kalender));
  if (d && d.konteks_kalender) $('#ideCtx').innerHTML = `📅 ${esc(d.konteks_kalender)}`;
  if (!d) {
    $('#top3wrap').classList.add('hidden'); $('#nicheChips').innerHTML = '';
    renderStats([[risetDays.length, 'hari riset'], [status.ideaCount || 30, 'ide tiap riset'], [status.schedule || '10:00', 'jadwal riset (WIB)'], ['4', 'aset per produk ACC']]);
    list.innerHTML = risetData && risetData.md ? '' : '<div class="card muted">Ide tanggal ini belum siap (riset masih jalan atau gagal).</div>';
    mdBox.classList.toggle('hidden', !(risetData && risetData.md)); if (risetData && risetData.md) mdBox.innerHTML = md(risetData.md);
    return;
  }
  mdBox.classList.add('hidden');
  const t3 = d.top3 || [];
  const byKode = Object.fromEntries(d.ideas.map((i) => [i.kode, i]));
  $('#top3wrap').classList.toggle('hidden', !t3.length);
  $('#top3').innerHTML = t3.map((t, i) => `<div class="t"><span class="rank">#${i + 1} · ${esc(t.kode)}</span><h4>${esc(byKode[t.kode] ? byKode[t.kode].nama : t.kode)}</h4><p>${esc(t.alasan)}</p></div>`).join('');
  const accCount = Object.values(risetData.acc || {}).filter((a) => a.status !== 'error').length;
  const avg = d.ideas.length ? (d.ideas.reduce((s, i) => s + (Number(i.skor) || 0), 0) / d.ideas.length).toFixed(1) : '-';
  renderStats([[d.ideas.length, 'ide di tanggal ini'], [d.ideas.filter((i) => i.skor >= 8).length, 'ide skor 8+ (layak dites)'], [avg, 'rata-rata skor ide'], [accCount, 'ide udah di-ACC']]);
  const prefixes = [...new Set(d.ideas.map((i) => i.kode.replace(/\d+$/, '')))];
  $('#nicheChips').innerHTML = ['ALL', ...prefixes].map((p) => `<button class="chip ${p === nicheFilter ? 'active' : ''}" data-p="${p}">${p === 'ALL' ? 'Semua' : p + ' · ' + (NICHE[p] || '')}</button>`).join('');
  $$('#nicheChips .chip').forEach((c) => (c.onclick = () => { nicheFilter = c.dataset.p; renderIdeas(); }));
  const acc = risetData.acc || {};
  list.innerHTML = d.ideas.filter((i) => nicheFilter === 'ALL' || i.kode.replace(/\d+$/, '') === nicheFilter).map((i) => {
    const sc = i.skor >= 8 ? '' : i.skor >= 7 ? 'mid' : 'low';
    const a = acc[i.kode];
    const action = a
      ? `<span class="tag-acc ${a.status}">${{ running: '⏳ lagi dibikin', done: '✅ udah jadi', error: '⚠️ gagal', cancelled: '✕ dibatalin' }[a.status]}</span>
         ${['error', 'cancelled'].includes(a.status) ? `<button class="btn sm primary" data-acc="${i.kode}">Coba lagi</button>` : a.status === 'running' ? `<button class="btn sm" data-go="antrian">Lihat progres</button>` : `<button class="btn sm" data-go="output">Lihat output</button>`}`
      : `<button class="btn primary" data-acc="${i.kode}">ACC ide ini <span>→</span></button>`;
    return `<div class="idea ${i.terbaik ? 'best' : ''} ${i.skor_rendah ? 'low' : ''}">
      <div class="h"><span class="kode">${esc(i.kode)}</span><h3>${i.terbaik ? '⭐ ' : ''}${esc(i.nama)}</h3><span class="score ${sc}">${esc(i.skor)}/10</span></div>
      <div class="meta"><span class="price">${rp(i.harga)}</span><span>${esc(i.format)}</span><span>CPA ${rp(i.target_cpa)}</span><span>Max CPC ${rp(i.max_cpc)}</span></div>
      <ul class="checks">
        <li><span><b>Target:</b> ${esc(i.target)}</span></li>
        <li><span><b>Kenapa sekarang:</b> ${esc(i.kenapa_sekarang)}</span></li>
        <li><span><b>Bukti demand:</b> ${esc(i.bukti)}</span></li>
        ${i.kenapa_beli ? `<li><span><b>Kenapa harus beli:</b> ${esc(i.kenapa_beli)}</span></li>` : ''}
      </ul>
      ${i.skor_rendah ? '<p class="muted">⚠️ skor rendah, nggak disaranin dites</p>' : ''}
      <div class="actions">${action}</div>
    </div>`;
  }).join('');
  $$('[data-acc]', list).forEach((b) => (b.onclick = () => doAcc(b.dataset.acc)));
  $$('[data-go]', list).forEach((b) => (b.onclick = () => setTab(b.dataset.go)));
}
function pickFormat(i) {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'sheet';
    el.innerHTML = `<div class="sheet-card fmt"><h3>ACC ${esc(i.kode)} · ${esc(i.nama)}</h3>
      <p class="muted">Produknya mau dibikin bentuk apa? File di-hosting di GitHub, pembeli dapat link <b>"Akses / Download produk di sini"</b> dari Scalev.</p>
      <button class="fopt" data-f="pdf"><span>📕</span><div><b>PDF</b><small>Link langsung auto-download PDF</small></div></button>
      <button class="fopt" data-f="webapp"><span>🚀</span><div><b>Web App</b><small>Link langsung buka aplikasinya</small></div></button>
      <button class="fopt" data-f="both"><span>📦</span><div><b>PDF + Web App</b><small>Auto-download PDF + tombol buka app</small></div></button>
      <p class="muted small">Habis itu agent jalan sendiri: produk → upload GitHub → LP → Scalev (produk, checkout, LP) → konten iklan → prompt GPT. 20–60 menit.</p>
      <button class="btn block" data-f="">Batal</button></div>`;
    document.body.appendChild(el);
    el.onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b && e.target !== el) return; el.remove(); resolve(b ? b.dataset.f || null : null); };
  });
}
async function doAcc(kode) {
  const i = risetData.data.ideas.find((x) => x.kode === kode);
  const format = await pickFormat(i);
  if (!format) return;
  try { await api('/api/acc', { method: 'POST', body: { date: risetData.date, kode, format } }); toast(`ACC ${kode} masuk antrian`); await loadStatus(); setTab('antrian'); }
  catch (e) { toast(e.message); }
}

// ---------- output ----------
const linkRow = (icon, label, url) => url
  ? `<div class="lrow"><span>${icon}</span><div class="lt"><b>${label}</b><a href="${esc(url)}" target="_blank" rel="noopener">${esc(url.replace(/^https?:\/\//, ''))}</a></div><button class="btn sm" data-copy="${esc(url)}">Copy</button><a class="btn sm primary" href="${esc(url)}" target="_blank" rel="noopener">Buka</a></div>`
  : `<div class="lrow off"><span>${icon}</span><div class="lt"><b>${label}</b><small class="muted">belum ada</small></div></div>`;
const outOpen = new Set();
async function loadOutput() {
  const list = await api('/api/output');
  const box = $('#outputList');
  if (!list.length) { box.innerHTML = '<div class="card"><b>Belum ada output.</b><p class="muted" style="margin:6px 0 0">ACC ide dulu di tab Ide, hasilnya muncul di sini.</p></div>'; return; }
  $$('details.out', box).forEach((d) => (d.open ? outOpen.add(d.dataset.path) : outOpen.delete(d.dataset.path)));
  box.innerHTML = list.map((p) => {
    const sc = p.scalev || {};
    const running = p.job && (p.job.status === 'running' || p.job.status === 'queued');
    const price = (p.produk && p.produk.harga) || (p.idea && p.idea.harga);
    const fileBtn = (k, icon, label) => p.files[k] ? `<button class="olink" data-file="${esc(p.files[k])}"><span>${icon}</span><b>${label}</b><small>${esc(p.files[k].split('/').pop())}</small></button>` : `<div class="olink off"><span>${icon}</span><b>${label}</b><small>${running ? 'lagi dibikin…' : 'belum ada'}</small></div>`;
    const scBadge = sc.lp_url ? `<span class="tag-acc done">LP live</span>` : running ? `<span class="tag-acc running">⏳ diproses</span>` : `<span class="tag-acc error">Belum di Scalev</span>`;
    return `<details class="out" data-path="${esc(p.path)}" ${outOpen.has(p.path) ? 'open' : ''}>
      <summary class="out-h"><span class="chev">›</span><div class="t"><b>${esc(p.name)}</b><small class="muted">${p.idea ? esc(p.idea.kode) + ' · ' : ''}<span class="hl">${price ? rp(price) : ''}</span>${p.produk && p.produk.order_bump ? ` · bump ${rp(p.produk.order_bump.harga)}` : ''}</small></div>${scBadge}</summary>
      <div class="out-b">
      <div class="scalev">
        <p class="eyebrow">Scalev</p>
        ${sc.lp_url ? `${linkRow('🌐', 'Link LP + checkout', sc.lp_url)}${sc.checkout_url && sc.checkout_url !== sc.lp_url ? linkRow('🛒', 'Checkout lama (terpisah)', sc.checkout_url) : ''}${linkRow('📦', 'Link akses produk', (p.akses && p.akses.produk.url) || sc.produk_url)}${p.akses && p.akses.order_bump ? linkRow('🎁', 'Link akses order bump', p.akses.order_bump.url) : ''}
          <button class="btn sm block" data-copy="${esc(['LP + checkout: ' + sc.lp_url, ((p.akses && p.akses.produk.url) || sc.produk_url) && 'Produk: ' + ((p.akses && p.akses.produk.url) || sc.produk_url)].filter(Boolean).join('\n'))}">Copy semua link</button>
          ${sc.catatan ? `<p class="${window.VO_DEMO ? 'demo-warn' : 'muted small'}">${esc(sc.catatan)}</p>` : ''}
          ${running ? '' : `<button class="btn sm block" data-scalev="${esc(p.path)}">Update LP di Scalev</button>`}`
        : running ? `${p.akses ? linkRow('📦', 'Link akses produk', p.akses.produk.url) : ''}<p class="muted">Agent lagi ngerjain. Pantau di <a data-go="antrian">Antrian</a>.</p>`
        : `${p.akses ? linkRow('📦', 'Link akses produk', p.akses.produk.url) : ''}<p class="muted">${sc.status === 'perlu_login' ? '⚠️ Scalev minta login. Login dulu di Chrome Mac, lalu tap tombol di bawah.' : sc.catatan ? esc(sc.catatan) : 'LP belum ke-upload ke Scalev.'}</p>
           <button class="btn primary block" data-scalev="${esc(p.path)}">Upload ke Scalev sekarang <span>→</span></button>`}
      </div>
      <div class="olinks">
        ${fileBtn('produk', '📕', 'File produk')}
        ${fileBtn('lp', '🌐', 'File landing page')}
        ${fileBtn('iklan', '🎬', 'Konten iklan')}
        ${fileBtn('promptVisual', '🎨', 'Prompt gambar GPT + video Flow')}
        ${fileBtn('gpt', '🤖', 'Prompt Custom GPT')}
        ${fileBtn('ringkasan', '📄', 'Ringkasan + checklist')}
      </div>
      <details class="allfiles"><summary>Semua file di folder</summary><div class="folders">${treeRows(p.tree)}</div></details>
      <div class="job-actions">${running ? `<button class="btn sm danger" data-cancel-out="${p.job.id}">✕ Cancel proses</button>` : ''}<button class="btn sm ghost-danger" data-delout="${esc(p.path)}">🗑 Hapus output ini</button></div>
    </div></details>`;
  }).join('');
  $$('[data-file]', box).forEach((b) => (b.onclick = () => openFile(b.dataset.file)));
  $$('.file', box).forEach((f) => (f.onclick = () => f.dataset.path && openFile(f.dataset.path)));
  $$('[data-copy]', box).forEach((b) => (b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); toast('Link ke-copy ✅'); } catch { fallbackCopy(b.dataset.copy); } }));
  $$('[data-go]', box).forEach((b) => (b.onclick = () => setTab(b.dataset.go)));
  $$('[data-cancel-out]', box).forEach((b) => (b.onclick = async () => {
    if (!confirm('Cancel proses produk ini?')) return;
    try { await api(`/api/jobs/${b.dataset.cancelOut}/cancel`, { method: 'POST' }); toast('Dibatalin'); loadStatus(); setTimeout(loadOutput, 800); } catch (e) { toast(e.message); }
  }));
  $$('[data-delout]', box).forEach((b) => (b.onclick = async (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!confirm('Hapus output ini?\n\n• Folder produk dipindah ke Trash Mac (masih bisa dikembalikan)\n• File produk di GitHub ikut dihapus (link akses mati)\n• Produk/LP di Scalev NGGAK ikut kehapus, hapus manual di Scalev kalau perlu')) return;
    try { await api('/api/output/delete', { method: 'POST', body: { folder: b.dataset.delout } }); toast('Output dihapus'); loadOutput(); loadStatus(); } catch (e) { toast(e.message); }
  }));
  $$('[data-scalev]', box).forEach((b) => (b.onclick = async () => {
    if (!confirm('Upload/update LP + checkout (1 halaman) ke Scalev sekarang? Pastikan Chrome di Mac nyala & udah login Scalev.')) return;
    try { await api('/api/scalev', { method: 'POST', body: { folder: b.dataset.scalev } }); toast('Masuk antrian'); await loadStatus(); setTab('antrian'); } catch (e) { toast(e.message); }
  }));
}
const kb = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const ficon = (n) => (/\.html?$/i.test(n) ? '🌐' : /\.md$/i.test(n) ? '📝' : /\.pdf$/i.test(n) ? '📕' : /\.(png|jpe?g|webp|gif)$/i.test(n) ? '🖼️' : /\.json$/i.test(n) ? '🧾' : '📄');
const fileRow = (f) => `<div class="file" data-path="${esc(f.path)}"><span>${ficon(f.name)}</span><span>${esc(f.name)}</span><small>${kb(f.size)}</small></div>`;
const treeRows = (items) => items.map((f) => (f.dir ? `<div class="file" style="cursor:default"><span>📁</span><b>${esc(f.name)}</b></div><div class="sub">${treeRows(f.children)}</div>` : fileRow(f))).join('');

let viewerText = '';
async function openFile(p) {
  const url = window.VO_FILE_URL ? window.VO_FILE_URL(p) : '/api/file?path=' + encodeURIComponent(p);
  const name = p.split('/').pop();
  $('#viewerTitle').textContent = name;
  $('#viewerOpen').href = url; $('#viewerDl').href = window.VO_FILE_URL ? url : url + '&download=1'; $('#viewerDl').setAttribute('download', name);
  const body = $('#viewerBody'); body.className = 'viewer-body'; body.innerHTML = '<div class="spin"></div>';
  $('#viewer').classList.remove('hidden');
  viewerText = '';
  if (/\.html?$/i.test(name)) {
    body.classList.add('frame');
    body.innerHTML = `<iframe src="${url}" sandbox="allow-scripts allow-forms allow-popups allow-modals"></iframe>`;
    fetch(url).then((r) => r.text()).then((t) => (viewerText = t));
  } else if (/\.(png|jpe?g|webp|gif|svg)$/i.test(name)) {
    body.innerHTML = `<img src="${url}" style="max-width:100%;display:block;margin:auto;border-radius:10px">`;
  } else if (/\.pdf$/i.test(name)) {
    body.classList.add('frame'); body.innerHTML = `<iframe src="${url}"></iframe>`;
  } else {
    viewerText = await (await fetch(url)).text();
    body.innerHTML = /\.md$/i.test(name) ? `<div class="md">${md(viewerText)}</div>` : `<pre class="raw">${esc(viewerText)}</pre>`;
  }
  $('#viewerCopy').classList.toggle('hidden', !/\.(md|html?|txt|json|js|css)$/i.test(name));
}
$('#viewerClose').onclick = () => $('#viewer').classList.add('hidden');
$('#viewerCopy').onclick = async () => { try { await navigator.clipboard.writeText(viewerText); toast('Ke-copy ✅'); } catch { fallbackCopy(viewerText); } };
function fallbackCopy(t) { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); toast('Ke-copy ✅'); }

// ---------- chat ----------
let chatId = localStorage.vo_chat || null, chatData = null, live = null;
async function loadChats() {
  const list = await api('/api/chats');
  $('#chatList').innerHTML = list.map((c) => `<div class="chat-item ${c.id === chatId ? 'active' : ''}" data-id="${c.id}"><span>${c.busy ? '⏳ ' : ''}${esc(c.title)}</span><button class="btn ghost sm" data-del="${c.id}">🗑</button></div>`).join('') || '<p class="muted" style="font-size:13px">Belum ada chat.</p>';
  $$('.chat-item').forEach((el) => (el.onclick = (e) => { if (e.target.dataset.del) return; openChat(el.dataset.id); }));
  $$('[data-del]').forEach((b) => (b.onclick = async () => { if (!confirm('Hapus chat ini?')) return; await api('/api/chats/' + b.dataset.del, { method: 'DELETE' }); if (chatId === b.dataset.del) { chatId = null; chatData = null; renderMsgs(); } loadChats(); }));
  if (chatId && !chatData && list.some((c) => c.id === chatId) && window.innerWidth > 760) openChat(chatId);
}
async function openChat(id) {
  chatId = id; localStorage.vo_chat = id;
  chatData = await api('/api/chats/' + id);
  live = chatData.busy ? { text: '', tools: [] } : null;
  $('.chat-wrap').classList.add('in-chat');
  $('#chatTitle').textContent = chatData.title;
  renderMsgs(); loadChats();
}
$('#stopBtn').onclick = async () => { if (chatId) { await api(`/api/chats/${chatId}/cancel`, { method: 'POST' }); toast('Dihentikan'); } };
$('#chatBack').onclick = () => $('.chat-wrap').classList.remove('in-chat');
$('#newChat').onclick = async () => { const c = await api('/api/chats', { method: 'POST' }); await openChat(c.id); $('#msgInput').focus(); };

const SUGGEST = ['ACC K2', 'CEK', 'Bikinin 5 hook baru buat produk terakhir', 'Ide mana yang paling cuan hari ini?'];
const emptyChat = () => `<div class="empty"><p class="eyebrow center">Nyambung ke Claude Code di Mac</p><h3>Tanya apa aja ke <span class="hl">agent lo.</span></h3><p class="muted">Pakai skill virtual-office-nehruw, hasilnya sama kayak di Claude Code.</p><div class="suggest">${SUGGEST.map((t) => `<button class="chip" data-suggest="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>`;
function renderMsgs() {
  const box = $('#msgs');
  if (!chatData) { $('#chatTitle').textContent = 'Pilih / buat chat'; box.innerHTML = emptyChat(); $$('[data-suggest]', box).forEach((b) => (b.onclick = () => { input.value = b.dataset.suggest; input.focus(); })); return; }
  const items = chatData.messages.map((m) => m.role === 'user'
    ? `<div class="msg user">${esc(m.text)}</div>`
    : `<div class="msg assistant ${m.error ? 'error' : ''}">${m.tools && m.tools.length ? `<details class="tools"><summary>🔧 ${m.tools.length} langkah</summary>${m.tools.map((t) => `<div>${esc(t)}</div>`).join('')}</details>` : ''}<div class="md">${md(m.text)}</div></div>`);
  if (live) items.push(`<div class="msg assistant">${live.tools.length ? `<div class="tools">${live.tools.slice(-4).map((t) => `<div>🔧 ${esc(t)}</div>`).join('')}</div>` : ''}<div class="md">${live.text ? md(live.text) : '<div class="row muted"><div class="spin"></div> mikir…</div>'}</div></div>`);
  box.innerHTML = items.join('') || emptyChat();
  $$('[data-suggest]', box).forEach((b) => (b.onclick = () => { input.value = b.dataset.suggest; input.focus(); }));
  box.scrollTop = box.scrollHeight;
  $('#sendBtn').classList.toggle('hidden', !!live); $('#stopBtn').classList.toggle('hidden', !live);
}
const input = $('#msgInput');
input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 160) + 'px'; });
input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 760) { e.preventDefault(); $('#composer').requestSubmit(); } });
$('#composer').onsubmit = async (e) => {
  e.preventDefault();
  const text = input.value.trim(); if (!text || live) return;
  if (!chatId) { const c = await api('/api/chats', { method: 'POST' }); await openChat(c.id); }
  input.value = ''; input.style.height = 'auto';
  chatData.messages.push({ role: 'user', text }); live = { text: '', tools: [] }; renderMsgs();
  try { await api(`/api/chats/${chatId}/message`, { method: 'POST', body: { text } }); }
  catch (err) { live = null; toast(err.message); renderMsgs(); }
};

// ---------- realtime ----------
let renderPending = false;
function scheduleRender() { if (renderPending) return; renderPending = true; requestAnimationFrame(() => { renderPending = false; renderMsgs(); }); }
function connectEvents() {
  const es = new EventSource('/api/events');
  es.onmessage = (m) => {
    const ev = JSON.parse(m.data);
    if (ev.kind === 'hello') { checkVersion(ev.version); return; }
    if (ev.kind === 'job') {
      const i = status.jobs.findIndex((j) => j.id === ev.job.id);
      i >= 0 ? (status.jobs[i] = ev.job) : status.jobs.unshift(ev.job);
      renderJobs(); renderBanner();
      if (['done', 'error', 'warning'].includes(ev.job.status)) {
        toast(`${ev.job.title}: ${ev.job.status === 'error' ? 'gagal ⚠️' : 'selesai ✅'}`);
        if (currentTab === 'ide') loadRisetList();
        if (currentTab === 'output') loadOutput();
      }
    } else if (ev.kind === 'jobprogress') {
      const j = status.jobs.find((x) => x.id === ev.id);
      if (j) {
        const st = ev.step && j.steps && j.steps.find((x) => x.key === ev.step);
        if (st) st.progress = ev.text; else j.progress = ev.text;
        if (currentTab === 'antrian') renderJobs();
      }
    } else if (ev.kind === 'joblog') {
      const j = status.jobs.find((x) => x.id === ev.id);
      if (j) {
        j.log = [...(j.log || []), ev.line].slice(-40); j.progress = '';
        const st = ev.step && j.steps && j.steps.find((x) => x.key === ev.step); if (st) { st.log = [...(st.log || []), ev.line].slice(-8); st.progress = ''; }
        if (currentTab === 'antrian') renderJobs();
      }
    } else if (ev.kind === 'chat' && ev.id === chatId) {
      if (ev.done) { live = null; openChat(chatId); return; }
      live = live || { text: '', tools: [] };
      if (ev.delta) live.text += ev.delta;
      if (ev.blockEnd) live.text += '\n\n';
      if (ev.tool) live.tools.push(ev.tool);
      scheduleRender();
    }
  };
  es.onerror = () => {}; // auto-reconnect bawaan EventSource
}

// ---------- boot ----------
async function boot() {
  try { await loadStatus(); } catch { return; }
  $('#app').classList.remove('hidden');
  connectEvents();
  setTab(currentTab);
  pollVersion();
}
// ---------- install app banner ----------
const ua = navigator.userAgent;
const isIOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /android/i.test(ua);
const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let deferredPrompt = null;
const installDismissed = () => Number(localStorage.vo_install_x || 0) > Date.now();
function showInstallBar() {
  if (isStandalone || installDismissed()) return;
  // tampil sekali, lalu diem 3 hari (nggak muncul tiap refresh)
  localStorage.vo_install_x = Date.now() + 3 * 864e5;
  $('#installHint').textContent = deferredPrompt ? 'Pasang di home screen, kebuka fullscreen kayak aplikasi.'
    : isIOS ? 'Tap Install buat lihat caranya (cuma 2 langkah).' : 'Pasang di home screen biar kebuka kayak aplikasi.';
  $('#installBar').classList.remove('hidden');
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; showInstallBar(); });
window.addEventListener('appinstalled', () => { $('#installBar').classList.add('hidden'); toast('Virtual Office ke-install ✅'); });
$('#installBtn').onclick = async () => {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    if (outcome === 'accepted') $('#installBar').classList.add('hidden');
    return;
  }
  const steps = isIOS
    ? ['Buka halaman ini di <b>Safari</b> (bukan Chrome/IG).', 'Tap tombol <b>Share</b> (kotak dengan panah ke atas) di bawah layar.', 'Scroll, pilih <b>Add to Home Screen</b> / <b>Tambahkan ke Layar Utama</b>.', 'Tap <b>Add</b>. Icon <b>VO</b> muncul di home screen.']
    : isAndroid
    ? ['Buka halaman ini di <b>Chrome</b>.', 'Tap menu <b>⋮</b> di kanan atas.', 'Pilih <b>Install app</b> atau <b>Add to Home screen</b>.', 'Tap <b>Install / Add</b>. Icon <b>VO</b> muncul di home screen.']
    : ['Di Chrome/Edge, klik icon <b>Install</b> (monitor + panah) di ujung kanan address bar.', 'Atau buka menu <b>⋮</b> → <b>Cast, save, and share</b> → <b>Install page as app</b>.', 'Di Safari Mac: menu <b>File</b> → <b>Add to Dock</b>.'];
  $('#installSteps').innerHTML = steps.map((t) => `<li><span>${t}</span></li>`).join('');
  $('#installSheet').classList.remove('hidden');
};
$('#sheetOk').onclick = () => $('#installSheet').classList.add('hidden');
$('#installSheet').onclick = (e) => { if (e.target.id === 'installSheet') $('#installSheet').classList.add('hidden'); };
$('#installX').onclick = () => { localStorage.vo_install_x = Date.now() + 3 * 864e5; $('#installBar').classList.add('hidden'); };
// iOS & HTTP lokal nggak punya prompt otomatis -> tampilkan banner manual
setTimeout(() => { if (!deferredPrompt && !$('#app').classList.contains('hidden')) showInstallBar(); }, 2500);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then((reg) => {
    setInterval(() => reg.update().catch(() => {}), 5 * 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
}
// ---------- auto update ke versi terbaru ----------
// Tiap server di-restart habis update, versinya ganti. Web/PWA yang kebuka langsung reload sendiri.
let appVersion = null, updating = false;
function checkVersion(v) {
  if (!v) return;
  if (!appVersion) { appVersion = v; return; }
  if (v === appVersion || updating) return;
  updating = true;
  const busyTyping = document.activeElement && document.activeElement.id === 'msgInput' && document.activeElement.value.trim();
  toast('Ada versi baru, update otomatis…');
  const go = async () => {
    try { navigator.serviceWorker && navigator.serviceWorker.controller && navigator.serviceWorker.controller.postMessage('clear'); } catch {}
    try { const ks = await caches.keys(); await Promise.all(ks.map((k) => caches.delete(k))); } catch {}
    try { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map((r) => r.update())); } catch {}
    location.reload();
  };
  if (busyTyping) { // jangan buang ketikan chat: tunggu dikirim / dikosongin
    const t = setInterval(() => { if (!$('#msgInput').value.trim()) { clearInterval(t); go(); } }, 1500);
  } else setTimeout(go, 1200);
}
async function pollVersion() { try { const r = await fetch('/api/version', { cache: 'no-store' }); if (r.ok) checkVersion((await r.json()).version); } catch {} }
setInterval(pollVersion, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) pollVersion(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#app').classList.contains('hidden')) { loadStatus(); setTab(currentTab); } });
boot();
