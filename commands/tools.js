module.exports = [
  {
    name: 'calc',
    aliases: ['calculate'],
    category: 'Utility',
    desc: 'Calculator, e.g. calc 12*(3+4)',
    async run({ args, reply }) {
      const expr = args.join(' ').trim();
      if (!expr) return reply('Usage: calc 12*(3+4)');
      // Whitelist: digits, spaces and basic operators only, so nothing else can run.
      if (!/^[\d+\-*/().%\s^]+$/.test(expr)) return reply('Only numbers and + - * / % ^ ( ) are allowed.');
      try {
        const result = Function(`"use strict"; return (${expr.replace(/\^/g, '**')})`)();
        if (typeof result !== 'number' || !Number.isFinite(result)) return reply('That does not compute.');
        await reply(`🧮 ${expr} = *${result}*`);
      } catch {
        await reply('Could not read that expression.');
      }
    },
  },
  {
    name: 'time',
    aliases: ['date'],
    category: 'Utility',
    desc: 'Current server time',
    async run({ reply }) {
      await reply(`🕒 ${new Date().toUTCString()}`);
    },
  },
  {
    name: 'say',
    aliases: ['echo'],
    category: 'Utility',
    desc: 'Make the bot repeat text',
    async run({ args, reply }) {
      if (!args.length) return reply('Usage: say <text>');
      await reply(args.join(' '));
    },
  },
  {
    name: 'id',
    aliases: ['jid'],
    category: 'Utility',
    desc: 'Show this chat\'s ID',
    async run({ from, sender, reply }) {
      await reply(`Chat: ${from}\nYou: ${sender}`);
    },
  },
];
