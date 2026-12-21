const config = require('../set');
const { getJson, getBuffer } = require('../lib/http');
const providers = require('../lib/providers');
const { fill } = require('../lib/resolve');

// Clean (sfw) anime pictures only.
const RANDOM_POOL = ['waifu', 'neko', 'shinobu', 'megumin', 'smile', 'happy', 'wink', 'cuddle', 'pat'];

async function send(ctx, category, label) {
  const { sock, from, m, reply } = ctx;
  try {
    let url;
    const errors = [];
    for (const p of providers.anime) {
      try {
        const j = await getJson(fill(p.url, category), { timeout: 12000 });
        if (j.url) {
          url = j.url;
          break;
        }
      } catch (e) {
        errors.push(e.message);
      }
    }
    if (!url) throw new Error(errors.join(' | ') || 'no url');
    const { buffer, contentType } = await getBuffer(url, { maxBytes: 8 * 1024 * 1024, timeout: 30000 });
    const isGif = /gif/i.test(contentType) || url.endsWith('.gif');
    await sock.sendMessage(
      from,
      isGif
        ? { video: buffer, gifPlayback: true, mimetype: 'video/mp4', caption: `${label}\n_${config.FOOTER}_` }
        : { image: buffer, caption: `${label}\n_${config.FOOTER}_` },
      { quoted: m }
    );
  } catch (e) {
    console.error(`[anime ${category}]`, e.message);
    await reply('❌ Could not get a picture right now. Try again.');
  }
}

const make = (name, category, label, aliases = []) => ({
  name,
  aliases,
  category: 'Anime',
  desc: `${label} picture`,
  run: (c) => send(c, category, label),
});

module.exports = [
  make('waifu', 'waifu', '💖 Waifu'),
  make('neko', 'neko', '🐱 Neko'),
  make('megumin', 'megumin', '💥 Megumin'),
  make('shinobu', 'shinobu', '🦋 Shinobu'),
  {
    name: 'random',
    aliases: ['anime'],
    category: 'Anime',
    desc: 'A random anime picture',
    run: (c) => send(c, RANDOM_POOL[Math.floor(Math.random() * RANDOM_POOL.length)], '🎲 Random anime'),
  },
];
