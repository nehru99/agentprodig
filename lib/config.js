const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const APP_DIR = path.resolve(__dirname, '..');
const DATA_DIR = process.env.VO_DATA || path.join(APP_DIR, 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

const defaults = {
  outputDir: '/Volumes/Data/!Agent Prodig 50k Sehari',
  port: 8787,
  pin: String(crypto.randomInt(100000, 999999)),
  secret: crypto.randomBytes(24).toString('hex'),
  scheduleTime: '10:00',          // jam riset harian (WIB)
  timezone: 'Asia/Jakarta',
  ideaCount: 30,
  claudeBin: path.join(process.env.HOME, '.local/bin/claude'),
  model: '',                       // kosong = default Claude Code
  pixelId: '',                     // Meta Pixel / Dataset ID buat dipasang di Scalev
  scalevStore: '',                 // domain toko Scalev (opsional, cuma petunjuk buat agent)
};

function load() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  let cfg = {};
  if (fs.existsSync(CONFIG_FILE)) cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  const merged = { ...defaults, ...cfg };
  if (JSON.stringify(merged) !== JSON.stringify(cfg)) {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(merged, null, 2));
  }
  return merged;
}

const config = load();
// override buat testing
if (process.env.VO_OUTPUT) config.outputDir = process.env.VO_OUTPUT;
if (process.env.VO_PORT) config.port = Number(process.env.VO_PORT);
if (process.env.VO_NO_SCHEDULE) config.noSchedule = true;
if (process.env.VO_CLAUDE_BIN) config.claudeBin = process.env.VO_CLAUDE_BIN;
config.APP_DIR = APP_DIR;
config.DATA_DIR = DATA_DIR;
config.RISET_DIR = path.join(config.outputDir, 'Riset Harian');
config.PRODUK_DIR = path.join(config.outputDir, 'Produk');
config.SKILL_DIR = path.join(process.env.HOME, '.claude/skills/virtual-office-nehruw');

config.save = (patch) => {
  Object.assign(config, patch);
  const disk = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  fs.writeFileSync(CONFIG_FILE, JSON.stringify({ ...disk, ...patch }, null, 2));
};

module.exports = config;
