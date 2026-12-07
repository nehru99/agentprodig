const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const cron = require('node-cron');
const config = require('./lib/config');
const claude = require('./lib/claude');
const { risetPrompt, accSteps, scalevPrompt, chatGuard } = require('./lib/prompts');
const hosting = require('./lib/hosting');
const { execFile } = require('child_process');

const app = express();
app.use(express.json({ limit: '1mb' }));

// ---------- state ----------
const STATE_FILE = path.join(config.DATA_DIR, 'state.json');
const CHATS_DIR = path.join(config.DATA_DIR, 'chats');
fs.mkdirSync(CHATS_DIR, { recursive: true });
let state = { jobs: [], acc: {} };
try { state = { ...state, ...JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) }; } catch {}
// job yang "running" saat server mati dianggap gagal
state.jobs.forEach((j) => { if (j.status === 'running' || j.status === 'queued') { j.status = 'error'; j.result = (j.result || '') + '\n(Server restart saat job jalan)'; (j.steps || []).forEach((st) => { if (st.status === 'running' || st.status === 'pending') st.status = 'error'; }); } });
Object.values(state.acc).forEach((a) => { if (a.status === 'running') a.status = 'error'; });
const saveState = () => { state.jobs = state.jobs.slice(-100); fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2)); };
saveState();

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone }).format(new Date());
const nowHM = () => new Intl.DateTimeFormat('en-GB', { timeZone: config.timezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());

// ---------- auth (PIN -> cookie) ----------
const sign = (v) => crypto.createHmac('sha256', config.secret).update(v).digest('hex');
const TOKEN = sign('vo-auth-' + config.pin);
function authed(req) {
  const m = (req.headers.cookie || '').match(/vo_token=([a-f0-9]+)/);
  return m && m[1] === TOKEN;
}
// Anti tebak PIN: app bisa dibuka dari internet (Tailscale Funnel), jadi salah PIN dibatasi.
// Per IP: 5x salah / 15 menit. Total semua IP: 20x salah / 15 menit -> login dikunci 15 menit.
const fails = new Map(); let globalFails = [];
const WIN = 15 * 60 * 1000;
const clientIp = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
app.post('/api/login', (req, res) => {
  const now = Date.now(), ip = clientIp(req);
  globalFails = globalFails.filter((t) => now - t < WIN);
  const mine = (fails.get(ip) || []).filter((t) => now - t < WIN);
  if (mine.length >= 5 || globalFails.length >= 20) return res.status(429).json({ error: 'Kebanyakan salah PIN. Coba lagi 15 menit lagi.' });
  if (String(req.body.pin || '') !== String(config.pin)) {
    mine.push(now); fails.set(ip, mine); globalFails.push(now);
    return res.status(401).json({ error: `PIN salah (sisa ${Math.max(0, 5 - mine.length)}x coba)` });
  }
  fails.delete(ip);
  res.setHeader('Set-Cookie', `vo_token=${TOKEN}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000`);
  res.json({ ok: true });
});
app.use('/api', (req, res, next) => (authed(req) ? next() : res.status(401).json({ error: 'login' })));

// ---------- SSE ----------
const clients = new Set();
// Versi app = hash isi public/ + lib/ waktu server start. Berubah tiap ada update & restart,
// jadi web/PWA yang lagi kebuka bisa tahu dan reload sendiri ke versi terbaru.
const APP_VERSION = (() => {
  const h = crypto.createHash('sha1');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).forEach((e) => {
    const f = path.join(d, e.name);
    e.isDirectory() ? walk(f) : h.update(e.name).update(fs.readFileSync(f));
  });
  ['public', 'lib'].forEach((d) => walk(path.join(__dirname, d)));
  h.update(fs.readFileSync(__filename));
  return h.digest('hex').slice(0, 10);
})();
app.get('/api/version', (req, res) => res.json({ version: APP_VERSION }));
app.get('/api/events', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write('retry: 3000\n\n');
  res.write(`data: ${JSON.stringify({ kind: 'hello', version: APP_VERSION })}\n\n`);
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { clearInterval(ping); clients.delete(res); });
});
const broadcast = (data) => { const s = `data: ${JSON.stringify(data)}\n\n`; clients.forEach((c) => c.write(s)); };

