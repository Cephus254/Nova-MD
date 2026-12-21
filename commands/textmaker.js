const config = require('../set');
const fx = require('../lib/textfx');
const { getBuffer } = require('../lib/http');

// The same ephoto360 effects the Lucky bot uses (made online by ephoto360.com).
// If that service or the `mumaker` package is not working, Nova draws the effect itself.
const EPHOTO = {
  metallic: 'https://en.ephoto360.com/impressive-decorative-3d-metal-text-effect-798.html',
  ice: 'https://en.ephoto360.com/ice-text-effect-online-101.html',
  snow: 'https://en.ephoto360.com/create-a-snow-3d-text-effect-free-online-621.html',
  impressive: 'https://en.ephoto360.com/create-3d-colorful-paint-text-effect-online-801.html',
  matrix: 'https://en.ephoto360.com/matrix-text-effect-154.html',
  light: 'https://en.ephoto360.com/light-text-effect-futuristic-technology-style-648.html',
  neon: 'https://en.ephoto360.com/create-colorful-neon-light-text-effects-online-797.html',
  devil: 'https://en.ephoto360.com/neon-devil-wings-text-effect-online-683.html',
  purple: 'https://en.ephoto360.com/purple-text-effect-online-100.html',
  thunder: 'https://en.ephoto360.com/thunder-text-effect-online-97.html',
  leaves: 'https://en.ephoto360.com/green-brush-text-effect-typography-maker-online-153.html',
  1917: 'https://en.ephoto360.com/1917-style-text-effect-523.html',
  arena: 'https://en.ephoto360.com/create-cover-arena-of-valor-by-mastering-360.html',
  hacker: 'https://en.ephoto360.com/create-anonymous-hacker-avatars-cyan-neon-677.html',
  sand: 'https://en.ephoto360.com/write-names-and-messages-on-the-sand-online-582.html',
  blackpink: 'https://en.ephoto360.com/create-a-blackpink-style-logo-with-members-signatures-810.html',
  glitch: 'https://en.ephoto360.com/create-digital-glitch-text-effects-online-767.html',
  fire: 'https://en.ephoto360.com/flame-lettering-effect-372.html',
};

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error('timed out')), ms))]);

// Returns { buffer, source } using ephoto360 when it works.
async function online(style, text) {
  let mumaker;
  try {
    mumaker = require('mumaker');
  } catch {
    throw new Error('mumaker package not installed');
  }
  const result = await withTimeout(mumaker.ephoto(EPHOTO[style], text), 30000);
  if (!result || !result.image) throw new Error('no image from ephoto360');
  const { buffer } = await getBuffer(result.image, { maxBytes: 10 * 1024 * 1024, timeout: 30000 });
  return { buffer, source: 'ephoto360' };
}

async function local(style, text) {
  return { buffer: await fx.render(text, style, { format: 'jpeg' }), source: 'nova' };
}

// One command per style: .neon <text>, .fire <text> ...
module.exports = fx.STYLE_NAMES.map((style) => ({
  name: style,
  category: 'Textmaker',
  desc: `${style} text effect`,
  async run({ sock, from, m, args, reply, prefix }) {
    const text = args.join(' ').trim();
    if (!text) return reply(`🖋️ Usage: ${prefix}${style} <your text>\nExample: ${prefix}${style} Cephus`);
    if (text.length > 30) return reply('Keep it under 30 characters.');

    await sock.sendMessage(from, { react: { text: '🖋️', key: m.key } }).catch(() => {});
    let made;
    try {
      made = await online(style, text);
    } catch (e) {
      console.error(`[${style}] ephoto360 unavailable (${e.message}), drawing it locally`);
      try {
        made = await local(style, text);
      } catch (e2) {
        console.error(`[${style}]`, e2.message);
        return reply('❌ Could not draw that. Try shorter text.');
      }
    }
    await sock.sendMessage(
      from,
      { image: made.buffer, caption: `🖋️ *${style.toUpperCase()}*\n📝 ${text}\n\n_${config.FOOTER}_` },
      { quoted: m }
    );
  },
}));
