// Last-resort YouTube downloader: runs the yt-dlp program on the server.
// If it is not installed, it is downloaded once from GitHub into /bin.
// YouTube often blocks hosting-server addresses, so this can still fail.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { getBuffer } = require('./http');

const BIN_DIR = path.join(__dirname, '..', 'bin');
const BIN = path.join(BIN_DIR, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
const TMP = path.join(__dirname, '..', 'data', 'tmp');

let installTried = false;

function asset() {
  if (process.platform === 'win32') return 'yt-dlp.exe';
  if (process.platform === 'darwin') return 'yt-dlp_macos';
  return process.arch === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux';
}

async function ensureBinary() {
  if (fs.existsSync(BIN)) return BIN;
  if (installTried) throw new Error('yt-dlp is not available');
  installTried = true;
  fs.mkdirSync(BIN_DIR, { recursive: true });
  const url = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset()}`;
  const { buffer } = await getBuffer(url, { maxBytes: 120 * 1024 * 1024, timeout: 180000 });
  fs.writeFileSync(BIN, buffer, { mode: 0o755 });
  fs.chmodSync(BIN, 0o755);
  return BIN;
}

function run(bin, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => (err += d.toString().slice(-2000)));
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('yt-dlp timed out'));
    }, timeoutMs);
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(err.trim().split('\n').pop() || `yt-dlp exited with code ${code}`));
    });
  });
}

// kind: 'audio' | 'video'. Returns { buffer, ext }.
async function download(url, kind, { maxMB = 60 } = {}) {
  const bin = await ensureBinary();
  fs.mkdirSync(TMP, { recursive: true });
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const outTemplate = path.join(TMP, `${stamp}.%(ext)s`);

  const format =
    kind === 'audio'
      ? 'bestaudio[ext=m4a]/bestaudio'
      : 'best[ext=mp4][height<=720]/best[ext=mp4]/best';

  try {
    await run(
      bin,
      ['-f', format, '--no-playlist', '--no-warnings', '--quiet', `--max-filesize`, `${maxMB}M`, '--socket-timeout', '20', '-o', outTemplate, url],
      150000
    );
    const file = fs.readdirSync(TMP).find((f) => f.startsWith(stamp));
    if (!file) throw new Error('yt-dlp produced no file');
    const full = path.join(TMP, file);
    return { buffer: fs.readFileSync(full), ext: path.extname(file).slice(1).toLowerCase() };
  } finally {
    for (const f of fs.readdirSync(TMP)) if (f.startsWith(stamp)) fs.rmSync(path.join(TMP, f), { force: true });
  }
}

module.exports = { download, ensureBinary, BIN, TMP };