// ---------- job queue (riset & ACC jalan satu-satu) ----------
const queue = [];
let busy = false;
function addJob(job) {
  job.id = crypto.randomUUID();
  job.status = 'queued';
  job.created = new Date().toISOString();
  job.log = [];
  state.jobs.push(job); saveState();
  queue.push(job);
  broadcast({ kind: 'job', job: publicJob(job) });
  pump();
  return job;
}
const publicJob = (j) => ({
  ...j, prompt: undefined, log: (j.log || []).slice(-40),
  steps: j.steps && j.steps.map(({ prompt, ...st }) => ({ ...st, log: (st.log || []).slice(-8) })),
});
const children = new Map(); // job.id -> child process yang lagi jalan
async function runOne(job, prompt, { sessionId, chrome, step } = {}) {
  return claude.run({
    prompt, sessionId, chrome,
    onSpawn: (c) => children.set(job.id, c),
    onEvent: (e) => {
      if (e.type === 'progress') {
        if (step) step.progress = e.text; else job.progress = e.text;
        broadcast({ kind: 'jobprogress', id: job.id, step: step && step.key, text: e.text });
        return;
      }
      if (e.type === 'tool') {
        if (step) step.progress = ''; else job.progress = '';
        const line = `🔧 ${e.name.replace('mcp__claude-in-chrome__', 'chrome:')} ${e.input}`;
        job.log.push(line); if (step) { step.log = [...(step.log || []), line].slice(-30); }
        broadcast({ kind: 'joblog', id: job.id, step: step && step.key, line });
      }
    },
  });
}

async function pump() {
  if (busy || !queue.length) return;
  busy = true;
  const job = queue.shift();
  job.status = 'running'; job.started = new Date().toISOString(); saveState();
  broadcast({ kind: 'job', job: publicJob(job) });
  try {
    if (job.steps) await runSteps(job);
    else {
      const r = await runOne(job, job.prompt);
      job.result = r.text; job.cost = r.cost; job.sessionId = r.sessionId;
      job.status = r.isError ? 'error' : 'done';
    }
  } catch (e) {
    job.status = 'error'; job.result = String(e);
  }
  children.delete(job.id);
  if (job.cancelled) job.status = 'cancelled';
  if (job.accKey) state.acc[job.accKey] = { ...state.acc[job.accKey], status: ['error', 'cancelled'].includes(job.status) ? job.status : 'done' };
  job.finished = new Date().toISOString();
  saveState();
  broadcast({ kind: 'job', job: publicJob(job) });
  busy = false;
  pump();
}

