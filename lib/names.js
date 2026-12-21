// Remembers display names (WhatsApp "push names") so reports can say "Mary" instead of a bare number.
const map = new Map();
const key = (j) => String(j || '').split('@')[0].split(':')[0];
module.exports = {
  remember(m) {
    const n = m?.pushName;
    if (!n) return;
    for (const j of [m.key?.participant, m.key?.remoteJid, m.key?.participantAlt, m.key?.remoteJidAlt, m.participant]) {
      if (j && !String(j).endsWith('@g.us') && j !== 'status@broadcast' && !m.key?.fromMe) map.set(key(j), n);
    }
    if (map.size > 5000) map.delete(map.keys().next().value);
  },
  get(j) {
    return map.get(key(j)) || '';
  },
};
