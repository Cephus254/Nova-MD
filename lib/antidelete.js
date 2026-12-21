// Keeps a short-lived copy of incoming messages (and their media) so that:
//   * a message deleted later - including a status - can be sent to the owner
//   * a view-once photo/video can be recovered with .vv / .vv2
// Media is saved on disk under data/cache and cleared after 24 hours. The list of saved
// messages is also written to disk, so a restart of the server does not lose them.
const fs = require('fs');
const path = require('path');
const { proto, normalizeMessageContent, WAMessageStubType } = require('@whiskeysockets/baileys');

const config = require('../set');
const store = require('./store');
const media = require('./media');
const { num, getText } = require('./utils');

const DIR = path.join(__dirname, '..', 'data', 'cache');
const INDEX = path.join(DIR, 'index.json');
const MAX_ENTRIES = 3000;
const MAX_FILES = 300;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

fs.mkdirSync(DIR, { recursive: true });

const entries = new Map(); // message id -> entry (oldest first)
const handled = new Set(); // deleted ids already dealt with (a delete can arrive twice)
const stats = { seen: 0, reported: 0, unseen: 0, failed: 0, lastError: '', lastDelete: 0 };

const enabled = () => store.getSetting('antidelete', config.ANTI_DELETE);
const ownerJid = () => `${config.OWNER_NUMBER[0]}@s.whatsapp.net`;
const viewOnceAuto = () => enabled() && store.getSetting('antiviewonce', true);
const noticesOn = () => store.getSetting('antideleteNotices', true);
const settingsName = () => require('./settings').botName();

// ----- keeping the list across restarts -----

const snapshot = () => JSON.stringify([...entries.values()].map(({ ready, ...rest }) => rest));

let saveTimer = null;
function saveIndex() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    fs.writeFile(INDEX, snapshot(), () => {});
  }, 5000);
  saveTimer.unref();
}

function flushSync() {
  try {
    fs.writeFileSync(INDEX, snapshot());
  } catch {
    /* nothing more to do while shutting down */
  }
}
process.on('exit', flushSync);
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    flushSync();
    process.exit(0);
  });
}

try {
  const now = Date.now();
  for (const e of JSON.parse(fs.readFileSync(INDEX, 'utf8'))) {
    if (!e.id || now - e.time > MAX_AGE_MS) continue;
    if (e.mediaPath && !fs.existsSync(e.mediaPath)) e.mediaPath = null;
    entries.set(e.id, { ...e, ready: Promise.resolve() });
  }
  if (entries.size) console.log(`[antidelete] restored ${entries.size} saved message(s) from before the restart`);
} catch {
  /* first run: nothing saved yet */
}

function dropFile(entry) {
  if (entry.mediaPath) {
    fs.rm(entry.mediaPath, { force: true }, () => {});
    entry.mediaPath = null;
  }
}

function prune() {
  const now = Date.now();
  for (const [id, e] of entries) {
    if (now - e.time > MAX_AGE_MS) {
      dropFile(e);
      entries.delete(id);
    }
  }
  while (entries.size > MAX_ENTRIES) {
    const [id, e] = entries.entries().next().value;
    dropFile(e);
    entries.delete(id);
  }
  let files = [...entries.values()].filter((e) => e.mediaPath);
  for (let i = 0; files.length - i > MAX_FILES; i++) dropFile(files[i]);
  saveIndex();
}
setInterval(prune, 10 * 60 * 1000).unref();

// Called for every incoming message. Returns quickly; the download continues
// in the background and entry.ready resolves when it is finished.
function remember(sock, m) {
  if (!m.message || m.key.fromMe) return;
  const id = m.key.id;
  if (!id || entries.has(id)) return;

  const content = normalizeMessageContent(m.message);
  if (!content || content.protocolMessage || content.reactionMessage || content.senderKeyDistributionMessage) return;

  const info = media.describe(m.message);
  const wantMedia = info && (enabled() || info.viewOnce);
  if (!wantMedia && !enabled()) return;

  const from = m.key.remoteJid;
  const sender = m.key.participant || from;
  const entry = {
    id,
    from,
    sender,
    senderAlt: m.key.participantPn || m.key.participantAlt || m.key.senderPn || m.key.remoteJidAlt || null,
    pushName: m.pushName || '',
    time: Date.now(),
    text: getText(m.message),
    info,
    mediaPath: null,
    ready: Promise.resolve(),
  };

  if (wantMedia && entry.info.size <= config.CACHE_MEDIA_MAX_MB * 1024 * 1024) {
    entry.ready = (async () => {
      try {
        const buffer = await media.download(sock, m);
        const file = path.join(DIR, id.replace(/[^\w-]/g, '_'));
        await fs.promises.writeFile(file, buffer);
        entry.mediaPath = file;
        saveIndex();

        // Anti-view-once: the moment a view-once photo/video/voice note arrives, send a copy
        // to the owner, so it is already saved even if it is never opened.
        if (info.viewOnce && viewOnceAuto() && ['image', 'video', 'audio'].includes(info.kind) && from !== ownerJid()) {
          const who = num(entry.senderAlt || sender);
          const where = from.endsWith('@g.us') ? 'Group' : 'Private chat';
          const caption =
            `👁️ *Anti-ViewOnce ${info.kind}*\n👤 From: ${m.pushName || 'Unknown'} (+${who})\n💬 ${where}` +
            (info.caption ? `\n\n💭 ${info.caption}` : '') +
            `\n\n_${settingsName()} • Powered by Claude_`;
          await media.send(sock, ownerJid(), info, buffer, caption);
          if (info.kind === 'audio') await sock.sendMessage(ownerJid(), { text: caption });
        }
      } catch (e) {
        console.error(`[cache] could not save media for ${id}: ${e.message}`);
      }
    })();
  }

  entries.set(id, entry);
  saveIndex();
  if (entries.size > MAX_ENTRIES + 100) prune();
}