// Jalankan tahap ACC satu-satu dalam 1 sesi Claude (di-resume), update progres tiap tahap.
const CRITICAL = new Set(['produk', 'hosting', 'lp']);
async function runSteps(job) {
  let sessionId = null, cost = 0, failedCritical = false;
  for (const step of job.steps) {
    if (step.status === 'done') continue;
    if (job.cancelled) { step.status = 'cancelled'; continue; }
    if (failedCritical) { step.status = 'skipped'; continue; }
    step.status = 'running'; step.started = new Date().toISOString(); job.current = step.key;
    saveState(); broadcast({ kind: 'job', job: publicJob(job) });
    if (step.server === 'lpimg') { // tahap tanpa Claude: upload gambar LP ke GitHub Pages
      const log = (line) => { step.log = [...(step.log || []), line].slice(-8); job.log = [...(job.log || []), line].slice(-40); broadcast({ kind: 'joblog', id: job.id, step: step.key, line }); };
      try {
        const r = await hosting.publishLpImages(job.folderAbs, log);
        step.status = job.cancelled ? 'cancelled' : 'done';
        step.note = r.count ? `${r.count} gambar live di ${r.url}` + (r.live ? '' : ' (Pages masih proses)') : 'Nggak ada gambar';
      } catch (e) { step.status = job.cancelled ? 'cancelled' : 'error'; step.note = e.message; }
      step.finished = new Date().toISOString();
      saveState(); broadcast({ kind: 'job', job: publicJob(job) });
      continue;
    }
    if (step.server === 'hosting') { // tahap tanpa Claude: upload file produk ke GitHub Pages
      const log = (line) => { step.log = [...(step.log || []), line].slice(-8); job.log = [...(job.log || []), line].slice(-40); broadcast({ kind: 'joblog', id: job.id, step: step.key, line }); };
      try {
        const a = await hosting.publishProduct(job.folderAbs, job.format || 'pdf', log);
        step.status = job.cancelled ? 'cancelled' : 'done';
        step.note = 'Link akses: ' + a.produk.url + (a.live ? '' : ' (Pages masih proses)');
      } catch (e) { step.status = job.cancelled ? 'cancelled' : 'error'; step.note = e.message; }
      step.finished = new Date().toISOString();
      if (step.status === 'error') failedCritical = true;
      saveState(); broadcast({ kind: 'job', job: publicJob(job) });
      continue;
    }
    if (step.chrome) await ensureChrome();
    const r = await runOne(job, step.prompt, { sessionId: step.fresh ? null : sessionId, chrome: !!step.chrome, step });
    if (!step.fresh) sessionId = r.sessionId || sessionId;
    cost += r.cost || 0;
    step.result = r.text; step.finished = new Date().toISOString();
    step.status = job.cancelled ? 'cancelled' : r.isError ? 'error' : 'done';
    if (job.cancelled) { saveState(); continue; }
    if (step.key === 'produk' && !r.isError) await makePdfs(path.join(job.folderAbs, '1-Produk'));
    if (step.key === 'scalev') {
      const sc = readJSON(path.join(job.folderAbs, 'scalev.json'));
      if (!sc || !sc.lp_url || sc.status === 'gagal' || sc.status === 'perlu_login') step.status = 'error';
      step.note = sc ? (sc.status === 'perlu_login' ? 'Scalev minta login di Chrome Mac' : sc.catatan || '') : 'scalev.json nggak ada';
    }
    if (step.status === 'error' && CRITICAL.has(step.key)) failedCritical = true;
    saveState(); broadcast({ kind: 'job', job: publicJob(job) });
  }
  job.cost = cost; job.current = null; job.sessionId = sessionId;
  const last = job.steps[job.steps.length - 1];
  job.result = last.result || '';
  job.status = failedCritical ? 'error' : job.steps.some((s) => s.status === 'error') ? 'warning' : 'done';
}

// Tahap Scalev butuh Chrome (yang udah login Scalev) kebuka. Habis Mac nyala, Chrome belum tentu jalan:
// buka di background tanpa ngerebut layar, lalu kasih waktu extension Claude nyambung.
function ensureChrome() {
  return new Promise((resolve) => execFile('pgrep', ['-x', 'Google Chrome'], (err) => {
    if (!err) return resolve();
    execFile('open', ['-g', '-a', 'Google Chrome'], () => setTimeout(resolve, 15000));
  }));
}

