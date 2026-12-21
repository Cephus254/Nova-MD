const { getContextInfo, num } = require('../lib/utils');
const media = require('../lib/media');
const antidelete = require('../lib/antidelete');
const config = require('../set');
const settings = require('../lib/settings');

// Shared by .vv and .vv2.
//   toOwner = true  (.vv2): the command message is deleted from the chat and the
//                           photo/video arrives in the owner's own chat. Nothing
//                           shows up for the other person.
//   toOwner = false (.vv) : the media is posted in the same chat as a reply.
async function reveal({ sock, m, from }, toOwner) {
  // .vv2 goes to every owner number (usually just yours), .vv answers in the same chat.
  const targets = toOwner ? config.OWNER_NUMBER.map((n) => `${num(n)}@s.whatsapp.net`) : [from];
  const target = targets[0];
  const say = (text) => sock.sendMessage(target, { text }, toOwner ? undefined : { quoted: m });

  if (toOwner) await sock.sendMessage(from, { delete: m.key }).catch(() => {});

  const ctx = getContextInfo(m.message);
  if (!ctx?.quotedMessage) return say('👁️ Reply to a view-once photo, video or voice note with the command.');

  let info;
  let buffer;

  // 1. Best case: the bot saved it when it arrived (works even after you opened it).
  const saved = await antidelete.getMedia(ctx.stanzaId);
  if (saved) {
    ({ info, buffer } = saved);
  } else {
    // 2. Otherwise try to download it from the quoted message.
    info = media.describe(ctx.quotedMessage);
    if (!info) return say('👁️ That message has no photo, video or voice note.');
    try {
      buffer = await media.download(sock, {
        key: { remoteJid: from, id: ctx.stanzaId, participant: ctx.participant, fromMe: false },
        message: ctx.quotedMessage,
      });
    } catch {
      return say(
        '⚠️ Could not download it. View-once media can only be recovered if the bot was online when it arrived, or if it has not been opened yet.'
      );
    }
  }

  const who = ctx.participant || from;
  const title = toOwner ? 'ᴠɪᴇᴡ-ᴏɴᴄᴇ ꜱɪʟᴇɴᴛ' : 'ᴠɪᴇᴡ-ᴏɴᴄᴇ ʀᴇᴠᴇᴀʟ';
  const caption =
    `╭━〔 👁️ *${title}* 〕━╮\n` +
    `│ 🔓 View-once unlocked\n` +
    `│ 👤 From: +${num(who)}\n` +
    `│ 📌 Type: ${info.kind}\n` +
    `╰═❀═════════════❀═╯` +
    (info.caption ? `\n\n💭 ${info.caption}` : '') +
    `\n\n_${settings.botName()} • Powered by Claude_`;
  for (const to of targets) {
    await media.send(sock, to, info, buffer, caption);
    if (['sticker', 'audio'].includes(info.kind)) await sock.sendMessage(to, { text: caption });
  }
}

module.exports = [
  {
    name: 'vv2',
    engine: 'nova',
    aliases: ['vvv'],
    category: 'Utility',
    desc: 'Reply to a view-once: sends it to your own chat, silently',
    owner: true,
    async run(ctx) {
      await reveal(ctx, true);
    },
  },
  {
    name: 'vv',
    engine: 'nova',
    aliases: ['viewonce', 'ok', 'wow'],
    category: 'Utility',
    desc: 'Reply to a view-once: posts it in this chat',
    owner: true,
    async run(ctx) {
      await reveal(ctx, false);
    },
  },
];
