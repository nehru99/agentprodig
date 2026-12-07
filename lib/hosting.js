// Hosting file produk di GitHub Pages (repo terpisah, bukan agentprodig).
// Tiap produk dapat folder acak: https://<user>.github.io/<repo>/<token>/
// Halaman itu auto-download PDF / langsung buka web app. Link ini yang ditanam di Scalev
// sebagai "Akses / Download produk di sini" (URL-nya nggak ditampilin mentah ke pembeli).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const config = require('./config');

const REPO = config.hostRepo || 'nehru99/akses';
const [OWNER, NAME] = REPO.split('/');
const DIR = path.join(config.DATA_DIR, 'akses-repo');
const BASE = `https://${OWNER.toLowerCase()}.github.io/${NAME}/`;

const sh = (cmd, args, opts = {}) => new Promise((resolve, reject) =>
  execFile(cmd, args, { cwd: DIR, timeout: 120000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, ...opts }, (err, out, errOut) => (err ? reject(new Error((errOut || err.message).trim())) : resolve(out.trim()))));
const git = (...args) => sh('git', ['-c', `user.name=${OWNER}`, '-c', `user.email=${OWNER}@users.noreply.github.com`, ...args]);

// Token GitHub dari keychain (yang sama dipakai git push). Nggak pernah ditulis ke file/log.
function ghToken() {
  return new Promise((resolve) => {
    const p = execFile('git', ['credential', 'fill'], { env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, timeout: 15000 }, (err, out) => resolve(err ? '' : ((out.match(/^password=(.*)$/m) || [])[1] || '')));
    p.stdin.end('protocol=https\nhost=github.com\n\n');
  });
}
async function gh(method, url, body) {
  const tok = await ghToken();
  const r = await fetch('https://api.github.com' + url, {
    method, headers: { Authorization: `token ${tok}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'User-Agent': 'virtual-office' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}

async function ensureRepo(log) {
  if (fs.existsSync(path.join(DIR, '.git'))) { await git('pull', '-q', '--rebase').catch(() => {}); return; }
  const exists = await gh('GET', `/repos/${REPO}`);
  if (exists.status === 404) {
    log('Bikin repo GitHub ' + REPO);
    const c = await gh('POST', '/user/repos', { name: NAME, description: 'File akses produk', auto_init: true, has_issues: false, has_wiki: false, has_projects: false });
    if (c.status >= 300) throw new Error('Gagal bikin repo: ' + (c.data.message || c.status));
  } else if (exists.status >= 300) throw new Error('Nggak bisa akses GitHub: ' + (exists.data.message || exists.status));
  fs.mkdirSync(path.dirname(DIR), { recursive: true });
  await sh('git', ['clone', '-q', `https://github.com/${REPO}.git`, DIR], { cwd: path.dirname(DIR) });
  // halaman root kosong + nggak di-index mesin pencari
  fs.writeFileSync(path.join(DIR, '.nojekyll'), '');
  fs.writeFileSync(path.join(DIR, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  fs.writeFileSync(path.join(DIR, 'index.html'), '<!doctype html><meta name="robots" content="noindex"><title>404</title><p>Not found</p>');
  fs.writeFileSync(path.join(DIR, 'README.md'), 'Private delivery files.\n');
  await git('add', '-A'); await git('commit', '-q', '-m', 'init').catch(() => {}); await git('push', '-q');
  const pages = await gh('POST', `/repos/${REPO}/pages`, { source: { branch: 'main', path: '/' } });
  if (pages.status >= 300 && pages.status !== 409) log('⚠️ Aktifin GitHub Pages: ' + (pages.data.message || pages.status));
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function accessPage({ nama, pdf, app }) {
  const auto = pdf && !app ? 'auto' : pdf ? 'both' : 'app';
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${esc(nama)}</title>
${auto === 'app' ? `<meta http-equiv="refresh" content="0;url=${esc(app)}">` : ''}
<style>body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f6f7f9;color:#111;display:grid;place-items:center;min-height:100vh;padding:20px;box-sizing:border-box}
.c{background:#fff;border-radius:18px;box-shadow:0 10px 30px rgba(0,0,0,.08);padding:28px;max-width:420px;width:100%;box-sizing:border-box;text-align:center}
h1{font-size:20px;margin:6px 0 6px}p{color:#555;font-size:14px;line-height:1.5;margin:0 0 18px}
a.b{display:block;background:#111;color:#fff;text-decoration:none;padding:15px;border-radius:12px;font-weight:700;margin-top:10px}a.b.l{background:#eef0f3;color:#111}
.e{font-size:44px}</style></head><body><div class="c"><div class="e">${app && !pdf ? '🚀' : '📥'}</div>
<h1>${esc(nama)}</h1>
<p>${auto === 'app' ? 'Membuka aplikasi…' : 'Download dimulai otomatis. Kalau belum, tap tombol di bawah.'}</p>
${pdf ? `<a class="b" id="dl" href="${esc(pdf)}" download>Download PDF</a>` : ''}
${app ? `<a class="b ${pdf ? 'l' : ''}" href="${esc(app)}">Buka Web App</a>` : ''}
<p style="margin:18px 0 0;font-size:12px">Simpan link halaman ini biar bisa diakses lagi kapan aja.</p></div>
${pdf ? `<script>setTimeout(function(){document.getElementById('dl').click()},600)</script>` : ''}</body></html>`;
}

const slug = (s) => String(s).replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'produk';

// Publish satu item (produk utama / order bump). Return URL halaman akses.
function stage({ nama, pdfFile, appFile }) {
  const token = crypto.randomBytes(9).toString('base64url').replace(/[-_]/g, 'x');
  const dir = path.join(DIR, token);
  fs.mkdirSync(dir, { recursive: true });
  let pdf = null, app = null;
  if (pdfFile) { pdf = slug(nama) + '.pdf'; fs.copyFileSync(pdfFile, path.join(dir, pdf)); }
  if (appFile) { app = 'app.html'; fs.copyFileSync(appFile, path.join(dir, app)); }
  fs.writeFileSync(path.join(dir, 'index.html'), accessPage({ nama, pdf, app }));
  return { token, url: BASE + token + '/', pdf_url: pdf ? BASE + token + '/' + pdf : null, app_url: app ? BASE + token + '/app.html' : null };
}

// Cari file hasil tahap produk di 1-Produk sesuai format pilihan.
function findFiles(produkDir, base, format) {
  const files = fs.existsSync(produkDir) ? fs.readdirSync(produkDir) : [];
  const stem = base ? base.replace(/(-app)?\.(html?|pdf)$/i, '') : null;
  const pick = (re) => files.find((f) => re.test(f) && (!stem || f.startsWith(stem))) || files.find((f) => re.test(f));
  const pdf = format !== 'webapp' ? pick(/\.pdf$/i) : null;
  const app = format !== 'pdf' ? pick(/-app\.html?$/i) : null;
  return { pdfFile: pdf && path.join(produkDir, pdf), appFile: app && path.join(produkDir, app) };
}

async function waitLive(url, log, ms = 300000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const r = await fetch(url, { method: 'HEAD', cache: 'no-store' }); if (r.ok) return true; } catch {}
    await new Promise((r) => setTimeout(r, 10000));
  }
  log('⚠️ GitHub Pages belum live setelah 5 menit, biasanya nyusul beberapa menit lagi');
  return false;
}

async function publishProduct(folderAbs, format, log = () => {}) {
  const pdir = path.join(folderAbs, '1-Produk');
  const meta = JSON.parse(fs.readFileSync(path.join(pdir, 'produk.json'), 'utf8'));
  await ensureRepo(log);
  const main = findFiles(pdir, meta.file_utama, format);
  if (!main.pdfFile && !main.appFile) throw new Error(`File produk (${format}) nggak ketemu di 1-Produk`);
  log('📤 Upload ' + [main.pdfFile && 'PDF', main.appFile && 'web app'].filter(Boolean).join(' + ') + ' ke GitHub');
  const out = { format, produk: stage({ nama: meta.nama, ...main }) };
  if (meta.order_bump && meta.order_bump.file) {
    const bdir = path.join(pdir, path.dirname(meta.order_bump.file));
    const b = findFiles(bdir, path.basename(meta.order_bump.file), format);
    if (!b.pdfFile && !b.appFile) Object.assign(b, findFiles(bdir, path.basename(meta.order_bump.file), 'both'));
    if (b.pdfFile || b.appFile) out.order_bump = stage({ nama: meta.order_bump.nama, ...b });
  }
  await git('add', '-A');
  await git('commit', '-q', '-m', 'add files');
  await git('push', '-q');
  log('⏳ Nunggu GitHub Pages live…');
  out.live = await waitLive(out.produk.url, log);
  out.published = new Date().toISOString();
  const prev = fs.existsSync(path.join(pdir, 'akses.json')) ? JSON.parse(fs.readFileSync(path.join(pdir, 'akses.json'), 'utf8')) : {};
  if (prev.lp_token) out.lp_token = prev.lp_token;
  fs.writeFileSync(path.join(pdir, 'akses.json'), JSON.stringify(out, null, 2));
  return out;
}

// Gambar LP (preview halaman produk + foto pendukung) di folder acak terpisah: lp/<lp_token>/.
// Token beda dari token akses produk, jadi URL gambar di LP nggak ngebocorin link download.
function lpBase(folderAbs) {
  const f = path.join(folderAbs, '1-Produk', 'akses.json');
  const a = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  if (!a.lp_token) {
    a.lp_token = crypto.randomBytes(9).toString('base64url').replace(/[-_]/g, 'x');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(a, null, 2));
  }
  return { token: a.lp_token, url: BASE + 'lp/' + a.lp_token + '/' };
}

async function publishLpImages(folderAbs, log = () => {}) {
  const src = path.join(folderAbs, '2-Landing Page', 'img');
  const files = fs.existsSync(src) ? fs.readdirSync(src).filter((f) => /\.(jpe?g|png|webp|gif|svg)$/i.test(f)) : [];
  if (!files.length) { log('Nggak ada gambar di 2-Landing Page/img, dilewati'); return { count: 0 }; }
  await ensureRepo(log);
  const { token, url } = lpBase(folderAbs);
  const dir = path.join(DIR, 'lp', token);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files) fs.copyFileSync(path.join(src, f), path.join(dir, f));
  log(`📤 Upload ${files.length} gambar LP ke GitHub`);
  await git('add', '-A');
  await git('commit', '-q', '-m', 'lp images').catch(() => {});
  await git('push', '-q');
  const live = await waitLive(url + files[0], log);
  return { count: files.length, url, live };
}

// Hapus file produk dari GitHub (dipanggil waktu output dihapus dari app)
async function unpublishProduct(folderAbs) {
  const f = path.join(folderAbs, '1-Produk', 'akses.json');
  if (!fs.existsSync(f) || !fs.existsSync(path.join(DIR, '.git'))) return false;
  const a = JSON.parse(fs.readFileSync(f, 'utf8'));
  await git('pull', '-q', '--rebase').catch(() => {});
  const tokens = [a.produk && a.produk.token, a.order_bump && a.order_bump.token, a.lp_token && 'lp/' + a.lp_token].filter((t) => t && /^(lp\/)?[A-Za-z0-9]+$/.test(t));
  let changed = false;
  for (const t of tokens) if (fs.existsSync(path.join(DIR, t))) { fs.rmSync(path.join(DIR, t), { recursive: true }); changed = true; }
  if (!changed) return false;
  await git('add', '-A'); await git('commit', '-q', '-m', 'remove files'); await git('push', '-q');
  return true;
}

module.exports = { publishProduct, unpublishProduct, publishLpImages, lpBase, accessPage, BASE, REPO };