// Printable HTML -> PDF pakai Chrome headless (buat file pengiriman Scalev).
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
function makePdfs(dir) {
  if (!fs.existsSync(dir) || !fs.existsSync(CHROME)) return Promise.resolve();
  const files = [];
  (function walkDir(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walkDir(f); else if (/\.html?$/i.test(e.name) && !/-app\.html?$/i.test(e.name)) files.push(f); } })(dir);
  return files.reduce((p, f) => p.then(() => new Promise((res) => {
    const out = f.replace(/\.html?$/i, '.pdf');
    execFile(CHROME, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${out}`, 'file://' + f], { timeout: 120000 }, () => res());
  })), Promise.resolve());
}

// Jangan pernah bikin folder kalau drive Data belum ke-mount (biar nggak nyampah di /Volumes).
const outputReady = () => fs.existsSync(config.outputDir);

function startRiset(date = today(), source = 'manual') {
  if (!outputReady()) return { status: 'error', title: 'Drive output belum ke-mount', result: config.outputDir, log: [] };
  const running = state.jobs.find((j) => j.type === 'riset' && j.date === date && (j.status === 'running' || j.status === 'queued'));
  if (running) return running;
  fs.mkdirSync(path.join(config.RISET_DIR, date), { recursive: true });
  return addJob({ type: 'riset', date, source, title: `Riset ${config.ideaCount} ide · ${date}`, prompt: risetPrompt(date) });
}

// ---------- jadwal harian ----------
const [H, M] = config.scheduleTime.split(':').map(Number);
if (!config.noSchedule) cron.schedule(`${M} ${H} * * *`, () => startRiset(today(), 'jadwal'), { timezone: config.timezone });
// Catch-up: kalau Mac baru nyala/bangun setelah jam jadwal dan riset hari ini belum ada, jalankan.
if (!config.noSchedule) setInterval(() => {
  const d = today();
  if (nowHM() < config.scheduleTime) return;
  if (fs.existsSync(path.join(config.RISET_DIR, d, 'ide.json'))) return;
  if (state.jobs.some((j) => j.type === 'riset' && j.date === d && j.status !== 'error')) return;
  startRiset(d, 'catch-up');
}, 60 * 1000);

// ---------- helpers ----------
const safeName = (s) => String(s).replace(/[\/\\:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80);
function insideOutput(p) {
  const r = path.resolve(config.outputDir, p);
  return r === path.resolve(config.outputDir) || r.startsWith(path.resolve(config.outputDir) + path.sep) ? r : null;
}
function readJSON(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }

// ---------- API: status ----------
app.get('/api/status', (req, res) => {
  res.json({
    today: today(), schedule: config.scheduleTime, timezone: config.timezone, ideaCount: config.ideaCount,
    outputDir: config.outputDir, outputOk: fs.existsSync(config.outputDir),
    busy, queue: queue.length, host: os.hostname(), version: APP_VERSION,
    jobs: state.jobs.slice(-30).reverse().map(publicJob),
  });
});

// ---------- API: riset ----------
app.get('/api/riset', (req, res) => {
  if (!fs.existsSync(config.RISET_DIR)) return res.json([]);
  const days = fs.readdirSync(config.RISET_DIR).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().reverse();
  res.json(days.map((d) => {
    const j = readJSON(path.join(config.RISET_DIR, d, 'ide.json'));
    const acc = Object.entries(state.acc).filter(([k, v]) => k.startsWith(d + ':') && !['error', 'cancelled'].includes(v.status)).length;
    return { date: d, acc, count: j ? (j.ideas || []).length : 0, hasJson: !!j, hasMd: fs.existsSync(path.join(config.RISET_DIR, d, 'ide.md')) };
  }));
});
app.get('/api/riset/:date', (req, res) => {
  const d = req.params.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return res.status(400).end();
  const dir = path.join(config.RISET_DIR, d);
  const json = readJSON(path.join(dir, 'ide.json'));
  const md = fs.existsSync(path.join(dir, 'ide.md')) ? fs.readFileSync(path.join(dir, 'ide.md'), 'utf8') : '';
  const acc = Object.fromEntries(Object.entries(state.acc).filter(([k]) => k.startsWith(d + ':')).map(([k, v]) => [k.split(':')[1], v]));
  res.json({ date: d, data: json, md, acc });
});
app.post('/api/riset/run', (req, res) => res.json(publicJob(startRiset(today(), 'manual'))));

// ---------- API: ACC ----------
app.post('/api/acc', (req, res) => {
  const { date, kode } = req.body;
  const format = ['pdf', 'webapp', 'both'].includes(req.body.format) ? req.body.format : 'pdf';
  const json = readJSON(path.join(config.RISET_DIR, String(date), 'ide.json'));
  const idea = json && (json.ideas || []).find((i) => i.kode === kode);
  if (!idea) return res.status(404).json({ error: 'Ide nggak ketemu' });
  if (!outputReady()) return res.status(503).json({ error: 'Drive output belum ke-mount' });
  const key = `${date}:${kode}`;
  if (state.acc[key] && !['error', 'cancelled'].includes(state.acc[key].status)) return res.json({ already: true, ...state.acc[key] });
  const name = safeName(idea.nama);
  const folder = path.join(config.PRODUK_DIR, name);
  for (const sub of ['1-Produk/Order Bump', '2-Landing Page', '3-Konten Iklan', '4-Prompt Custom GPT']) fs.mkdirSync(path.join(folder, sub), { recursive: true });
  fs.writeFileSync(path.join(folder, 'ide.json'), JSON.stringify({ ...idea, riset: date }, null, 2));
  const steps = accSteps({ idea, date, folder, format }).map((st) => ({ ...st, status: 'pending', log: [] }));
  const job = addJob({ type: 'acc', accKey: key, date, kode, title: `ACC ${kode} · ${idea.nama}`, format, folder: path.relative(config.outputDir, folder), folderAbs: folder, steps });
  state.acc[key] = { status: 'running', folder: path.relative(config.outputDir, folder), jobId: job.id, nama: idea.nama };
  saveState();
  res.json(state.acc[key]);
});

// Ulang upload Scalev (misal tadi Chrome belum login)
app.post('/api/scalev', (req, res) => {
  const folder = insideOutput(String(req.body.folder || ''));
  if (!folder || !fs.existsSync(path.join(folder, '2-Landing Page'))) return res.status(404).json({ error: 'Folder produk nggak ketemu' });
  if (state.jobs.some((j) => j.folderAbs === folder && (j.status === 'running' || j.status === 'queued'))) return res.status(409).json({ error: 'Produk ini masih diproses' });
  const steps = [{ key: 'scalev', label: 'Upload ke Scalev (produk + LP checkout 1 halaman)', chrome: true, fresh: true, prompt: scalevPrompt(folder), status: 'pending', log: [] }];
  const meta = readJSON(path.join(folder, '1-Produk', 'produk.json')) || {};
  if (fs.existsSync(path.join(folder, '2-Landing Page', 'img'))) steps.unshift({ key: 'lpimg', label: 'Upload gambar LP ke GitHub', server: 'lpimg', status: 'pending', log: [] });
  const akses = readJSON(path.join(folder, '1-Produk', 'akses.json'));
  if (!akses || !akses.produk) steps.unshift({ key: 'hosting', label: 'Upload file produk ke GitHub (link akses)', server: 'hosting', status: 'pending', log: [] });
  const job = addJob({ type: 'scalev', format: meta.format || 'pdf', title: `Upload Scalev · ${path.basename(folder)}`, folder: path.relative(config.outputDir, folder), folderAbs: folder, steps });
  res.json(publicJob(job));
});

// ---------- cancel & hapus ----------
// Hapus = pindah ke Trash macOS (masih bisa dikembalikan), bukan rm permanen.
function moveToTrash(abs) {
  return new Promise((resolve) => {
    const script = `tell application "Finder" to delete (POSIX file "${abs.replace(/"/g, '\\"')}" as alias)`;
    execFile('osascript', ['-e', script], { timeout: 30000 }, (err) => {
      if (!err) return resolve(true);
      // fallback: pindah ke folder _Terhapus di drive output
      try {
        const bin = path.join(config.outputDir, '_Terhapus');
        fs.mkdirSync(bin, { recursive: true });
        fs.renameSync(abs, path.join(bin, `${Date.now()}-${path.basename(abs)}`));
        resolve(true);
      } catch { resolve(false); }
    });
  });
}
function cancelJob(job) {
  job.cancelled = true;
  const qi = queue.indexOf(job);
  if (qi >= 0) { // belum jalan: langsung keluarin dari antrian
    queue.splice(qi, 1);
    job.status = 'cancelled'; job.finished = new Date().toISOString();
    (job.steps || []).forEach((st) => { if (st.status === 'pending') st.status = 'cancelled'; });
    if (job.accKey) state.acc[job.accKey] = { ...state.acc[job.accKey], status: 'cancelled' };
    saveState(); broadcast({ kind: 'job', job: publicJob(job) });
    return;
  }
  const c = children.get(job.id);
  if (c) { c.killTree('SIGTERM'); setTimeout(() => c.killTree('SIGKILL'), 5000); }
  broadcast({ kind: 'job', job: publicJob(job) });
}
app.post('/api/jobs/:id/cancel', (req, res) => {
  const job = state.jobs.find((j) => j.id === req.params.id);
  if (!job || !['running', 'queued'].includes(job.status)) return res.status(404).json({ error: 'Job nggak lagi jalan' });
  cancelJob(job);
  res.json({ ok: true });
});
app.delete('/api/jobs/:id', (req, res) => {
  const job = state.jobs.find((j) => j.id === req.params.id);
  if (!job) return res.status(404).json({ error: 'Job nggak ketemu' });
  if (['running', 'queued'].includes(job.status)) return res.status(409).json({ error: 'Cancel dulu sebelum dihapus' });
  state.jobs = state.jobs.filter((j) => j !== job); saveState();
  res.json({ ok: true });
});
app.delete('/api/jobs', (req, res) => { // bersihin semua riwayat
  state.jobs = state.jobs.filter((j) => ['running', 'queued'].includes(j.status)); saveState();
  res.json({ ok: true });
});
// Hapus output produk (folder ke Trash). Produk/LP di Scalev nggak ikut kehapus.
app.post('/api/output/delete', async (req, res) => {
  const folder = insideOutput(String(req.body.folder || ''));
  if (!folder || path.dirname(folder) !== path.resolve(config.PRODUK_DIR) || !fs.existsSync(folder)) return res.status(404).json({ error: 'Folder nggak ketemu' });
  const active = state.jobs.find((j) => j.folderAbs === folder && ['running', 'queued'].includes(j.status));
  if (active) cancelJob(active);
  let github = false;
  if (req.body.github !== false) github = await hosting.unpublishProduct(folder).catch(() => false);
  if (!(await moveToTrash(folder))) return res.status(500).json({ error: 'Gagal hapus folder' });
  for (const [k, v] of Object.entries(state.acc)) if (v.folder === path.relative(config.outputDir, folder)) delete state.acc[k];
  saveState();
  res.json({ ok: true, github });
});
// Hapus hasil riset 1 hari (folder ke Trash)
app.post('/api/riset/delete', async (req, res) => {
  const d = String(req.body.date || '');
  const dir = path.join(config.RISET_DIR, d);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !fs.existsSync(dir)) return res.status(404).json({ error: 'Riset nggak ketemu' });
  const active = state.jobs.find((j) => j.type === 'riset' && j.date === d && ['running', 'queued'].includes(j.status));
  if (active) cancelJob(active);
  if (!(await moveToTrash(dir))) return res.status(500).json({ error: 'Gagal hapus' });
  res.json({ ok: true });
});

