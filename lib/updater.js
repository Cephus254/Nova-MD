// NOVA-MD updater: downloads the bot's code from your GitHub repo, replaces the code files
// (never session/, data/ or settings), keeps a backup and rolls back if the new code will not start.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFile } = require('child_process');

const ROOT = path.join(__dirname, '..');
const BACKUP = path.join(ROOT, '.backup');
const STATE = path.join(ROOT, '.update-state.json');
const VERSION_FILE = path.join(ROOT, 'data', 'version.json');
const RESTART_CODE = 42;

// Never touched by an update or a rollback.
const PROTECTED = ['session', 'data', 'node_modules', '.git', '.env', '.backup', '.update-state.json', 'lucky/data', 'lucky/tmp'];
const isProtected = (rel) => PROTECTED.some((p) => rel === p || rel.startsWith(p + '/'));

const API = () => (process.env.UPDATE_API || 'https://api.github.com').replace(/\/$/, '');
const cfg = () => {
  const c = require('../set');
  return { repo: c.GITHUB_REPO, branch: c.GITHUB_BRANCH, token: c.GITHUB_TOKEN };
};
const headers = (token, accept = 'application/vnd.github+json') => {
  const h = { 'User-Agent': 'NOVA-MD-updater', Accept: accept };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
};
const explain = (status) =>
  status === 404 ? 'GitHub says not found. If the repo is private, set GITHUB_TOKEN (read-only token) in the Katabump variables; also check GITHUB_REPO and GITHUB_BRANCH.'
  : status === 401 || status === 403 ? 'GitHub refused the token (wrong, expired, or no access to this repo).'
  : `GitHub answered ${status}.`;

const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJSON = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2)); };

const installed = () => readJSON(VERSION_FILE, {});
const pkgVersion = () => readJSON(path.join(ROOT, 'package.json'), {}).version || '?';

async function latest() {
  const { repo, branch, token } = cfg();
  const r = await fetch(`${API()}/repos/${repo}/commits/${branch}`, { headers: headers(token, 'application/vnd.github.sha') });
  if (!r.ok) throw new Error(explain(r.status));
  return (await r.text()).trim();
}

// ---- minimal zip reader (central directory + deflate), no dependencies ----
function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65600); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip file');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('bad zip directory');
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const lho = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    p += 46 + nlen + elen + clen;
    if (name.endsWith('/')) continue;
    const lnlen = buf.readUInt16LE(lho + 26), lelen = buf.readUInt16LE(lho + 28);
    const raw = buf.subarray(lho + 30 + lnlen + lelen, lho + 30 + lnlen + lelen + csize);
    const data = method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw) : null;
    if (!data) throw new Error(`unsupported zip method ${method}`);
    out.push({ name, data });
  }
  return out;
}

// Which prefix inside the zip holds index.js (the repo root, or a sub-folder like nova-md/).
function findRoot(files) {
  const hits = files.map((f) => f.name).filter((n) => /(^|\/)index\.js$/.test(n)).sort((a, b) => a.length - b.length);
  if (!hits.length) throw new Error('the repo has no index.js');
  return hits[0].slice(0, -'index.js'.length);
}

function listCode(dir, base = dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    const rel = path.relative(base, full).split(path.sep).join('/');
    if (isProtected(rel)) continue;
    if (e.isDirectory()) listCode(full, base, acc);
    else acc.push(rel);
  }
  return acc;
}

function backup() {
  fs.rmSync(BACKUP, { recursive: true, force: true });
  for (const rel of listCode(ROOT)) {
    const to = path.join(BACKUP, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), to);
  }
}

function restoreBackup() {
  if (!fs.existsSync(BACKUP)) return false;
  for (const rel of listCode(BACKUP)) {
    const to = path.join(ROOT, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(BACKUP, rel), to);
  }
  return true;
}

const npmInstall = () =>
  new Promise((resolve) =>
    execFile('npm', ['install', '--omit=dev', '--no-audit', '--no-fund'], { cwd: ROOT, timeout: 5 * 60 * 1000 }, (err) => resolve(!err)),
  );

// Download + apply. Returns { sha, files, depsChanged, depsOk }.
async function update({ force = false } = {}) {
  const { repo, branch, token } = cfg();
  const sha = await latest();
  if (!force && sha === installed().sha) return { upToDate: true, sha };

  const r = await fetch(`${API()}/repos/${repo}/zipball/${branch}`, { headers: headers(token), redirect: 'follow' });
  if (!r.ok) throw new Error(explain(r.status));
  const files = unzip(Buffer.from(await r.arrayBuffer()));
  const prefix = findRoot(files);
  const code = files.filter((f) => f.name.startsWith(prefix) && !isProtected(f.name.slice(prefix.length)));
  if (!code.some((f) => f.name === prefix + 'index.js')) throw new Error('index.js missing in the download');

  const oldDeps = JSON.stringify(readJSON(path.join(ROOT, 'package.json'), {}).dependencies || {});
  backup();
  for (const f of code) {
    const rel = f.name.slice(prefix.length);
    if (!rel || rel.includes('..')) continue;
    const to = path.join(ROOT, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, f.data);
  }
  const newDeps = JSON.stringify(readJSON(path.join(ROOT, 'package.json'), {}).dependencies || {});
  const depsChanged = oldDeps !== newDeps;
  const depsOk = depsChanged ? await npmInstall() : true;

  writeJSON(VERSION_FILE, { sha, at: new Date().toISOString(), repo, branch });
  writeJSON(STATE, { pending: true, tries: 0, at: Date.now(), from: pkgVersion() });
  return { sha, files: code.length, depsChanged, depsOk };
}

// Called first thing when the bot starts. After an update, 3 starts without reaching "healthy" = roll back.
function guard() {
  const s = readJSON(STATE, null);
  if (!s || !s.pending) return null;
  s.tries = (s.tries || 0) + 1;
  if (s.tries > 3) {
    const ok = restoreBackup();
    fs.rmSync(STATE, { force: true });
    fs.rmSync(VERSION_FILE, { force: true });
    console.log(`[update] the new code did not start; ${ok ? 'went back to the previous version' : 'no backup to restore'}.`);
    return 'rolledback';
  }
  writeJSON(STATE, s);
  return 'testing';
}

// Called once the bot has stayed connected for a while.
function markHealthy() {
  const s = readJSON(STATE, null);
  if (s && s.pending) {
    fs.rmSync(STATE, { force: true });
    console.log('[update] new version is running fine.');
  }
}

function pending() {
  return !!readJSON(STATE, {}).pending;
}

async function rollback() {
  if (!restoreBackup()) return false;
  fs.rmSync(VERSION_FILE, { force: true });
  return true;
}

module.exports = { update, latest, installed, pkgVersion, guard, markHealthy, pending, rollback, unzip, findRoot, RESTART_CODE };
