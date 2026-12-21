// Auto view / auto react for statuses. Handled one at a time with a short pause,
// because WhatsApp refuses requests that come too fast ("rate-overlimit").
const { jidNormalizedUser } = require('@whiskeysockets/baileys');
const config = require('../set');
const settings = require('./settings');
const { sleep, pick } = require('./utils');

let queue = Promise.resolve();

const viewOn = () => settings.flag('autostatus', config.AUTO_VIEW_STATUS);
const reactOn = () => settings.flag('autostatusReact', false);
const emoji = () => settings.flag('autostatusEmoji', '') || pick(['💚', '❤️', '🔥', '😍', '👏', '💯']);

async function react(sock, key) {
  const poster = key.participant || key.remoteJid;
  const me = jidNormalizedUser(sock.user.id);
  await sock.relayMessage(
    'status@broadcast',
    {
      reactionMessage: {
        key: { remoteJid: 'status@broadcast', id: key.id, participant: poster, fromMe: false },
        text: emoji(),
      },
    },
    { messageId: key.id, statusJidList: [poster, me] }
  );
}

async function handle(sock, key) {
  await sleep(1000);
  try {
    await sock.readMessages([key]);
  } catch (e) {
    if (!/rate-overlimit/i.test(e.message)) throw e;
    await sleep(2500);
    await sock.readMessages([key]);
  }
  if (reactOn()) await react(sock, key);
}

// Called for every status that arrives.
function onStatus(sock, m) {
  if (!viewOn() || m.key.fromMe) return;
  queue = queue.then(() => handle(sock, m.key)).catch((e) => console.error('[autostatus]', e.message));
}

module.exports = { onStatus };