// Output: ringkasan per produk (link Scalev + file penting)
function findFile(dir, re) {
  if (!fs.existsSync(dir)) return null;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isFile() && re.test(e.name)) return path.join(dir, e.name);
  }
  return null;
}
app.get('/api/output', (req, res) => {
  if (!fs.existsSync(config.PRODUK_DIR)) return res.json([]);
  const rel = (f) => (f ? path.relative(config.outputDir, f) : null);
  const list = fs.readdirSync(config.PRODUK_DIR, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => {
    const full = path.join(config.PRODUK_DIR, e.name);
    const produk = readJSON(path.join(full, '1-Produk', 'produk.json'));
    const pdir = path.join(full, '1-Produk');
    const main = produk && produk.file_utama ? path.join(pdir, produk.file_utama) : null;
    const mainPdf = main ? main.replace(/\.html?$/i, '.pdf') : findFile(pdir, /\.pdf$/i);
    const job = [...state.jobs].reverse().find((j) => j.folderAbs === full);
    return {
      name: e.name, path: rel(full), mtime: fs.statSync(full).mtimeMs,
      idea: readJSON(path.join(full, 'ide.json')), produk, scalev: readJSON(path.join(full, 'scalev.json')),
      akses: readJSON(path.join(full, '1-Produk', 'akses.json')),
      files: {
        produk: rel(mainPdf && fs.existsSync(mainPdf) ? mainPdf : main && fs.existsSync(main) ? main : findFile(pdir, /\.(pdf|html?)$/i)),
        produkHtml: rel(main && fs.existsSync(main) ? main : null),
        lp: rel(findFile(path.join(full, '2-Landing Page'), /\.html?$/i)),
        iklan: rel(findFile(path.join(full, '3-Konten Iklan'), /^Creative.*\.md$/i) || findFile(path.join(full, '3-Konten Iklan'), /\.md$/i)),
        promptVisual: rel(findFile(path.join(full, '3-Konten Iklan'), /^Prompt Gambar.*\.md$/i)),
        gpt: rel(findFile(path.join(full, '4-Prompt Custom GPT'), /^Instructions.*\.md$/i)),
        ringkasan: rel(findFile(full, /^RINGKASAN\.md$/i)),
      },
      job: job ? { id: job.id, status: job.status, current: job.current } : null,
      tree: walk(full, config.outputDir),
    };
  });
  res.json(list.sort((a, b) => b.mtime - a.mtime));
});

