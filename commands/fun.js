const { pick } = require('../lib/utils');

const JOKES = [
  'Why do programmers prefer dark mode? Because light attracts bugs.',
  'I told my computer I needed a break. Now it won\'t stop sending me Kit-Kat ads.',
  'Why did the developer go broke? He used up all his cache.',
  'There are 10 kinds of people: those who understand binary and those who don\'t.',
  'A SQL query walks into a bar, walks up to two tables and asks: "Can I join you?"',
];

const QUOTES = [
  'The best way to predict the future is to create it. - Peter Drucker',
  'Whether you think you can or you think you can\'t, you\'re right. - Henry Ford',
  'It always seems impossible until it\'s done. - Nelson Mandela',
  'Well done is better than well said. - Benjamin Franklin',
  'Small steps every day add up to big results.',
];

const EIGHT_BALL = [
  'Yes, definitely.',
  'It is certain.',
  'Most likely.',
  'Ask again later.',
  'Cannot predict now.',
  'Don\'t count on it.',
  'My sources say no.',
  'Very doubtful.',
];

module.exports = [
  {
    name: 'joke',
    category: 'Fun',
    desc: 'Random joke',
    async run({ reply }) {
      await reply(`😂 ${pick(JOKES)}`);
    },
  },
  {
    name: 'quote',
    category: 'Fun',
    desc: 'Random quote',
    async run({ reply }) {
      await reply(`💭 ${pick(QUOTES)}`);
    },
  },
  {
    name: '8ball',
    category: 'Fun',
    desc: 'Ask the magic 8-ball',
    async run({ args, reply }) {
      if (!args.length) return reply('Ask a question, e.g. 8ball will I pass my exam?');
      await reply(`🎱 ${pick(EIGHT_BALL)}`);
    },
  },
  {
    name: 'flip',
    aliases: ['coin'],
    category: 'Fun',
    desc: 'Flip a coin',
    async run({ reply }) {
      await reply(`🪙 ${Math.random() < 0.5 ? 'Heads' : 'Tails'}`);
    },
  },
  {
    name: 'dice',
    aliases: ['roll'],
    category: 'Fun',
    desc: 'Roll a dice',
    async run({ reply }) {
      await reply(`🎲 You rolled a *${1 + Math.floor(Math.random() * 6)}*`);
    },
  },
];
