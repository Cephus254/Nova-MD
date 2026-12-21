// Anti-delete, .vv and .vv2 exactly as in Lucky MD (see lucky/commands). Used when ENGINE is "lucky"
// in set.js (default). Set ENGINE=nova to use Nova's own versions instead.
const antidelete = require('../lucky/commands/antidelete');
const vv = require('../lucky/commands/viewonce');
const vv2 = require('../lucky/commands/viewonce2');

module.exports = [
  {
    name: 'antidelete',
    engine: 'lucky',
    category: 'Owner',
    desc: 'Send deleted messages to your chat (antidelete on | off)',
    owner: true,
    async run({ sock, from, m, args }) {
      await antidelete.handleAntideleteCommand(sock, from, m, (args || []).join(' ').trim().toLowerCase());
    },
  },
  {
    name: 'vv',
    aliases: [...new Set(['viewonce', ...vv.aliases])].filter((a) => a !== 'vv'),
    engine: 'lucky',
    category: 'Utility',
    desc: 'Reveal a view-once message (reply to it)',
    owner: true,
    async run({ sock, m, args }) {
      await vv.execute(sock, m, args);
    },
  },
  {
    name: 'vv2',
    aliases: vv2.aliases,
    engine: 'lucky',
    category: 'Utility',
    desc: 'Reveal a view-once message silently to your own chat (reply to it)',
    owner: true,
    async run({ sock, m, args }) {
      await vv2.execute(sock, m, args);
    },
  },
];
