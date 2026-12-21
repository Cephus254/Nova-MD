// Small HTTP helpers with timeouts and size limits (uses Node's built-in fetch).
const UA =
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';

async function withTimeout(ms, fn) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fn(controller.signal);
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('timed out');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function getText(url, { timeout = 20000, headers = {} } = {}) {
  return withTimeout(timeout, async (signal) => {
    const res = await fetch(url, { signal, redirect: 'follow', headers: { 'user-agent': UA, ...headers } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  });
}

async function getJson(url, opts = {}) {
  const text = await getText(url, opts);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('response was not JSON');
  }
}

async function postJson(url, body, { timeout = 30000, headers = {} } = {}) {
  return withTimeout(timeout, async (signal) => {
    const res = await fetch(url, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'user-agent': UA, ...headers },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}${json?.error?.message ? `: ${json.error.message}` : ''}`);
    return json;
  });
}

// Downloads a file into memory, refusing anything bigger than maxBytes.
async function getBuffer(url, { maxBytes = 64 * 1024 * 1024, timeout = 120000, headers = {} } = {}) {
  return withTimeout(timeout, async (signal) => {
    const res = await fetch(url, { signal, redirect: 'follow', headers: { 'user-agent': UA, ...headers } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const contentType = res.headers.get('content-type') || '';
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared && declared > maxBytes) throw new Error('file too large');

    const chunks = [];
    let total = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('file too large');
      }
      chunks.push(value);
    }
    return { buffer: Buffer.concat(chunks), contentType };
  });
}

module.exports = { UA, getText, getJson, postJson, getBuffer };
