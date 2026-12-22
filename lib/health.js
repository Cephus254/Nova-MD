// Keeps the bot answering. Three jobs:
//
//  1. Retry support (what KnightBot has): remember recent messages so WhatsApp can ask for a
//     re-send, and count retries. Without it a message that fails to decrypt is lost for good.
//  2. Self-repair: when many messages in a row cannot be decrypted ("Bad MAC", "Key used already",
//     "Failed to decrypt message with any known session") the saved encryption sessions are out of
//     step. The bot then looks "Active" in Linked devices but never reacts to anything. Deleting the
//     session-* files (NOT creds.json, so no re-linking) and reconnecting fixes it.
//  3. Quiet logs: the libsignal library prints a long stack trace for every failure.
const fs = require('fs');
const path = require('path');
const { SESSION_DIR } = require('./session');

// ----- 1. retry support -----

class MapCache {
  constructor(max = 2000) {
    this.m = new Map();
    this.max = max;
  }
  get(k) {
    return this.m.get(k);
  }
  set(k, v) {
    this.m.set(k, v);
    if (this.m.size > this.max) this.m.delete(this.m.keys().next().value);
  }
  del(k) {
    this.m.delete(k);
  }
  flushAll() {
    this.m.clear();
  }
}

const retryCache = new MapCache(2000);
const recent = new MapCache(500);

function remember(m) {
  if (m?.key?.id && m.message) recent.set(m.key.id, m.message);
}
// Baileys calls this when WhatsApp asks the bot to send a message again.
const getMessage = async (key) => recent.get(key?.id) || undefined;

// ----- 2. self-repair -----

const WINDOW_MS = 3 * 60 * 1000;
const THRESHOLD = 12; // decrypt failures inside the window
const COOLDOWN_MS = 20 * 60 * 1000;

const stats = { failures: 0, heals: 0, lastHeal: 0, lastHealCount: 0 };
let times = [];
let onTrouble = null; // set by index.js: reconnect the socket
let lastNote = 0;
let healedNotice = false;

const PATTERN =
  /Bad MAC|MessageCounterError|Key used already|Failed to decrypt message|No matching sessions|No session found to decrypt|No open session|Session error|SessionError/i;

// Wipes the Signal session files. creds.json (the login itself) is never touched.
function heal(reason = 'manual') {
  let removed = 0;
  try {
    for (const f of fs.readdirSync(SESSION_DIR)) {
      if (/^(session|sender-key|sender-key-memory)-/.test(f)) {
        fs.rmSync(path.join(SESSION_DIR, f), { force: true });
        removed++;
      }
    }
  } catch (e) {
    console.error('[health] could not clean sessions:', e.message);
  }
  stats.heals++;
  stats.lastHeal = Date.now();
  stats.lastHealCount = removed;
  healedNotice = true;
  times = [];
  retryCache.flushAll();
  console.log(`[health] repaired the encryption sessions (${removed} file(s) removed, reason: ${reason}). Reconnecting...`);
  return removed;
}

// v15.2: the repair itself caused a loop (wipe -> cannot read messages -> more failures -> wipe).
// Now at most 2 repairs per 6 hours; after that the owner is told to re-link instead.
const MAX_HEALS = 2;
const HEAL_PERIOD_MS = 6 * 60 * 60 * 1000;
let healLog = [];
let gaveUpNote = 0;
function trouble(reason) {
  if (Date.now() - stats.lastHeal < COOLDOWN_MS) return false;
  const now = Date.now();
  healLog = healLog.filter((t) => now - t < HEAL_PERIOD_MS);
  if (healLog.length >= MAX_HEALS) {
    if (now - gaveUpNote > 30 * 60 * 1000) {
      gaveUpNote = now;
      console.log(`[health] repaired ${healLog.length} times already in 6 hours and it did not help (${reason}). NOT repairing again, to avoid a loop. Stop the bot, delete the session folder, restart and link again.`);
    }
    return false;
  }
  healLog.push(now);
  heal(reason);
  if (onTrouble) onTrouble();
  return true;
}

function noteFailure() {
  const now = Date.now();
  stats.failures++;
  times.push(now);
  times = times.filter((t) => now - t < WINDOW_MS);
  if (times.length >= THRESHOLD) trouble(`${times.length} decrypt failures in ${Math.round(WINDOW_MS / 60000)} min`);
}

// Quiet the library's noisy output and count the failures in it.
function hookConsole() {
  for (const level of ['error', 'warn']) {
    const original = console[level].bind(console);
    console[level] = (...args) => {
      let text = '';
      try {
        text = args.map((a) => (a && a.message ? a.message : typeof a === 'string' ? a : '')).join(' ');
      } catch {
        /* ignore */
      }
      if (!PATTERN.test(text)) return original(...args);
      noteFailure();
      if (Date.now() - lastNote > 30000) {
        lastNote = Date.now();
        console.log(`[health] some messages could not be decrypted (${stats.failures} so far). Self-repair starts if it keeps happening.`);
      }
    };
  }
}

// For the .fixsession command: repair right now, ignoring the cool-down.
function repairNow() {
  heal('requested by the owner');
  if (onTrouble) onTrouble();
}

// True once after a repair, so the bot can tell the owner.
function takeHealedNotice() {
  const v = healedNotice;
  healedNotice = false;
  return v;
}

let selfChat = null;
module.exports = {
  setSelfChat: (j) => { selfChat = j; },
  getSelfChat: () => selfChat,
  retryCache,
  remember,
  getMessage,
  heal,
  trouble,
  repairNow,
  hookConsole,
  takeHealedNotice,
  stats,
  setOnTrouble: (fn) => {
    onTrouble = fn;
  },
};
