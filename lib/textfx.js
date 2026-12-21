// Text-effect pictures (neon, fire, ice ...) drawn on the server with `sharp`.
// Nothing is downloaded: the font ships in assets/fonts, so it works offline.
const path = require('path');
const sharp = require('sharp');

const FONT_FILE = path.join(__dirname, '..', 'assets', 'fonts', 'Anton-Regular.ttf');
const PAD = 110;

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Small repeatable "random" so a given text always gets the same decorations.
function rng(seedText) {
  let h = 2166136261;
  for (const c of seedText) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const stopsSvg = (stops) =>
  stops.map(([o, c]) => `<stop offset="${o * 100}%" stop-color="${c}"/>`).join('');

function gradientSvg(w, h, stops, vertical = true) {
  const [x2, y2] = vertical ? [0, 1] : [1, 0];
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs>` +
      `<linearGradient id="g" x1="0" y1="0" x2="${x2}" y2="${y2}">${stopsSvg(stops)}</linearGradient></defs>` +
      `<rect width="100%" height="100%" fill="url(#g)"/></svg>`
  );
}

function radialSvg(w, h, inner, outer) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs>` +
      `<radialGradient id="g" cx="50%" cy="50%" r="75%"><stop offset="0%" stop-color="${inner}"/><stop offset="100%" stop-color="${outer}"/></radialGradient></defs>` +
      `<rect width="100%" height="100%" fill="url(#g)"/></svg>`
  );
}

