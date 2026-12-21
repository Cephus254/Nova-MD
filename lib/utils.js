const { normalizeMessageContent } = require('@whiskeysockets/baileys');

// "254700000000:12@s.whatsapp.net" -> "254700000000"
const num = (jid = '') => String(jid).split('@')[0].split(':')[0];

const sameUser = (a, b) => !!a && !!b && num(a) === num(b);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const runtime = (seconds) => {
  seconds = Math.floor(seconds);
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`, `${s}s`].filter(Boolean).join(' ');
};

// Pulls readable text out of any common message type.
const getText = (message) => {
  const msg = normalizeMessageContent(message);
  if (!msg) return '';
  return (
    msg.conversation ||
    msg.extendedTextMessage?.text ||
    msg.imageMessage?.caption ||
    msg.videoMessage?.caption ||
    msg.documentMessage?.caption ||
    ''
  );
};

const getContextInfo = (message) => {
  const msg = normalizeMessageContent(message);
  if (!msg) return null;
  const type = Object.keys(msg)[0];
  return msg[type]?.contextInfo || null;
};

// People a command is aimed at: @mentions first, otherwise the replied-to person.
const getTargets = (message) => {
  const ctx = getContextInfo(message);
  if (!ctx) return [];
  if (ctx.mentionedJid?.length) return ctx.mentionedJid;
  if (ctx.participant) return [ctx.participant];
  return [];
};

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

module.exports = { num, sameUser, sleep, runtime, getText, getContextInfo, getTargets, pick };
