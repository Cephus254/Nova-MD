// View-once handling (v17). WhatsApp strips the media key from the copy quoted in a reply, so .vv on a
// reply cannot work by itself. This module downloads the view-once media THE MOMENT IT ARRIVES (while
// the key is still there), keeps it in memory, and forwards it to the owner's own chat.
const { downloadContentFromMessage, jidNormalizedUser } = require('@whiskeysockets/baileys');
const store = require('./store');
const names = require('./names');
const config = require('../set');

const cache = new Map(); // message id -> { buffer, mtype, caption, mimetype, ptt }
let bytes = 0;
const MAX_ITEMS = 50;
const MAX_BYTES = 60 * 1024 * 1024;
const stats = { arrived: 0, withKey: 0, noKey: 0, forwarded: 0, lastNoKeyNote: 0, lastSeen: 0 };

const MEDIA = /^(image|video|audio)Message$/;

// All the shapes a view-once can take: wrapper messages, or a plain media message flagged viewOnce.
function unwrap(message) {
  let m = message;
  for (let i = 0; i < 3 && m; i++) m = m.ephemeralMessage?.message || m.documentWithCaptionMessage?.message || m;
  if (!m) return null;
  const inner = m.viewOnceMessageV2Extension?.message || m.viewOnceMessageV2?.message || m.viewOnceMessage?.message;
  if (inner) {
    const mtype = Object.keys(inner).find((k) => MEDIA.test(k));
    return mtype ? { media: inner[mtype], mtype } : null;
  }
  for (const mtype of ['imageMessage', 'videoMessage', 'audioMessage']) {
    if (m[mtype]?.viewOnce) return { media: m[mtype], mtype };
  }
  return null;
}

const hasKey = (media) => !!media?.mediaKey?.length;

async function download(media, mtype, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const stream = await downloadContentFromMessage(media, mtype.replace('Message', ''));
      const chunks = [];
      for await (const c of stream) chunks.push(c);
      return Buffer.concat(chunks);
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
}

function put(id, item) {
  cache.set(id, item);
  bytes += item.buffer.length;
  while (cache.size > MAX_ITEMS || bytes > MAX_BYTES) {
    const k = cache.keys().next().value;
    if (k === undefined) break;
    bytes -= cache.get(k).buffer.length;
    cache.delete(k);
  }
}

const enabled = () => store.getSetting('antiviewonce', true);
const stamp = () => new Date().toLocaleString('en-GB', { timeZone: config.TIMEZONE, hour12: true });

async function send(sock, jid, item, caption) {
  const mime = item.mimetype;
  if (item.mtype === 'imageMessage') return sock.sendMessage(jid, { image: item.buffer, caption });
  if (item.mtype === 'videoMessage') return sock.sendMessage(jid, { video: item.buffer, caption, mimetype: mime });
  await sock.sendMessage(jid, { audio: item.buffer, mimetype: mime || 'audio/ogg; codecs=opus', ptt: !!item.ptt });
  return sock.sendMessage(jid, { text: caption });
}

// Call for every incoming message. Never throws.
async function onArrival(sock, m) {
  try {
    if (!m?.message || m.key?.fromMe || m.key?.remoteJid === 'status@broadcast') return;
    const u = unwrap(m.message);
    if (!u) return;
    stats.arrived++;
    stats.lastSeen = Date.now();
    const sender = m.key.participant || m.key.remoteJid;
    const who = names.get(sender) || m.pushName || '';
    const number = String(sender).split('@')[0].split(':')[0];
    const kind = u.mtype.replace('Message', '');
    if (!hasKey(u.media)) {
      stats.noKey++;
      console.log(`[viewonce] ${kind} from ${who || number} arrived WITHOUT its media key (WhatsApp did not send the file to this device)`);
      if (enabled() && Date.now() - stats.lastNoKeyNote > 60 * 60 * 1000) {
        stats.lastNoKeyNote = Date.now();
        await sock
          .sendMessage(jidNormalizedUser(sock.user.id), {
            text: `👁️ A view-once ${kind} from *${who || number}* arrived, but WhatsApp did not send its file to this bot, so it can't be saved.\n(You will only see this note once an hour.)`,
          })
          .catch(() => {});
      }
      return;
    }
    stats.withKey++;
    const buffer = await download(u.media, u.mtype);
    const item = { buffer, mtype: u.mtype, caption: u.media.caption || '', mimetype: u.media.mimetype, ptt: u.media.ptt };
    put(m.key.id, item);
    console.log(`[viewonce] saved a ${kind} from ${who || number} (${Math.round(buffer.length / 1024)} KB)`);
    if (!enabled()) return;
    let chat = 'private chat';
    if (m.key.remoteJid.endsWith('@g.us')) {
      chat = await sock.groupMetadata(m.key.remoteJid).then((g) => g.subject).catch(() => 'a group');
    }
    const caption =
      `👁️ *View-once ${kind}*\n👤 ${who ? who + ' ' : ''}@${number}\n💬 ${chat}\n🕒 ${stamp()}` + (item.caption ? `\n\n${item.caption}` : '');
    await send(sock, jidNormalizedUser(sock.user.id), item, caption);
    stats.forwarded++;
  } catch (e) {
    console.log('[viewonce] could not handle one:', e.message);
  }
}

// The view-once that a reply (.vv / .vv2) points at, if it was saved when it arrived.
function fromQuoted(m) {
  const msg = m?.message || {};
  const ctx = Object.values(msg).map((v) => v && v.contextInfo).find(Boolean) || msg.extendedTextMessage?.contextInfo;
  const hit = cache.get(ctx?.stanzaId);
  return hit ? { item: hit, ctx } : null;
}

module.exports = { onArrival, fromQuoted, send, unwrap, stats, cacheSize: () => cache.size };
