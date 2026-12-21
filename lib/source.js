// Finds the media a command should work on: the picture/video/sticker attached to
// the command message itself, or the one in the message it replies to.
const media = require('./media');
const antidelete = require('./antidelete');
const { getContextInfo } = require('./utils');

async function sourceMedia(sock, m, kinds) {
  const ok = (info) => info && (!kinds || kinds.includes(info.kind));

  const own = media.describe(m.message);
  if (ok(own)) return { info: own, buffer: await media.download(sock, m) };

  const ctx = getContextInfo(m.message);
  if (ctx?.quotedMessage) {
    const info = media.describe(ctx.quotedMessage);
    if (ok(info)) {
      const saved = await antidelete.getMedia(ctx.stanzaId);
      if (saved) return { info: saved.info, buffer: saved.buffer };
      const buffer = await media.download(sock, {
        key: { remoteJid: m.key.remoteJid, id: ctx.stanzaId, participant: ctx.participant, fromMe: false },
        message: ctx.quotedMessage,
      });
      return { info, buffer };
    }
  }
  return null;
}

module.exports = { sourceMedia };