// ---------- API: produk & file ----------
function walk(dir, base) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    const rel = path.relative(base, full);
    if (e.isDirectory()) out.push({ name: e.name, path: rel, dir: true, children: walk(full, base) });
    else { const st = fs.statSync(full); out.push({ name: e.name, path: rel, size: st.size, mtime: st.mtimeMs }); }
  }
  return out.sort((a, b) => (b.dir ? 1 : 0) - (a.dir ? 1 : 0) || a.name.localeCompare(b.name));
}
app.get('/api/produk', (req, res) => {
  if (!fs.existsSync(config.PRODUK_DIR)) return res.json([]);
  const list = fs.readdirSync(config.PRODUK_DIR, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => {
    const full = path.join(config.PRODUK_DIR, e.name);
    const idea = readJSON(path.join(full, 'ide.json'));
    const accEntry = Object.values(state.acc).find((a) => a.folder === path.relative(config.outputDir, full));
    return { name: e.name, path: path.relative(config.outputDir, full), idea, status: accEntry ? accEntry.status : 'done', mtime: fs.statSync(full).mtimeMs, tree: walk(full, config.outputDir) };
  });
  res.json(list.sort((a, b) => b.mtime - a.mtime));
});
app.get('/api/file', (req, res) => {
  const p = insideOutput(String(req.query.path || ''));
  if (!p || !fs.existsSync(p) || fs.statSync(p).isDirectory()) return res.status(404).end();
  if (req.query.download) return res.download(p);
  res.sendFile(p, { dotfiles: 'allow' });
});

