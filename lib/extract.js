// Download services answer in many different JSON shapes. Instead of writing a
// parser for each one, these helpers look through the response for the link that
// most likely points at the real media file.

const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
const VIDEO_EXT = ['mp4', 'webm', 'mov', 'm4v', 'mkv'];
const AUDIO_EXT = ['mp3', 'm4a', 'aac', 'ogg', 'opus', 'wav', 'weba'];

const NOT_MEDIA = /thumb|cover|avatar|poster|icon|logo|banner|profile|preview|wm_|watermark|author|channel|origin_cover|dynamic_cover/i;

const extOf = (url) => ((url.split('?')[0].match(/\.([a-z0-9]{2,5})$/i) || [])[1] || '').toLowerCase();

function kindOf(url, path) {
  const e = extOf(url);
  if (VIDEO_EXT.includes(e)) return 'video';
  if (AUDIO_EXT.includes(e)) return 'audio';
  if (IMAGE_EXT.includes(e)) return 'image';
  if (/mp3|audio|music|sound/i.test(path)) return 'audio';
  if (/mp4|video|play|hd|nowm|no_wm/i.test(path)) return 'video';
  if (/image|img|photo|pic/i.test(path)) return 'image';
  return 'unknown';
}

// Every http(s) string in the JSON, with the key path that led to it.
function candidates(node, path = '', out = []) {
  if (typeof node === 'string') {
    if (/^https?:\/\/\S+$/i.test(node.trim())) out.push({ path, url: node.trim() });
  } else if (Array.isArray(node)) {
    node.forEach((v, i) => candidates(v, `${path}[${i}]`, out));
  } else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) candidates(v, path ? `${path}.${k}` : k, out);
  }
  return out;
}

function score(c, want) {
  let s = 0;
  if (/download|dl\b|dl_|_dl|downloadurl/i.test(c.path)) s += 4;
  if (/\burl\b|link|result/i.test(c.path)) s += 1;
  if (want === 'video' && /hd|nowm|no_wm|nowatermark/i.test(c.path)) s += 2;
  if (want === 'audio' && /mp3|audio/i.test(c.path)) s += 2;
  if (want === 'video' && /mp4|video/i.test(c.path)) s += 2;
  const e = extOf(c.url);
  if (want === 'video' && VIDEO_EXT.includes(e)) s += 3;
  if (want === 'audio' && AUDIO_EXT.includes(e)) s += 3;
  return s;
}

// Best link for the wanted kind ('audio' | 'video' | 'image'), or null.
function pickMedia(json, want) {
  const list = candidates(json).filter((c) => {
    const k = kindOf(c.url, c.path);
    if (want === 'image') return k === 'image' || k === 'unknown';
    if (NOT_MEDIA.test(c.path) || k === 'image') return false;
    return k === want || k === 'unknown';
  });
  list.sort((a, b) => score(b, want) - score(a, want));
  return list[0]?.url || null;
}

// All media links (photos and videos) for carousels, e.g. Instagram posts.
function pickAll(json, max = 6) {
  const seen = new Set();
  const out = [];
  for (const c of candidates(json)) {
    if (NOT_MEDIA.test(c.path)) continue;
    const k = kindOf(c.url, c.path);
    if (!['video', 'image'].includes(k) && !/download|dl|url/i.test(c.path)) continue;
    if (seen.has(c.url)) continue;
    seen.add(c.url);
    out.push({ url: c.url, kind: k === 'unknown' ? 'video' : k });
    if (out.length >= max) break;
  }
  return out;
}

function pickTitle(json) {
  let found = '';
  (function walk(n) {
    if (found || !n || typeof n !== 'object') return;
    for (const [k, v] of Object.entries(n)) {
      if (typeof v === 'string' && /^(title|name|caption|desc|description)$/i.test(k) && v.trim() && !/^https?:/.test(v)) {
        found = v.trim();
        return;
      }
    }
    Object.values(n).forEach(walk);
  })(json);
  return found;
}

module.exports = { pickMedia, pickAll, pickTitle, candidates, extOf };
