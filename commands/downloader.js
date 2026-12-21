const config = require('../set');
const { fetchMedia, fetchLinks, fetchImageLinks } = require('../lib/resolve');
const yt = require('../lib/ytsearch');
const ytdlp = require('../lib/ytdlp');
const { getJson, getBuffer } = require('../lib/http');

const MB = 1024 * 1024;
const MAX_SONG_MIN = Number(process.env.MAX_SONG_MINUTES || 20);
const MAX_VIDEO_MIN = Number(process.env.MAX_VIDEO_MINUTES || 10);
const MAX_BUSY = 3;
let busy = 0;

const react = (sock, m, text) =>
  sock.sendMessage(m.key.remoteJid, { react: { text, key: m.key } }).catch(() => {});

const safeName = (s) => String(s || 'file').replace(/[^\w\s.-]/g, '').trim().slice(0, 60) || 'file';

// Runs a download job: shows progress with reactions and turns any failure
// into one clear message instead of a raw error.
async function guarded(ctx, job) {
  const { sock, m, reply } = ctx;
  if (busy >= MAX_BUSY) return reply('⏳ I am busy with other downloads. Try again in a minute.');
  busy++;
  await react(sock, m, '⏳');
  try {
    await job();
    await react(sock, m, '✅');
  } catch (e) {
    console.error(`[${ctx.commandName || 'download'}]`, e.message);
    await react(sock, m, '❌');
    await reply(
      `❌ ${e.userMessage || 'Could not download that right now.'}\n` +
        `_The free download sources are sometimes down. Try again later, or ask the owner to run ${ctx.prefix}checkapi._`
    );
  } finally {
    busy--;
  }
}

const userError = (msg) => Object.assign(new Error(msg), { userMessage: msg });

// ---------- YouTube ----------

async function resolveYt(args) {
  const q = args.join(' ').trim();
  if (!q) return null;
  return yt.isYouTubeUrl(q) ? yt.infoFromUrl(q) : yt.searchYouTube(q);
}

async function ytFile(kind, info) {
  const maxMB = kind === 'audio' ? 60 : 90;
  try {
    const r = await fetchMedia(kind === 'audio' ? 'ytAudio' : 'ytVideo', info.url, kind, { maxBytes: maxMB * MB });
    return { buffer: r.buffer, contentType: r.contentType, via: r.provider };
  } catch (e) {
    console.error('[youtube] download sources failed:', e.message);
  }
  try {
    const r = await ytdlp.download(info.url, kind, { maxMB: Math.min(maxMB, 60) });
    const audioType = r.ext === 'm4a' || r.ext === 'mp4' ? 'audio/mp4' : 'audio/mpeg';
    return { buffer: r.buffer, contentType: kind === 'audio' ? audioType : 'video/mp4', via: 'yt-dlp' };
  } catch (e) {
    console.error('[youtube] yt-dlp failed:', e.message);
  }
  throw userError('YouTube would not give me that file (all download sources failed).');
}

const audioMime = (ct) => (/mp4|m4a|aac/i.test(ct) ? 'audio/mp4' : /ogg|opus/i.test(ct) ? 'audio/ogg; codecs=opus' : 'audio/mpeg');

async function song(ctx) {
  const { sock, from, m, args, reply, prefix } = ctx;
  if (!args.length) return reply(`🎵 Usage: ${prefix}song <song name or YouTube link>\nExample: ${prefix}song Burna Boy Last Last`);

  await guarded(ctx, async () => {
    let info;
    try {
      info = await resolveYt(args);
    } catch {
      throw userError('I could not find that song. Check the spelling or send a YouTube link.');
    }
    if (info.seconds && info.seconds > MAX_SONG_MIN * 60) {
      throw userError(`That track is ${info.duration} long. The limit is ${MAX_SONG_MIN} minutes.`);
    }

    const card =
      `🎵 *${info.title}*\n` +
      (info.author ? `👤 ${info.author}\n` : '') +
      (info.duration ? `⏱️ ${info.duration}\n` : '') +
      (info.views ? `👁️ ${info.views}\n` : '') +
      `\n_Downloading audio..._`;
    if (info.thumbnail) await sock.sendMessage(from, { image: { url: info.thumbnail }, caption: card }, { quoted: m }).catch(() => reply(card));
    else await reply(card);

    const file = await ytFile('audio', info);
    await sock.sendMessage(
      from,
      { audio: file.buffer, mimetype: audioMime(file.contentType), fileName: `${safeName(info.title)}.mp3`, ptt: false },
      { quoted: m }
    );
  });
}