const get = (id) => entries.get(id);

// Saved media of a cached message: { info, buffer } or null.
async function getMedia(id) {
  const e = entries.get(id);
  if (!e || !e.info) return null;
  await e.ready;
  if (!e.mediaPath) return null;
  try {
    return { info: e.info, buffer: await fs.promises.readFile(e.mediaPath), entry: e };
  } catch {
    return null;
  }
}

// ----- spotting deletions -----

const REVOKE = proto.Message.ProtocolMessage.Type.REVOKE;

// Deletion arriving as a protocol message in messages.upsert
function idFromUpsert(m) {
  const pm = m.message?.protocolMessage;
  return pm && pm.type === REVOKE ? pm.key?.id : null;
}

// Deletion arriving as a messages.update entry
function idFromUpdate(u) {
  const upd = u.update;
  if (!upd) return null;
  return upd.messageStubType === WAMessageStubType.REVOKE || upd.message === null ? u.key?.id : null;
}

const stamp = (t) => new Date(t).toLocaleString('en-GB', { timeZone: config.TIMEZONE, hour12: false });

// Builds the report and sends it to the owner's chat.
async function deliver(sock, e, deleter) {
  const to = ownerJid();
  const isStatus = e.from === 'status@broadcast';
  const isGroup = e.from.endsWith('@g.us');
  let where = 'Private chat';
  if (isStatus) where = 'Status';
  else if (isGroup) {
    const meta = await sock.groupMetadata(e.from).catch(() => null);
    where = `Group: ${meta?.subject || e.from}`;
  }

  const who = num(e.senderAlt || e.sender);
  const kind = e.info ? e.info.kind : 'text';

  // Tappable @mentions work with normal phone-number ids only.
  const pn = (j) => (typeof j === 'string' && j.endsWith('@s.whatsapp.net') ? j : null);
  const senderJid = pn(e.senderAlt) || pn(e.sender);
  const deleterJid = pn(deleter);
  const mentions = [senderJid, deleterJid].filter(Boolean);
  const tag = (jid, fallback) => (jid ? `@${num(jid)}` : `+${fallback}`);
  const sameAsSender = deleter && num(deleter) === num(e.sender);

  const header =
    `╭══✦〔 🔰 *ᴀɴᴛɪᴅᴇʟᴇᴛᴇ ʀᴇᴘᴏʀᴛ* 🔰 〕✦═╮\n` +
    `│ ♻️ *${isStatus ? 'Status' : 'Message'} restored*\n│\n` +
    `│ 👤 *Name:* ${e.pushName || 'Unknown'}\n` +
    `│ 📱 *Number:* ${tag(senderJid, who)}\n` +
    (deleter ? `│ 🧹 *Deleted by:* ${sameAsSender ? 'the sender' : tag(deleterJid, num(deleter))}\n` : '') +
    `│ 💬 *Chat:* ${where}\n` +
    `│ 📌 *Type:* ${kind}\n` +
    `│ 🕒 *Sent:* ${stamp(e.time)}\n` +
    `│ 🗑️ *Deleted:* ${stamp(Date.now())}\n` +
    `╰═✦═✦═✦═✦═✦═✦═✦═✦═✦═╯`;
  const credit = `\n\n_${settingsName()} message restored • Powered by Claude_`;

  if (e.info && e.mediaPath) {
    const buffer = await fs.promises.readFile(e.mediaPath);
    const caption = `${header}${e.info.caption ? `\n\n💭 ${e.info.caption}` : ''}${credit}`;
    await media.send(sock, to, e.info, buffer, caption, { mentions });
    // stickers and voice notes cannot carry a caption, so send the details separately
    if (['sticker', 'audio'].includes(e.info.kind)) await sock.sendMessage(to, { text: header + credit, mentions });
  } else if (e.text) {
    await sock.sendMessage(to, { text: `${header}\n\n💭 ${e.text}${credit}`, mentions });
  } else {
    await sock.sendMessage(to, {
      text: `${header}\n\n(${e.info ? 'media was too large or could not be saved' : 'this type of message cannot be shown'})${credit}`,
      mentions,
    });
  }
}

