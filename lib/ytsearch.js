// YouTube search. Uses the yt-search package; if that fails it reads the
// YouTube results page directly.
const { getText } = require('./http');

const YT_URL = /^(https?:\/\/)?(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\/\S+/i;
const isYouTubeUrl = (s) => YT_URL.test(String(s).trim());

function idFromUrl(url) {
  const m = String(url).match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/);
  return m ? m[1] : null;
}

const toSeconds = (stamp = '') =>
  String(stamp)
    .split(':')
    .map(Number)
    .reduce((acc, n) => acc * 60 + (n || 0), 0);

// Walk any object and collect nodes stored under a given key.
function findAll(node, key, out = []) {
  if (Array.isArray(node)) node.forEach((n) => findAll(n, key, out));
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === key) out.push(v);
      else findAll(v, key, out);
    }
  }
  return out;
}

async function scrapeSearch(query) {
  const html = await getText(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIQAQ%253D%253D`,
    { headers: { 'accept-language': 'en-US,en;q=0.9' } }
  );
  const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
  if (!m) throw new Error('could not read YouTube results');
  const data = JSON.parse(m[1]);
  return findAll(data, 'videoRenderer')
    .filter((v) => v.videoId)
    .map((v) => ({
      id: v.videoId,
      url: `https://www.youtube.com/watch?v=${v.videoId}`,
      title: v.title?.runs?.[0]?.text || 'Unknown title',
      duration: v.lengthText?.simpleText || '',
      seconds: toSeconds(v.lengthText?.simpleText),
      author: v.ownerText?.runs?.[0]?.text || '',
      views: v.viewCountText?.simpleText || '',
      ago: v.publishedTimeText?.simpleText || '',
      thumbnail: v.thumbnail?.thumbnails?.slice(-1)[0]?.url || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
    }));
}

async function packageSearch(query) {
  const yts = require('yt-search');
  const r = await yts(query);
  return (r.videos || []).map((v) => ({
    id: v.videoId,
    url: v.url,
    title: v.title,
    duration: v.timestamp,
    seconds: v.seconds,
    author: v.author?.name || '',
    views: v.views ? v.views.toLocaleString('en-US') : '',
    ago: v.ago || '',
    thumbnail: v.thumbnail || v.image,
  }));
}

// Returns the best match, or throws.
async function searchYouTube(query) {
  let results = [];
  try {
    results = await packageSearch(query);
  } catch {
    /* fall through to the page reader */
  }
  if (!results.length) results = await scrapeSearch(query);
  if (!results.length) throw new Error('no results');
  return results[0];
}

// Basic info for a pasted link (title and thumbnail via YouTube's public oEmbed).
async function infoFromUrl(url) {
  const id = idFromUrl(url);
  const out = { id, url, title: 'YouTube video', duration: '', seconds: 0, author: '', views: '', ago: '', thumbnail: id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null };
  try {
    const { getJson } = require('./http');
    const j = await getJson(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`, { timeout: 8000 });
    out.title = j.title || out.title;
    out.author = j.author_name || '';
  } catch {
    /* title stays generic */
  }
  return out;
}

module.exports = { isYouTubeUrl, idFromUrl, searchYouTube, infoFromUrl, scrapeSearch, findAll };