async function ytvideo(ctx) {
  const { sock, from, m, args, reply, prefix } = ctx;
  if (!args.length) return reply(`🎬 Usage: ${prefix}ytvideo <video name or YouTube link>`);

  await guarded(ctx, async () => {
    let info;
    try {
      info = await resolveYt(args);
    } catch {
      throw userError('I could not find that video. Check the spelling or send a YouTube link.');
    }
    if (info.seconds && info.seconds > MAX_VIDEO_MIN * 60) {
      throw userError(`That video is ${info.duration} long. The limit is ${MAX_VIDEO_MIN} minutes.`);
    }
    await reply(`🎬 *${info.title}*\n${info.author ? `👤 ${info.author}\n` : ''}${info.duration ? `⏱️ ${info.duration}\n` : ''}\n_Downloading video..._`);

    const file = await ytFile('video', info);
    const caption = `🎬 *${info.title}*\n\n_${config.FOOTER}_`;
    if (file.buffer.length > 60 * MB) {
      await sock.sendMessage(from, { document: file.buffer, mimetype: 'video/mp4', fileName: `${safeName(info.title)}.mp4`, caption }, { quoted: m });
    } else {
      await sock.sendMessage(from, { video: file.buffer, mimetype: 'video/mp4', caption }, { quoted: m });
    }
  });
}

// ---------- TikTok ----------

const TIKTOK_URL = /https?:\/\/(www\.|vm\.|vt\.|m\.)?tiktok\.com\/\S+/i;

async function tiktok(ctx, audioOnly = false) {
  const { sock, from, m, args, reply, prefix, text } = ctx;
  const link = (args.join(' ').match(TIKTOK_URL) || [])[0];
  if (!link) return reply(`🎵 Usage: ${prefix}tiktok <TikTok link>`);

  await guarded(ctx, async () => {
    let r;
    try {
      r = await fetchMedia('tiktok', link, 'video', { maxBytes: 90 * MB });
    } catch (e) {
      console.error('[tiktok]', e.message);
      throw userError('Could not download that TikTok. Make sure the link is public and complete.');
    }
    const { title = '', author = '', music, images = [] } = r.extra;
    const caption = `🎵 *TikTok*${author ? `\n👤 ${author}` : ''}${title ? `\n📝 ${title.slice(0, 200)}` : ''}\n\n_${config.FOOTER}_`;

    if (audioOnly) {
      if (!music) throw userError('That TikTok has no separate sound file.');
      const a = await getBuffer(music, { maxBytes: 30 * MB });
      return sock.sendMessage(from, { audio: a.buffer, mimetype: 'audio/mpeg', ptt: false }, { quoted: m });
    }
    if (images.length) {
      for (const [i, url] of images.slice(0, 8).entries()) {
        await sock.sendMessage(from, { image: { url }, caption: i === 0 ? caption : undefined }, { quoted: i === 0 ? m : undefined }).catch(() => {});
      }
      return;
    }
    await sock.sendMessage(from, { video: r.buffer, mimetype: 'video/mp4', caption }, { quoted: m });
  });
}

// ---------- Instagram / Facebook ----------

async function sendLinks(ctx, service, label, urlPattern) {
  const { sock, from, m, args, reply, prefix } = ctx;
  const link = (args.join(' ').match(urlPattern) || [])[0];
  if (!link) return reply(`${label.icon} Usage: ${prefix}${label.cmd} <${label.name} link>`);

  await guarded(ctx, async () => {
    let r;
    try {
      r = await fetchLinks(service, link);
    } catch (e) {
      console.error(`[${label.cmd}]`, e.message);
      throw userError(`Could not download that ${label.name} link. It may be private or the sources are down.`);
    }
    let sent = 0;
    for (const item of r.items) {
      try {
        const { buffer } = await getBuffer(item.url, { maxBytes: 90 * MB });
        const caption = sent === 0 ? `${label.icon} *${label.name}*${r.title ? `\n📝 ${r.title.slice(0, 200)}` : ''}\n\n_${config.FOOTER}_` : undefined;
        if (item.kind === 'image') await sock.sendMessage(from, { image: buffer, caption }, { quoted: sent === 0 ? m : undefined });
        else await sock.sendMessage(from, { video: buffer, mimetype: 'video/mp4', caption }, { quoted: sent === 0 ? m : undefined });
        sent++;
      } catch (e) {
        console.error(`[${label.cmd}] item failed:`, e.message);
      }
    }
    if (!sent) throw userError(`Found the ${label.name} post but could not fetch its media.`);
  });
}

// ---------- Pinterest ----------

