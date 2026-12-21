// Tries each source of a service until one gives a real, downloadable file.
const providers = require('./providers');
const { getJson, getText, getBuffer } = require('./http');
const { pickMedia, pickAll, pickTitle } = require('./extract');

const fill = (template, input, extra = {}) => {
  let out = template
    .replace('{rawurl}', input)
    .replace('{url}', encodeURIComponent(input))
    .replace('{q}', encodeURIComponent(input));
  for (const [k, v] of Object.entries(extra)) out = out.replace(`{${k}}`, encodeURIComponent(v));
  return out;
};

// For sources whose answer IS the file (pictures, mp3). Tries each source in turn.
async function fetchDirect(service, input, extra = {}, { maxBytes = 20 * 1024 * 1024 } = {}) {
  const list = providers[service] || [];
  const log = [];
  for (const p of list) {
    try {
      const { buffer, contentType } = await getBuffer(fill(p.url, input, extra), { maxBytes, timeout: 90000 });
      if (!looksLikeMedia(contentType, buffer)) throw new Error('did not return a file');
      return { buffer, contentType, provider: p.name };
    } catch (e) {
      log.push(`${p.name}: ${e.message}`);
    }
  }
  const err = new Error(log.join(' | ') || 'no sources configured');
  err.log = log;
  throw err;
}

// For sources that answer with text (AI chat). Accepts plain text or JSON.
async function fetchAnswer(service, input) {
  const list = providers[service] || [];
  const log = [];
  for (const p of list) {
    try {
      const raw = await getText(fill(p.url, input), { timeout: 45000 });
      let text = raw.trim();
      if (/^[{[]/.test(text)) {
        const json = JSON.parse(text);
        text = '';
        (function walk(n) {
          if (text || n == null) return;
          if (typeof n === 'string') {
            if (n.trim().length > 1 && !/^https?:\/\//.test(n)) text = n.trim();
            return;
          }
          const keys = ['result', 'response', 'answer', 'message', 'text', 'data', 'content'];
          for (const k of keys) if (n[k] != null) walk(n[k]);
          if (!text && typeof n === 'object') Object.values(n).forEach(walk);
        })(json);
      }
      if (!text) throw new Error('empty answer');
      if (/<html|<!doctype/i.test(text.slice(0, 200))) throw new Error('got a web page, not an answer');
      return { text, provider: p.name };
    } catch (e) {
      log.push(`${p.name}: ${e.message}`);
    }
  }
  const err = new Error(log.join(' | ') || 'no sources configured');
  err.log = log;
  throw err;
}

const looksLikeMedia = (contentType, buffer) => {
  if (buffer.length < 2048) return false;
  if (/text\/html|application\/json|text\/plain/i.test(contentType)) return false;
  return true;
};

/**
 * service  - key in providers.js, e.g. 'ytAudio'
 * input    - link (or search text for pinterest)
 * want     - 'audio' | 'video' | 'image'
 * Returns  { buffer, contentType, title, provider, extra } or throws an Error
 * whose message lists what happened with every source.
 */
async function fetchMedia(service, input, want, { maxBytes = 64 * 1024 * 1024 } = {}) {
  const list = providers[service] || [];
  const log = [];

  for (const p of list) {
    try {
      const json = await getJson(fill(p.url, input), { timeout: 25000 });
      const parsed = p.parse ? p.parse(json) : null;
      const mediaUrl = parsed?.url || pickMedia(json, want);
      if (!mediaUrl) throw new Error('no media link in answer');

      const { buffer, contentType } = await getBuffer(mediaUrl, { maxBytes, timeout: 120000 });
      if (!looksLikeMedia(contentType, buffer)) throw new Error('link did not return a media file');

      return {
        buffer,
        contentType,
        title: parsed?.title || pickTitle(json),
        provider: p.name,
        extra: parsed || {},
      };
    } catch (e) {
      log.push(`${p.name}: ${e.message}`);
    }
  }
  const err = new Error(list.length ? log.join(' | ') : 'no sources configured');
  err.log = log;
  throw err;
}

// For carousels (Instagram / Facebook): returns a list of { url, kind }.
async function fetchLinks(service, input) {
  const list = providers[service] || [];
  const log = [];
  for (const p of list) {
    try {
      const json = await getJson(fill(p.url, input), { timeout: 25000 });
      const items = pickAll(json);
      if (!items.length) throw new Error('no media links in answer');
      return { items, title: pickTitle(json), provider: p.name };
    } catch (e) {
      log.push(`${p.name}: ${e.message}`);
    }
  }
  const err = new Error(log.join(' | ') || 'no sources configured');
  err.log = log;
  throw err;
}

// Pinterest search: a few image links.
async function fetchImageLinks(service, query, max = 5) {
  const list = providers[service] || [];
  const log = [];
  for (const p of list) {
    try {
      const json = await getJson(fill(p.url, query), { timeout: 25000 });
      const urls = pickAll(json, 30)
        .filter((i) => i.kind === 'image')
        .map((i) => i.url)
        .slice(0, max);
      if (!urls.length) throw new Error('no images in answer');
      return { urls, provider: p.name };
    } catch (e) {
      log.push(`${p.name}: ${e.message}`);
    }
  }
  const err = new Error(log.join(' | ') || 'no sources configured');
  err.log = log;
  throw err;
}

// Used by .checkapi: does this source answer, and does the answer hold a media link?
async function probe(service, p, sample, want) {
  const started = Date.now();
  try {
    const json = await getJson(fill(p.url, sample), { timeout: 15000 });
    const parsed = p.parse ? p.parse(json) : null;
    const link = parsed?.url || pickMedia(json, want) || (pickAll(json, 1)[0] || {}).url;
    return { ok: true, media: !!link, ms: Date.now() - started };
  } catch (e) {
    return { ok: false, error: e.message, ms: Date.now() - started };
  }
}

module.exports = { fetchMedia, fetchLinks, fetchImageLinks, fetchDirect, fetchAnswer, probe, fill };
