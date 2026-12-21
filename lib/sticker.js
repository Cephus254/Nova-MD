// Builds WhatsApp stickers: a 512x512 WebP with the pack name and author stored
// in an EXIF chunk (that is what WhatsApp shows under the sticker).
const sharp = require('sharp');

const chunk = (tag, data) => {
  const head = Buffer.alloc(8);
  head.write(tag, 0, 'ascii');
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
};

function exifChunk(pack, author) {
  const json = Buffer.from(
    JSON.stringify({
      'sticker-pack-id': 'nova-md',
      'sticker-pack-name': pack,
      'sticker-pack-publisher': author,
      emojis: ['✨'],
    })
  );
  const header = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16,
    0x00, 0x00, 0x00,
  ]);
  const exif = Buffer.concat([header, json]);
  exif.writeUInt32LE(json.length, 14);
  return chunk('EXIF', exif);
}

// Replaces whatever EXIF a WebP had with the given pack and author.
async function setPack(webp, pack, author) {
  if (webp.toString('ascii', 0, 4) !== 'RIFF' || webp.toString('ascii', 8, 12) !== 'WEBP') {
    throw new Error('not a WebP file');
  }
  const chunks = [];
  for (let pos = 12; pos + 8 <= webp.length; ) {
    const tag = webp.toString('ascii', pos, pos + 4);
    const size = webp.readUInt32LE(pos + 4);
    const end = pos + 8 + size + (size % 2);
    chunks.push({ tag, data: webp.subarray(pos + 8, pos + 8 + size) });
    pos = end;
  }

  let vp8x = chunks.find((c) => c.tag === 'VP8X');
  const body = chunks.filter((c) => c.tag !== 'EXIF' && c.tag !== 'VP8X');

  let flags;
  let dims;
  if (vp8x) {
    flags = vp8x.data[0];
    dims = vp8x.data.subarray(4, 10);
  } else {
    const meta = await sharp(webp).metadata();
    flags = meta.hasAlpha ? 0x10 : 0;
    dims = Buffer.alloc(6);
    dims.writeUIntLE(meta.width - 1, 0, 3);
    dims.writeUIntLE(meta.height - 1, 3, 3);
  }
  flags |= 0x08; // "has EXIF"

  const vp8xData = Buffer.alloc(10);
  vp8xData[0] = flags;
  dims.copy(vp8xData, 4);

  const out = [chunk('VP8X', vp8xData), ...body.map((c) => chunk(c.tag, c.data)), exifChunk(pack, author)];
  const payload = Buffer.concat([Buffer.from('WEBP'), ...out]);
  const header = Buffer.alloc(8);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(payload.length, 4);
  return Buffer.concat([header, payload]);
}

// image buffer -> sticker. mode: 'contain' keeps the whole picture, 'cover' crops to a square.
async function fromImage(buffer, { pack, author, mode = 'contain' }) {
  const webp = await sharp(buffer)
    .rotate()
    .resize(512, 512, { fit: mode, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 80 })
    .toBuffer();
  return setPack(webp, pack, author);
}

// sticker -> PNG picture (first frame if animated)
const toPng = (buffer) => sharp(buffer).png().toBuffer();

module.exports = { fromImage, setPack, toPng };