// ---------- API: chat ----------
const chatFile = (id) => path.join(CHATS_DIR, id.replace(/[^a-z0-9-]/gi, '') + '.json');
app.get('/api/chats', (req, res) => {
  const list = fs.readdirSync(CHATS_DIR).filter((f) => f.endsWith('.json')).map((f) => readJSON(path.join(CHATS_DIR, f))).filter(Boolean)
    .map((c) => ({ id: c.id, title: c.title, updated: c.updated, busy: !!c.busy }));
  res.json(list.sort((a, b) => b.updated.localeCompare(a.updated)));
});
app.post('/api/chats', (req, res) => {
  const c = { id: crypto.randomUUID(), title: 'Chat baru', sessionId: null, messages: [], created: new Date().toISOString(), updated: new Date().toISOString() };
  fs.writeFileSync(chatFile(c.id), JSON.stringify(c, null, 2));
  res.json(c);
});
app.get('/api/chats/:id', (req, res) => { const c = readJSON(chatFile(req.params.id)); c ? res.json(c) : res.status(404).end(); });
app.delete('/api/chats/:id', (req, res) => { try { fs.unlinkSync(chatFile(req.params.id)); } catch {} res.json({ ok: true }); });

const chatBusy = new Set();
const chatChildren = new Map();
app.post('/api/chats/:id/cancel', (req, res) => {
  const c = chatChildren.get(req.params.id);
  if (c) c.killTree('SIGTERM');
  res.json({ ok: !!c });
});
app.post('/api/chats/:id/message', async (req, res) => {
  const id = req.params.id;
  const c = readJSON(chatFile(id));
  const text = String(req.body.text || '').trim();
  if (!c || !text) return res.status(400).json({ error: 'chat/teks kosong' });
  if (chatBusy.has(id)) return res.status(409).json({ error: 'Masih ngerjain pesan sebelumnya' });
  chatBusy.add(id);
  c.messages.push({ role: 'user', text, ts: new Date().toISOString() });
  if (c.title === 'Chat baru') c.title = text.slice(0, 50);
  c.busy = true; c.updated = new Date().toISOString();
  fs.writeFileSync(chatFile(id), JSON.stringify(c, null, 2));
  res.json({ ok: true });

  const tools = [];
  const r = await claude.run({
    prompt: text, sessionId: c.sessionId, extraSystem: chatGuard(),
    onSpawn: (child) => chatChildren.set(id, child),
    onEvent: (e) => {
      if (e.type === 'delta') broadcast({ kind: 'chat', id, delta: e.text });
      if (e.type === 'text') broadcast({ kind: 'chat', id, blockEnd: true });
      if (e.type === 'tool') { tools.push(`${e.name} ${e.input}`); broadcast({ kind: 'chat', id, tool: `${e.name} ${e.input}` }); }
    },
  });
  const fresh = readJSON(chatFile(id)) || c;
  fresh.sessionId = r.sessionId || fresh.sessionId;
  const stopped = chatChildren.get(id) && chatChildren.get(id).stopped;
  chatChildren.delete(id);
  fresh.messages.push({ role: 'assistant', text: stopped ? (r.text && !r.isError ? r.text + '\n\n_(dihentikan)_' : '_(Dihentikan)_') : r.text, tools, cost: r.cost, error: r.isError && !stopped, ts: new Date().toISOString() });
  fresh.busy = false; fresh.updated = new Date().toISOString();
  fs.writeFileSync(chatFile(id), JSON.stringify(fresh, null, 2));
  chatBusy.delete(id);
  broadcast({ kind: 'chat', id, done: true });
});

// ---------- static ----------
// no-cache: browser/PWA selalu cek versi terbaru ke server (tetap pakai ETag, jadi ringan)
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'], setHeaders: (res) => res.set('Cache-Control', 'no-cache') }));

app.listen(config.port, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  console.log(`Virtual Office jalan di port ${config.port}`);
  ips.forEach((ip) => console.log(`  → http://${ip}:${config.port}`));
  console.log(`  PIN: ${config.pin} · riset harian ${config.scheduleTime} ${config.timezone}`);
});
