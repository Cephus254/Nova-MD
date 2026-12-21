const fs = require('fs');
const path = require('path');
const store = require('../lib/store');
const { SESSION_DIR } = require('../lib/session');

module.exports = [
  {
    name: 'mode',
    category: 'Owner',
    desc: 'Switch between public and private mode',
    owner: true,
    async run({ args, reply }) {
      const choice = (args[0] || '').toLowerCase();
      if (!['public', 'private'].includes(choice)) return reply('Usage: mode public | private');
      store.setMode(choice);
      await reply(`🌐 Mode set to *${choice}*.`);
    },
  },
  {
    name: 'antidelete',
    engine: 'nova',
    category: 'Owner',
    desc: 'Deleted messages and statuses go to your chat: antidelete on | off | status | test | notices on|off',
    owner: true,
    async run({ sock, args, reply, prefix }) {
      const antidelete = require('../lib/antidelete');
      const choice = (args[0] || '').toLowerCase();

      if (choice === 'test') {
        try {
          await antidelete.sendTest(sock);
          return reply(`✅ Test report sent to +${antidelete.status().owner}.\nOpen that chat. If the bot runs on your own number, it is your *"Message yourself"* chat.`);
        } catch (e) {
          return reply(`❌ Could not send the test report: ${e.message}`);
        }
      }
      if (choice === 'status') {
        const s = antidelete.status();
        const ago = s.lastDelete ? `${Math.round((Date.now() - s.lastDelete) / 60000)} min ago` : 'none yet';
        return reply(
          `🗑️ *Anti-delete status*\n\n` +
            `Switch: ${s.enabled ? '✅ on' : '❌ off'}\n` +
            `📬 Reports go to: +${s.owner}\n   (your "Message yourself" chat if the bot runs on your own number)\n` +
            `💾 Messages saved now: ${s.saved} (${s.mediaFiles} with media)\n` +
            `🔎 Deletes noticed: ${s.seen + s.unseen} (last: ${ago})\n` +
            `   ♻️ restored: ${s.reported}\n   ⚠️ not saved: ${s.unseen}\n   ❌ failed to send: ${s.failed}\n` +
            `🔔 "Not saved" notices: ${s.notices ? 'on' : 'off'}\n` +
            (s.lastError ? `\nLast error: ${s.lastError}\n` : '') +
            `\nTip: ${prefix}antidelete test sends a sample report.`
        );
      }
      if (choice === 'notices') {
        const v = (args[1] || '').toLowerCase();
        if (!['on', 'off'].includes(v)) return reply(`Usage: ${prefix}antidelete notices on | off`);
        store.setSetting('antideleteNotices', v === 'on');
        return reply(`🔔 "Not saved" notices are now *${v}*.`);
      }
      if (!['on', 'off'].includes(choice)) {
        return reply(
          `Usage: ${prefix}antidelete on | off | status | test\nCurrently: *${antidelete.enabled() ? 'on' : 'off'}*\n\n` +
            `Deleted messages are sent to +${antidelete.status().owner} (your "Message yourself" chat if the bot runs on your own number).`
        );
      }
      store.setSetting('antidelete', choice === 'on');
      await reply(`🗑️ Anti-delete is now *${choice}*.\nReports go to +${antidelete.status().owner}.`);
    },
  },
  {
    name: 'restart',
    category: 'Owner',
    desc: 'Restart the bot',
    owner: true,
    async run({ reply }) {
      await reply('🔄 Restarting...');
      // The panel restarts the process automatically after it exits.
      setTimeout(() => process.exit(0), 1000);
    },
  },
  {
    name: 'getsession',
    category: 'Owner',
    desc: 'Send yourself a SESSION_ID for other hosts',
    owner: true,
    async run({ sock, reply }) {
      const credsPath = path.join(SESSION_DIR, 'creds.json');
      if (!fs.existsSync(credsPath)) return reply('No session file found.');
      const id = 'NOVA~' + Buffer.from(fs.readFileSync(credsPath)).toString('base64');
      // Always send to the bot's own chat, never to a group.
      const self = sock.user.id.split(':')[0] + '@s.whatsapp.net';
      await sock.sendMessage(self, { text: id });
      await sock.sendMessage(self, {
        text: '⚠️ The message above is your login. Anyone who has it controls this WhatsApp account. Never share it.',
      });
      await reply('📩 Session ID sent to the bot\'s own chat.');
    },
  },
];
