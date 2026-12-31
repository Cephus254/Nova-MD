const config = require('../set');
const { fetchMedia, fetchLinks, fetchImageLinks } = require('../lib/resolve');
const yt = require('../lib/ytsearch');
const { getJson, getBuffer } = require('../lib/http');

const MB = 1024 * 1024;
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
  throw userError('YouTube would not give me that file (all download sources failed).');
}

const audioMime = (ct) => (/mp4|m4a|aac/i.test(ct) ? 'audio/mp4' : /ogg|opus/i.test(ct) ? 'audio/ogg; codecs=opus' : 'audio/mpeg');

// Song: looks the track up on Deezer (free, no key) and sends its official
// 30-second preview. Light on the server: one small search + one ~500 KB file.
async function song(ctx) {
  const { sock, from, m, args, reply, prefix } = ctx;
  const q = args.join(' ').trim();
  if (!q) return reply(`🎵 Usage: ${prefix}song <song name and artist>\nExample: ${prefix}song Burna Boy Last Last`);

  await guarded(ctx, async () => {
    let t;
    try {
      const data = await getJson(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=5`, { timeout: 15000 });
      t = (data.data || []).find((x) => x.preview);
    } catch (e) {
      console.error('[song] deezer search:', e.message);
      throw userError('The music search is not answering right now. Try again in a moment.');
    }
    if (!t) throw userError('I could not find that song. Try the song name plus the artist.');

    const mins = t.duration ? `${Math.floor(t.duration / 60)}:${String(t.duration % 60).padStart(2, '0')}` : '';
    const card =
      `🎵 *${t.title}*\n` +
      `👤 ${t.artist?.name || 'Unknown'}\n` +
      (t.album?.title ? `💿 ${t.album.title}\n` : '') +
      (mins ? `⏱️ Full song: ${mins}\n` : '') +
      `\n_Sending a 30-second preview._`;
    const cover = t.album?.cover_big || t.album?.cover_medium;
    if (cover) await sock.sendMessage(from, { image: { url: cover }, caption: card }, { quoted: m }).catch(() => reply(card));
    else await reply(card);

    let file;
    try {
      file = await getBuffer(t.preview, { maxBytes: 5 * MB, timeout: 30000 });
    } catch (e) {
      console.error('[song] preview download:', e.message);
      throw userError('Found the song but could not load its preview.');
    }
    await sock.sendMessage(
      from,
      { audio: file.buffer, mimetype: 'audio/mpeg', fileName: `${safeName(t.title)} (preview).mp3`, ptt: false },
      { quoted: m }
    );
    if (t.link) await reply(`🎧 Full song: ${t.link}\n_Lyrics: ${prefix}lyrics ${t.title} ${t.artist?.name || ''}_`);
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

  const fmt = (sec) => (sec ? `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}` : '');
  let t = null;
  let art = null;

  // 1) LRCLIB (free, open). Only the song details are used, not the lyrics text.
  try {
    const list = await getJson(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {
      timeout: 15000,
      headers: { 'user-agent': 'NOVA-MD/17 (https://github.com/Cephus254/Nova-MD)' },
    });
    const r = Array.isArray(list) ? list[0] : null;
    if (r) t = { title: r.trackName || r.name, artist: r.artistName, album: r.albumName, secs: r.duration, instrumental: r.instrumental };
  } catch (e) {
    console.error('[lyrics] lrclib:', e.message);
  }

  // 2) Fallback + cover picture: Deezer
  try {
    const d = await getJson(`https://api.deezer.com/search?q=${encodeURIComponent(t ? `${t.title} ${t.artist}` : q)}&limit=1`, { timeout: 15000 });
    const x = d.data?.[0];
    if (x) {
      art = x.album?.cover_big || null;
      if (!t) t = { title: x.title, artist: x.artist?.name, album: x.album?.title, secs: x.duration };
    }
  } catch (e) {
    console.error('[lyrics] deezer:', e.message);
  }

  if (!t) return reply(`❌ I could not find "${q}". Try adding the artist name.`);

  const search = encodeURIComponent(`${t.title} ${t.artist}`);
  const caption =
    `📝 *${t.title}*\n` +
    `👤 ${t.artist}\n` +
    (t.album ? `💿 ${t.album}\n` : '') +
    (t.secs ? `⏱️ ${fmt(t.secs)}\n` : '') +
    (t.instrumental ? `🎼 Instrumental (no lyrics)\n` : `\n🔗 *Read the lyrics:*\nhttps://genius.com/search?q=${search}\n`) +
    `\n_Lyrics are copyrighted, so I link to them instead of copying them._\n_Want to hear it? Send ${prefix}song ${t.title} ${t.artist}_`;

  if (art) await sock.sendMessage(from, { image: { url: art }, caption }, { quoted: m }).catch(() => reply(caption));
  else await reply(caption);
}

module.exports = [
  { name: 'song', aliases: ['play', 'music', 'audio', 'ytmp3'], category: 'Media', desc: 'Find a song and get a 30-second preview', async run(c) { await song({ ...c, commandName: 'song' }); } },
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