async function pinterest(ctx) {
  const { sock, from, m, args, reply, prefix } = ctx;
  const q = args.join(' ').trim();
  if (!q) return reply(`📌 Usage: ${prefix}pinterest <search words>\nExample: ${prefix}pinterest sunset aesthetic`);

  await guarded(ctx, async () => {
    let r;
    try {
      r = await fetchImageLinks('pinterest', q, 4);
    } catch (e) {
      console.error('[pinterest]', e.message);
      throw userError('No Pinterest results right now.');
    }
    let sent = 0;
    for (const url of r.urls) {
      try {
        const { buffer } = await getBuffer(url, { maxBytes: 15 * MB, timeout: 30000 });
        await sock.sendMessage(from, { image: buffer, caption: sent === 0 ? `📌 *${q}*\n\n_${config.FOOTER}_` : undefined }, { quoted: sent === 0 ? m : undefined });
        sent++;
      } catch {
        /* skip a broken image */
      }
    }
    if (!sent) throw userError('Found results but could not load the pictures.');
  });
}

// ---------- Lyrics ----------
// Shows the song's details and where to read the lyrics. The lyrics themselves
// are copyrighted, so the bot links to them instead of copying them.

async function lyrics(ctx) {
  const { sock, from, m, args, reply, prefix } = ctx;
  const q = args.join(' ').trim();
  if (!q) return reply(`📝 Usage: ${prefix}lyrics <song name and artist>`);

  try {
    const data = await getJson(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=1`, { timeout: 15000 });
    const t = data.results?.[0];
    if (!t) return reply(`❌ I could not find "${q}". Try adding the artist name.`);

    const search = encodeURIComponent(`${t.trackName} ${t.artistName}`);
    const mins = t.trackTimeMillis ? `${Math.floor(t.trackTimeMillis / 60000)}:${String(Math.floor((t.trackTimeMillis % 60000) / 1000)).padStart(2, '0')}` : '';
    const caption =
      `📝 *${t.trackName}*\n` +
      `👤 ${t.artistName}\n` +
      (t.collectionName ? `💿 ${t.collectionName}\n` : '') +
      (t.releaseDate ? `📅 ${t.releaseDate.slice(0, 4)}\n` : '') +
      (mins ? `⏱️ ${mins}\n` : '') +
      `\n🔗 *Read the lyrics:*\nhttps://genius.com/search?q=${search}\n` +
      (t.trackViewUrl ? `\n🍎 Listen: ${t.trackViewUrl}\n` : '') +
      `\n_Lyrics are copyrighted, so I link to them instead of copying them._\n_Want the song? Send ${prefix}song ${t.trackName} ${t.artistName}_`;

    const art = t.artworkUrl100 ? t.artworkUrl100.replace('100x100', '600x600') : null;
    if (art) await sock.sendMessage(from, { image: { url: art }, caption }, { quoted: m }).catch(() => reply(caption));
    else await reply(caption);
  } catch (e) {
    console.error('[lyrics]', e.message);
    await reply('❌ Could not look that song up right now. Try again in a moment.');
  }
}

module.exports = [
  { name: 'song', aliases: ['play', 'music', 'audio', 'ytmp3'], category: 'Media', desc: 'Download a song as audio', async run(c) { await song({ ...c, commandName: 'song' }); } },
  { name: 'ytvideo', aliases: ['video', 'ytmp4', 'playvid'], category: 'Media', desc: 'Download a YouTube video', async run(c) { await ytvideo({ ...c, commandName: 'ytvideo' }); } },
  { name: 'tiktok', aliases: ['tt', 'tiktokdl'], category: 'Media', desc: 'Download a TikTok (no watermark)', async run(c) { await tiktok({ ...c, commandName: 'tiktok' }); } },
  { name: 'tiktokaudio', aliases: ['tta', 'ttmp3'], category: 'Media', desc: 'Get the sound of a TikTok', async run(c) { await tiktok({ ...c, commandName: 'tiktokaudio' }, true); } },
  {
    name: 'instagram',
    aliases: ['ig', 'igs', 'igsc', 'insta'],
    category: 'Media',
    desc: 'Download Instagram posts, reels and stories',
    async run(c) {
      await sendLinks({ ...c, commandName: 'instagram' }, 'instagram', { icon: '📸', cmd: 'instagram', name: 'Instagram' }, /https?:\/\/(www\.)?instagram\.com\/\S+/i);
    },
  },
  {
    name: 'facebook',
    aliases: ['fb', 'fbdl'],
    category: 'Media',
    desc: 'Download a Facebook video',
    async run(c) {
      await sendLinks({ ...c, commandName: 'facebook' }, 'facebook', { icon: '📘', cmd: 'facebook', name: 'Facebook' }, /https?:\/\/(www\.|m\.|web\.)?(facebook\.com|fb\.watch|fb\.com)\/\S+/i);
    },
  },
  { name: 'pinterest', aliases: ['pin'], category: 'Media', desc: 'Search Pinterest pictures', async run(c) { await pinterest({ ...c, commandName: 'pinterest' }); } },
  { name: 'lyrics', aliases: ['lyric'], category: 'Media', desc: 'Find a song and where to read its lyrics', run: lyrics },
];
