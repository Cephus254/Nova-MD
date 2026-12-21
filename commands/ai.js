const config = require('../set');
const { fetchAnswer, fetchDirect } = require('../lib/resolve');
const { getContextInfo } = require('../lib/utils');

const quotedText = (m) => {
  const q = getContextInfo(m.message)?.quotedMessage;
  return q?.conversation || q?.extendedTextMessage?.text || '';
};

const chunks = (text, size = 3500) => {
  const out = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
};

async function image(ctx, label) {
  const { sock, from, m, args, reply, prefix, commandName } = ctx;
  const prompt = args.join(' ').trim() || quotedText(m);
  if (!prompt) return reply(`🎨 Usage: ${prefix}${commandName} <describe the picture>\nExample: ${prefix}${commandName} a lion wearing sunglasses`);
  if (prompt.length > 400) return reply('Keep the description under 400 characters.');

  await sock.sendMessage(from, { react: { text: '🎨', key: m.key } }).catch(() => {});
  try {
    const r = await fetchDirect('aiImage', prompt, {}, { maxBytes: 12 * 1024 * 1024 });
    await sock.sendMessage(from, { image: r.buffer, caption: `🎨 *${label}*\n📝 ${prompt}\n\n_${config.FOOTER}_` }, { quoted: m });
  } catch (e) {
    console.error('[ai-image]', e.message);
    await reply('❌ The picture generator is busy or down. Try again in a minute.');
  }
}

module.exports = [
  {
    name: 'ai',
    aliases: ['ask', 'gpt', 'chat'],
    category: 'AI',
    desc: 'Ask the AI a question',
    async run({ sock, from, m, args, reply, prefix }) {
      const q = args.join(' ').trim() || quotedText(m);
      if (!q) return reply(`🤖 Usage: ${prefix}ai <your question>\nExample: ${prefix}ai explain what a router does`);
      if (q.length > 1500) return reply('Please keep your question under 1500 characters.');

      await sock.sendMessage(from, { react: { text: '🤖', key: m.key } }).catch(() => {});
      try {
        const r = await fetchAnswer('aiText', q);
        const parts = chunks(r.text);
        for (const [i, part] of parts.entries()) await sock.sendMessage(from, { text: part }, { quoted: i === 0 ? m : undefined });
      } catch (e) {
        console.error('[ai]', e.message);
        await reply('❌ The AI service is busy or down right now. Try again in a minute.');
      }
    },
  },
  { name: 'imagine', aliases: ['image', 'img'], category: 'AI', desc: 'Make a picture from a description', run: (c) => image({ ...c, commandName: 'imagine' }, 'AI picture') },
  { name: 'gptimage', aliases: ['aiimage', 'draw'], category: 'AI', desc: 'Make an AI picture (alternative)', run: (c) => image({ ...c, commandName: 'gptimage' }, 'AI picture') },
];