// Decorations drawn on the background.
function decorSvg(kind, w, h, rand) {
  const parts = [];
  const n = (x) => Math.round(x * 10) / 10;
  if (kind === 'stars' || kind === 'snow' || kind === 'embers' || kind === 'dots') {
    const count = kind === 'dots' ? 260 : 90;
    for (let i = 0; i < count; i++) {
      const x = rand() * w, y = rand() * h;
      const r = kind === 'snow' ? 1.5 + rand() * 4 : kind === 'dots' ? 1 + rand() * 1.5 : 0.8 + rand() * 2.2;
      const color = kind === 'embers' ? ['#ff9a1f', '#ff5a00', '#ffd27a'][Math.floor(rand() * 3)] : kind === 'dots' ? '#b08a4f' : '#ffffff';
      parts.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${color}" opacity="${n(0.25 + rand() * 0.6)}"/>`);
    }
  } else if (kind === 'columns') {
    // falling "code" columns
    for (let x = 12; x < w; x += 22) {
      const len = 4 + Math.floor(rand() * 18);
      const y0 = rand() * h;
      for (let i = 0; i < len; i++) {
        const y = (y0 + i * 20) % h;
        parts.push(`<rect x="${x}" y="${n(y)}" width="9" height="13" rx="2" fill="#19ff6a" opacity="${n(Math.max(0.08, 1 - i / len) * 0.55)}"/>`);
      }
    }
  } else if (kind === 'bolts') {
    for (let b = 0; b < 4; b++) {
      let x = rand() * w, y = 0;
      const pts = [`${n(x)},${n(y)}`];
      while (y < h) {
        y += 30 + rand() * 50;
        x += (rand() - 0.5) * 90;
        pts.push(`${n(x)},${n(y)}`);
      }
      parts.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="#c9b6ff" stroke-width="${n(2 + rand() * 3)}" opacity="0.55" stroke-linejoin="bevel"/>`);
    }
  } else if (kind === 'scan') {
    for (let y = 0; y < h; y += 5) parts.push(`<rect x="0" y="${y}" width="${w}" height="1.5" fill="#000" opacity="0.28"/>`);
  } else if (kind === 'leaves') {
    for (let i = 0; i < 38; i++) {
      const x = rand() * w, y = rand() * h, rot = rand() * 360, s = 14 + rand() * 26;
      parts.push(`<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(s)}" ry="${n(s / 2.4)}" fill="${['#1f8a3a', '#2fbf4f', '#116b2c', '#7bd36a'][Math.floor(rand() * 4)]}" opacity="${n(0.35 + rand() * 0.4)}" transform="rotate(${n(rot)} ${n(x)} ${n(y)})"/>`);
    }
  } else if (kind === 'stripes') {
    for (let x = -h; x < w; x += 46) parts.push(`<polygon points="${x},${h} ${x + 18},${h} ${x + 18 + h},0 ${x + h},0" fill="#ffffff" opacity="0.05"/>`);
  } else if (kind === 'grunge') {
    for (let i = 0; i < 400; i++) {
      parts.push(`<circle cx="${n(rand() * w)}" cy="${n(rand() * h)}" r="${n(0.5 + rand() * 2)}" fill="#000" opacity="${n(0.1 + rand() * 0.25)}"/>`);
    }
  }
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${parts.join('')}</svg>`);
}

// ----------------------------------------------------------------------------
// Styles. fill: colour or [[offset, colour], ...] top-to-bottom gradient.
// glows: blurred copies behind the text. shadow: hard offset copy.
// ----------------------------------------------------------------------------
const STYLES = {
  neon: { bg: ['#0a0014', '#1b0033'], fill: '#ffffff', stroke: ['#ff2bd6', 4], glows: [['#ff2bd6', 14, 2], ['#00e5ff', 40, 2]], decor: 'stars' },
  fire: { bg: ['#120200', '#2a0600'], fill: [[0, '#fff3a0'], [0.45, '#ffb21f'], [1, '#e8210b']], glows: [['#ff6a00', 18, 2], ['#ff2a00', 46, 2]], decor: 'embers' },
  ice: { bg: ['#041a33', '#0a3a66'], fill: [[0, '#ffffff'], [0.5, '#bdefff'], [1, '#4fb7ff']], stroke: ['#e9fbff', 3], glows: [['#7fe4ff', 16, 2], ['#2a8cff', 42, 1]], decor: 'snow' },
  glitch: { bg: ['#0b0b10', '#0b0b10'], fill: '#ffffff', glitch: true, decor: 'scan' },
  hacker: { bg: ['#000a03', '#00140a'], fill: '#2cff7a', glows: [['#16d65b', 12, 2]], decor: 'scan' },
  matrix: { bg: ['#000000', '#001a08'], fill: [[0, '#d9ffe6'], [1, '#19ff6a']], glows: [['#00ff55', 16, 2]], decor: 'columns' },
  metallic: { bg: ['#1c1f26', '#3a3f4b'], fill: [[0, '#ffffff'], [0.45, '#9aa3b2'], [0.5, '#4b5263'], [0.55, '#cfd6e3'], [1, '#e9edf5']], stroke: ['#10131a', 5], shadow: ['#000000', 10, 12, 8] },
  purple: { bg: ['#12002b', '#2a0a5e'], fill: [[0, '#f0d9ff'], [1, '#a64dff']], glows: [['#b24dff', 16, 2], ['#6a1bff', 44, 1]], decor: 'stars' },
  sand: { bg: ['#f1d9a2', '#d9b672'], fill: [[0, '#8a5a24'], [1, '#5c3a14']], shadow: ['#fff1c9', -4, -4, 1], decor: 'dots' },
  snow: { bg: ['#9fd0ff', '#2a6fb8'], fill: '#ffffff', stroke: ['#bfe1ff', 4], shadow: ['#1d4f8a', 6, 8, 5], decor: 'snow' },
  thunder: { bg: ['#07041a', '#1a0f45'], fill: [[0, '#ffffff'], [1, '#ffe44d']], glows: [['#ffe14a', 14, 2], ['#7a4dff', 44, 2]], decor: 'bolts' },
  light: { bg: ['#05060f', '#0e1330'], fill: '#ffffff', glows: [['#fff6b0', 10, 3], ['#ffd84d', 38, 3]], decor: 'stars' },
  devil: { bg: ['#140000', '#3a0000'], fill: [[0, '#ff5a3d'], [1, '#a30000']], stroke: ['#000000', 5], glows: [['#ff1a1a', 30, 2]], decor: 'embers' },
  blackpink: { bg: ['#000000', '#0b0b0b'], fill: '#ff4fa3', stroke: ['#ffffff', 3], glows: [['#ff2f8f', 22, 2]], shadow: ['#ff2f8f', 8, 8, 0.4], decor: 'stripes' },
  arena: { bg: ['#0a1a3d', '#1e4fa8'], fill: [[0, '#ffffff'], [1, '#ffd54a']], stroke: ['#0a1a3d', 5], glows: [['#7aa8ff', 26, 1]], shadow: ['#000000', 8, 10, 6], decor: 'stripes' },
  1917: { bg: ['#2a241b', '#0f0c08'], fill: [[0, '#e9ddc2'], [1, '#b8a67c']], stroke: ['#1a140c', 3], shadow: ['#000000', 5, 6, 4], decor: 'grunge' },
  impressive: { bg: ['#0a0a12', '#171727'], fill: [[0, '#ff4d6d'], [0.25, '#ffb703'], [0.5, '#48e5a0'], [0.75, '#3ab0ff'], [1, '#b05dff']], glows: [['#ffffff', 18, 1]], stroke: ['#ffffff', 2] },
  leaves: { bg: ['#06220f', '#0f5a22'], fill: [[0, '#d9ff8a'], [1, '#2fbf4f']], stroke: ['#06310f', 4], glows: [['#4cff7a', 18, 1]], decor: 'leaves' },
};

const STYLE_NAMES = Object.keys(STYLES);

async function textMask(text, maxWidth) {
  const { data, info } = await sharp({
    text: {
      text: `<span foreground="white">${esc(text)}</span>`,
      font: 'Anton',
      fontfile: FONT_FILE,
      rgba: true,
      dpi: 400,
      width: 1400,
      align: 'center',
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });

  if (info.width > maxWidth) {
    const r = await sharp(data).resize({ width: maxWidth }).png().toBuffer({ resolveWithObject: true });
    return { buf: r.data, w: r.info.width, h: r.info.height };
  }
  return { buf: data, w: info.width, h: info.height };
}

const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 };

// Colour (or gradient) shaped like the text.
async function fillMask(mask, fill) {
  const base = Array.isArray(fill)
    ? gradientSvg(mask.w, mask.h, fill)
    : { create: { width: mask.w, height: mask.h, channels: 4, background: fill } };
  return sharp(base).composite([{ input: mask.buf, blend: 'dest-in' }]).png().toBuffer();
}

// Puts a text-shaped layer on a canvas-sized transparent sheet, optionally shifted.
const place = (buf, dx = 0, dy = 0) =>
  sharp(buf)
    .extend({ top: PAD + dy, bottom: PAD - dy, left: PAD + dx, right: PAD - dx, background: TRANSPARENT })
    .png()
    .toBuffer();

async function render(text, styleName, { transparentBg = false, format = 'png', maxWidth = 1300 } = {}) {
  const style = STYLES[styleName];
  if (!style) throw new Error(`unknown style ${styleName}`);

  const mask = await textMask(text, maxWidth);
  const W = Math.max(mask.w + PAD * 2, 760);
  const H = Math.max(mask.h + PAD * 2, 360);
  const layerW = mask.w + PAD * 2;
  const layerH = mask.h + PAD * 2;
  const extraL = Math.floor((W - layerW) / 2);
  const extraT = Math.floor((H - layerH) / 2);
  const rand = rng(text + styleName);

  const layers = [];
  const add = (input, extra = {}) => layers.push({ input, left: 0, top: 0, ...extra });

  // background
  let bg;
  if (transparentBg) bg = sharp({ create: { width: W, height: H, channels: 4, background: TRANSPARENT } }).png();
  else {
    const [c1, c2] = style.bg;
    bg = sharp(radialSvg(W, H, c2, c1)).png();
  }
  if (!transparentBg && style.decor) add(decorSvg(style.decor, W, H, rand));

  // The sheet the text layers sit on is the same size as the canvas; center it.
  const centered = async (buf, dx = 0, dy = 0) => {
    const p = await place(buf, dx, dy);
    return sharp(p)
      .extend({
        top: extraT,
        bottom: H - layerH - extraT,
        left: extraL,
        right: W - layerW - extraL,
        background: TRANSPARENT,
      })
      .png()
      .toBuffer();
  };

  // glows
  for (const [color, sigma, times] of style.glows || []) {
    const colored = await fillMask(mask, color);
    const blurred = await sharp(await centered(colored)).blur(sigma).png().toBuffer();
    for (let i = 0; i < times; i++) add(blurred);
  }

  // hard shadow
  if (style.shadow) {
    const [color, dx, dy, blur] = style.shadow;
    const colored = await fillMask(mask, color);
    let s = sharp(await centered(colored, dx, dy));
    if (blur >= 1) s = s.blur(blur);
    add(await s.png().toBuffer());
  }

  // outline: draw the colored text shifted around a ring, then the fill on top
  if (style.stroke) {
    const [color, px] = style.stroke;
    const colored = await fillMask(mask, color);
    const steps = 12;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      add(await centered(colored, Math.round(Math.cos(a) * px), Math.round(Math.sin(a) * px)));
    }
  }

  // glitch: cyan and magenta copies pushed apart, white text on top
  if (style.glitch) {
    add(await centered(await fillMask(mask, '#00f0ff'), -9, 0));
    add(await centered(await fillMask(mask, '#ff2bd6'), 9, 0));
  }

  add(await centered(await fillMask(mask, style.fill)));

  const out = bg.composite(layers);
  if (format === 'jpeg') return out.flatten({ background: '#000000' }).jpeg({ quality: 90 }).toBuffer();
  if (format === 'webp') return out.webp({ quality: 85 }).toBuffer();
  return out.png().toBuffer();
}

// Square colourful text for stickers (transparent background).
async function renderSticker(text, color, size = 512) {
  const mask = await textMask(text, 1000);
  const fill = await fillMask(mask, color);
  const outline = await fillMask(mask, '#000000');
  const ring = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ring.push({ input: await place(outline, Math.round(Math.cos(a) * 5), Math.round(Math.sin(a) * 5)), left: 0, top: 0 });
  }
  const W = mask.w + PAD * 2, H = mask.h + PAD * 2;
  const sheet = await sharp({ create: { width: W, height: H, channels: 4, background: TRANSPARENT } })
    .composite([...ring, { input: await place(fill), left: 0, top: 0 }])
    .png()
    .toBuffer();
  return sharp(sheet).trim().resize(size, size, { fit: 'contain', background: TRANSPARENT }).png().toBuffer();
}

module.exports = { render, renderSticker, STYLE_NAMES, STYLES };
