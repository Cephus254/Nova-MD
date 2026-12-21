const config = require('../set');
const settings = require('../lib/settings');
const sticker = require('../lib/sticker');
const fx = require('../lib/textfx');
const { sourceMedia } = require('../lib/source');
const { getContextInfo } = require('../lib/utils');

const pack = () => settings.botName();
const author = () => config.OWNER_NAME;

const NEED_PIC = 'Reply to a picture (or send one with the command as its caption).';

async function makeSticker(ctx, mode) {
  const { sock, from, m, reply, prefix } = ctx;
  let src;
  try {
    src = await sourceMedia(sock, m, ['image', 'sticker']);
  } catch {
    return reply('⚠️ Could not read that picture. Send it again.');
  }
  if (!src) return reply(`🖼️ ${NEED_PIC}\nVideos and GIFs are not supported yet.`);
  try {
    // Name the pack from the command text, e.g. ".sticker My Pack"
    const name = ctx.args.join(' ').trim();
    const webp = await sticker.fromImage(src.buffer, { pack: name || pack(), author: author(), mode });
    await sock.sendMessage(from, { sticker: webp }, { quoted: m });
  } catch (e) {
    console.error('[sticker]', e.message);
    await reply('❌ Could not turn that into a sticker.');
  }
}

module.exports = [
  {
    name: 'sticker',
    aliases: ['s', 'stiker'],
    category: 'General',
    desc: 'Make a sticker from a picture',
    run: (c) => makeSticker(c, 'contain'),
  },
  {
    name: 'crop',
    aliases: ['scrop'],
    category: 'General',
    desc: 'Make a square-cropped sticker from a picture',
    run: (c) => makeSticker(c, 'cover'),
  },
  {
    name: 'take',
    aliases: ['steal', 'wm'],
    category: 'General',
    desc: 'Change a sticker\'s pack name: take <name>',
    async run({ sock, from, m, args, reply, prefix }) {
      let src;
      try {
        src = await sourceMedia(sock, m, ['sticker']);
      } catch {
        return reply('⚠️ Could not read that sticker.');
      }
      if (!src) return reply(`🏷️ Reply to a sticker: ${prefix}take <pack name>`);
      try {
        const webp = await sticker.setPack(src.buffer, args.join(' ').trim() || pack(), author());
        await sock.sendMessage(from, { sticker: webp }, { quoted: m });
      } catch (e) {
        console.error('[take]', e.message);
        await reply('❌ Could not change that sticker.');
      }
    },
  },
  {
    name: 'simage',
    aliases: ['toimg', 'toimage'],
    category: 'General',
    desc: 'Turn a sticker back into a picture',
    async run({ sock, from, m, reply }) {
      let src;
      try {
        src = await sourceMedia(sock, m, ['sticker']);
      } catch {
        return reply('⚠️ Could not read that sticker.');
      }
      if (!src) return reply('🖼️ Reply to a sticker with the command.');
      try {
        await sock.sendMessage(from, { image: await sticker.toPng(src.buffer), caption: `_${config.FOOTER}_` }, { quoted: m });
      } catch (e) {
        console.error('[simage]', e.message);
        await reply('❌ Could not convert that sticker (animated ones may not work).');
      }
    },
  },
  {
    name: 'attp',
    aliases: ['ttp'],
    category: 'General',
    desc: 'Make a text sticker: attp <text>',
    async run({ sock, from, m, args, reply, prefix }) {
      const text = args.join(' ').trim() || getContextInfo(m.message)?.quotedMessage?.conversation;
      if (!text) return reply(`🔤 Usage: ${prefix}attp <text>`);
      if (text.length > 40) return reply('Keep it under 40 characters.');
      try {
        const colors = ['#ff4fa3', '#ffd21f', '#37e6a0', '#4fb7ff', '#b05dff', '#ff7a2f'];
        const png = await fx.renderSticker(text.toUpperCase(), colors[Math.floor(Math.random() * colors.length)]);
        const webp = await sticker.fromImage(png, { pack: pack(), author: author() });
        await sock.sendMessage(from, { sticker: webp }, { quoted: m });
      } catch (e) {
        console.error('[attp]', e.message);
        await reply('❌ Could not make that sticker.');
      }
    },
  },
];
