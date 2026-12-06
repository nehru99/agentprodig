// Menjalankan Claude Code headless (claude -p) dan streaming hasilnya.
const { spawn } = require('child_process');
const readline = require('readline');
const config = require('./config');
const { systemAppend } = require('./prompts');

const ALLOWED_TOOLS = [
  'WebSearch', 'WebFetch', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'Skill', 'TodoWrite',
  'Bash(mkdir:*)', 'Bash(ls:*)', 'Bash(cp:*)', 'Bash(mv:*)', 'Bash(date:*)',
];

/**
 * run({ prompt, sessionId?, onEvent }) -> Promise<{ text, sessionId, cost, isError }>
 * onEvent dipanggil dengan: {type:'delta',text} | {type:'tool',name,input} | {type:'session',id} | {type:'text',text}
 */
function run({ prompt, sessionId, extraSystem = '', chrome = false, onEvent = () => {}, onSpawn = () => {} }) {
  return new Promise((resolve) => {
    const args = [
      '-p', prompt,
      '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
      '--permission-mode', 'acceptEdits',
      '--allowedTools', (chrome ? [...ALLOWED_TOOLS, 'mcp__claude-in-chrome'] : ALLOWED_TOOLS).join(' '),
      '--add-dir', config.outputDir, config.SKILL_DIR,
      '--append-system-prompt', extraSystem ? `${systemAppend()}\n\n${extraSystem}` : systemAppend(),
    ];
    if (sessionId) args.push('--resume', sessionId);
    args.push(chrome ? '--chrome' : '--no-chrome');
    if (config.model) args.push('--model', config.model);

    const env = { ...process.env, PATH: `${process.env.HOME}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:${process.env.PATH || ''}` };
    const child = spawn(config.claudeBin, args, { cwd: config.outputDir, env, detached: true });
    // kill(): matiin satu grup proses (claude + anak-anaknya: MCP, bridge Chrome, dll)
    child.killTree = (sig = 'SIGTERM') => { try { process.kill(-child.pid, sig); } catch { try { child.kill(sig); } catch {} } child.stopped = true; };
    onSpawn(child);
    let finalText = '', sid = sessionId, cost = 0, isError = false, stderr = '';
    // Progres live selama Claude lagi nulis (Write file besar bisa makan belasan menit tanpa event lain)
    let blk = null, lastProg = 0;
    const prog = (text, force) => { const now = Date.now(); if (!force && now - lastProg < 2000) return; lastProg = now; onEvent({ type: 'progress', text }); };
    const assistantTexts = [];

    readline.createInterface({ input: child.stdout }).on('line', (line) => {
      let ev; try { ev = JSON.parse(line); } catch { return; }
      if (ev.session_id && ev.session_id !== sid) { sid = ev.session_id; onEvent({ type: 'session', id: sid }); }
      if (ev.type === 'stream_event') {
        const e2 = ev.event || {};
        const d = e2.delta;
        if (e2.type === 'content_block_start' && e2.content_block) {
          blk = { type: e2.content_block.type, name: e2.content_block.name || '', head: '', len: 0 };
          if (blk.type === 'thinking') prog('🧠 lagi mikir…', true);
        }
        if (d && d.type === 'input_json_delta' && blk) {
          blk.len += d.partial_json.length;
          if (blk.head.length < 600) blk.head += d.partial_json;
          const fp = (blk.head.match(/"file_path"\s*:\s*"([^"]+)"/) || [])[1];
          const nm = blk.name.replace('mcp__claude-in-chrome__', 'chrome:');
          if (blk.len > 1500) prog(`✍️ ${/^(Write|Edit)$/.test(blk.name) ? 'nulis' : nm} ${fp ? fp.split('/').pop() : ''} · ${Math.round(blk.len / 1024)} KB`);
        }
        if (d && d.type === 'thinking_delta') prog('🧠 lagi mikir…');
        if (d && d.type === 'text_delta') { onEvent({ type: 'delta', text: d.text }); prog('💬 nulis jawaban…'); }
      } else if (ev.type === 'assistant' && ev.message) {
        for (const c of ev.message.content || []) {
          if (c.type === 'text' && c.text) { assistantTexts.push(c.text); onEvent({ type: 'text', text: c.text }); }
          if (c.type === 'tool_use') onEvent({ type: 'tool', name: c.name, input: summarize(c.input) });
        }
      } else if (ev.type === 'result') {
        finalText = ev.result || assistantTexts[assistantTexts.length - 1] || '';
        cost = ev.total_cost_usd || 0;
        isError = !!ev.is_error;
      }
    });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('close', (code) => {
      if (!finalText && code !== 0) { isError = true; finalText = `Error menjalankan Claude (exit ${code}).\n\n${stderr.slice(-1500)}`; }
      resolve({ text: finalText, sessionId: sid, cost, isError });
    });
    child.on('error', (e) => resolve({ text: `Gagal start Claude: ${e.message}`, sessionId: sid, cost: 0, isError: true }));
  });
}

function summarize(input = {}) {
  const v = input.file_path || input.path || input.query || input.url || input.pattern || input.command || input.skill || '';
  return String(v).slice(0, 160);
}

module.exports = { run };
