// Small memory of recent messages, deletions and edits (v17). Separate from the Lucky anti-delete files,
// which are left exactly as they are. Used by .deleted, anti-edit and the daily report.
const fs = require('fs');
const path = require('path');
const names = require('./names');

const FILE = path.join(__dirname, '..', 'data', 'inbox.json');
const msgs = new Map(); // id -> { chat, sender, name, text, kind, ts }
let deleted = [];
let edits = [];
let timer = null;

try {
  const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  deleted = d.deleted || [];
  edits = d.edits || [];
} catch {
  /* first run */
}

const save = () => {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    try {
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      fs.writeFileSync(FILE, JSON.stringify({ deleted: deleted.slice(-200), edits: edits.slice(-200) }));
    } catch {
      /* ignore */
    }
  }, 15000);
  timer.unref();
};

function describe(message) {
  let m = message || {};
  m = m.ephemeralMessage?.message || m.viewOnceMessageV2?.message || m.viewOnceMessage?.message || m;
  const kind = Object.keys(m)[0] || 'message';
  const text =
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.caption ||
    '';
  return { kind: kind.replace('Message', ''), text };
}

function remember(m) {
  if (!m?.message || !m.key?.id || m.message.protocolMessage || m.key.fromMe) return;
  const sender = m.key.participant || m.key.remoteJid;
  const { kind, text } = describe(m.message);
  msgs.set(m.key.id, {
    chat: m.key.remoteJid,
    sender,
    name: m.pushName || names.get(sender) || '',
    text,
    kind,
    ts: Date.now(),
  });
  if (msgs.size > 3000) msgs.delete(msgs.keys().next().value);
}

function onDelete(m) {
  const id = m.message?.protocolMessage?.key?.id;
  if (!id || m.key?.fromMe) return;
  const o = msgs.get(id);
  const by = m.participant || m.key.participant || m.key.remoteJid;
  deleted.push({
    id,
    at: Date.now(),
    chat: o?.chat || m.message.protocolMessage.key.remoteJid,
    sender: o?.sender || by,
    name: o?.name || names.get(by) || m.pushName || '',
    text: o?.text || '',
    kind: o?.kind || '?',
    saved: !!o,
  });
  save();
}

// Returns { before, after, entry } or null (same text / own message).
function onEdit(id, newMessage, m) {
  const now = describe(newMessage);
  const o = msgs.get(id);
  if (o && o.text === now.text) return null;
  const sender = m?.key?.participant || m?.key?.remoteJid || o?.sender;
  const entry = {
    id,
    at: Date.now(),
    chat: o?.chat || m?.key?.remoteJid,
    sender: o?.sender || sender,
    name: o?.name || m?.pushName || names.get(sender) || '',
    before: o ? o.text : null,
    after: now.text,
  };
  edits.push(entry);
  if (o) o.text = now.text;
  save();
  return entry;
}

const since = (list, ms) => list.filter((x) => Date.now() - x.at < ms);

module.exports = {
  remember,
  onDelete,
  onEdit,
  recentDeleted: (n = 10) => deleted.slice(-n).reverse(),
  deletedSince: (ms) => since(deleted, ms),
  editsSince: (ms) => since(edits, ms),
  counts: () => ({ remembered: msgs.size, deleted: deleted.length, edits: edits.length }),
};