// A message was deleted that the bot never saved (it was offline, or the server restarted).
async function tellUnseen(sock, deleter, ctx) {
  const from = ctx.from || '';
  const isStatus = from === 'status@broadcast';
  const isPrivate = from && !from.endsWith('@g.us') && !isStatus;
  if (!noticesOn() || !(isStatus || isPrivate)) return; // groups would be too noisy
  const sender = ctx.sender || deleter || from;
  if (config.OWNER_NUMBER.some((o) => num(o) === num(sender)) || num(sender) === num(sock.user?.id)) return;

  await sock.sendMessage(ownerJid(), {
    text:
      `╭══✦〔 🔰 *ᴀɴᴛɪᴅᴇʟᴇᴛᴇ ʀᴇᴘᴏʀᴛ* 🔰 〕✦═╮\n` +
      `│ 🗑️ *${isStatus ? 'Status' : 'Message'} deleted* (not saved)\n│\n` +
      `│ 👤 *Name:* ${ctx.pushName || 'Unknown'}\n` +
      `│ 📱 *Number:* +${num(sender)}\n` +
      `│ 💬 *Chat:* ${isStatus ? 'Status' : 'Private chat'}\n` +
      `│ 🗑️ *Deleted:* ${stamp(Date.now())}\n` +
      `╰═✦═✦═✦═✦═✦═✦═✦═✦═✦═╯\n\n` +
      `⚠️ I could not restore it because I had not saved it. The bot was offline, restarting, or not yet linked when it arrived.\n\n` +
      `_${settingsName()} • Powered by Claude_`,
  });
}

// Entry point: a message with this id was deleted.
//   deleter - who deleted it (when known)
//   ctx     - { from, sender, pushName } of the delete event, used when the message was never saved
async function report(sock, id, deleter, ctx = {}) {
  if (!enabled()) return;
  if (handled.has(id)) return;
  handled.add(id);
  if (handled.size > 500) handled.delete(handled.values().next().value);
  stats.lastDelete = Date.now();

  const e = entries.get(id);
  if (!e) {
    stats.unseen++;
    console.log(`[antidelete] a message was deleted but was not saved (the bot did not see it arrive): ${id}`);
    try {
      await tellUnseen(sock, deleter, ctx);
    } catch (err) {
      stats.lastError = err.message;
      console.error('[antidelete] could not send the notice:', err.message);
    }
    return;
  }

  stats.seen++;
  entries.delete(id); // report once only
  saveIndex();
  await e.ready;

  const to = ownerJid();
  // Nothing to report when the owner or the bot itself did the deleting.
  const ownerDeleted = deleter && (config.OWNER_NUMBER.some((o) => num(o) === num(deleter)) || num(deleter) === num(sock.user?.id));
  if (e.from === to || num(e.sender) === num(config.OWNER_NUMBER[0]) || ownerDeleted) {
    dropFile(e);
    return;
  }

  try {
    await deliver(sock, e, deleter);
    stats.reported++;
    console.log(`[antidelete] restored a deleted ${e.info ? e.info.kind : 'text'} from +${num(e.senderAlt || e.sender)}`);
  } catch (err) {
    stats.failed++;
    stats.lastError = err.message;
    console.error('[antidelete] could not send the report:', err.message);
  } finally {
    dropFile(e);
  }
}

// For ".antidelete test": sends a sample report so you can see where reports arrive.
async function sendTest(sock) {
  await deliver(
    sock,
    {
      id: 'test',
      from: '254700000000@s.whatsapp.net',
      sender: '254700000000@s.whatsapp.net',
      pushName: 'Test Person',
      time: Date.now() - 90000,
      text: 'This is a test. A real deleted message will look like this.',
      info: null,
      mediaPath: null,
    },
    null
  );
}

function status() {
  return {
    enabled: enabled(),
    owner: num(ownerJid()),
    saved: entries.size,
    mediaFiles: [...entries.values()].filter((e) => e.mediaPath).length,
    notices: noticesOn(),
    ...stats,
  };
}

module.exports = { enabled, remember, get, getMedia, idFromUpsert, idFromUpdate, report, sendTest, status, ownerJid };
