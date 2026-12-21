const { downloadMediaMessage, normalizeMessageContent } = require('@whiskeysockets/baileys');
const pino = require('pino');

const logger = pino({ level: 'silent' });
const MEDIA_KEYS = ['imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage', 'documentMessage', 'ptvMessage'];
const VIEW_ONCE_WRAPPERS = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension'];

const hasViewOnceWrapper = (message) =>
  VIEW_ONCE_WRAPPERS.some((k) => message?.[k]) ||
  VIEW_ONCE_WRAPPERS.some((k) => message?.ephemeralMessage?.message?.[k]);

// Describes the media inside a message, or returns null when there is none.
function describe(message) {
  const content = normalizeMessageContent(message);
  if (!content) return null;
  const key = Object.keys(content).find((k) => MEDIA_KEYS.includes(k));
  if (!key) return null;
  const node = content[key];
  return {
    kind: key.replace('Message', ''), // image, video, audio, sticker, document, ptv
    mimetype: node.mimetype,
    caption: node.caption || '',
    fileName: node.fileName,
    ptt: !!node.ptt,
    size: Number(String(node.fileLength || 0)),
    viewOnce: !!node.viewOnce || hasViewOnceWrapper(message),
  };
}

// waMsg = a full message object ({ key, message }).
const download = (sock, waMsg) =>
  downloadMediaMessage(waMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage });

// Sends media back out as a normal (not view-once) message.
function send(sock, jid, info, buffer, caption = '', extra = {}) {
  switch (info.kind) {
    case 'image':
      return sock.sendMessage(jid, { image: buffer, caption, ...extra });
    case 'video':
    case 'ptv':
      return sock.sendMessage(jid, { video: buffer, caption, mimetype: info.mimetype, ...extra });
    case 'audio':
      return sock.sendMessage(jid, {
        audio: buffer,
        mimetype: info.mimetype || 'audio/ogg; codecs=opus',
        ptt: info.ptt,
      });
    case 'sticker':
      return sock.sendMessage(jid, { sticker: buffer });
    case 'document':
      return sock.sendMessage(jid, {
        document: buffer,
        mimetype: info.mimetype || 'application/octet-stream',
        fileName: info.fileName || 'file',
        caption,
        ...extra,
      });
    default:
      return sock.sendMessage(jid, { text: caption || '(unsupported media)' });
  }
}

module.exports = { describe, download, send };
