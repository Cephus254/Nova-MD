const config = require('../set');
const { getJson, getBuffer } = require('../lib/http');
const providers = require('../lib/providers');
const { fill } = require('../lib/resolve');
const { pick, num, sleep, getTargets } = require('../lib/utils');

const COMPLIMENTS = [
  'You light up every chat you walk into.',
  'Your ideas are way ahead of everyone else\'s.',
  'You have the energy of a person who finishes what they start.',
  'Honestly, the group is better with you in it.',
  'You make hard things look easy.',
  'Your laugh is probably the best part of any day.',
  'You are the kind of friend people brag about having.',
  'Smart, funny and kind. Rare combination.',
];

const FLIRTS = [
  'Are you Wi-Fi? Because I am feeling a strong connection.',
  'Do you have a map? I keep getting lost in your messages.',
  'Is your name Google? Because you have everything I have been searching for.',
  'If you were a sticker, I would use you in every chat.',
  'Are you a charger? Because my battery goes up when you show up.',
  'Do you believe in love at first text?',
];

// Friendly roasts: playful, nothing about looks, family, race, religion or health.
const ROASTS = [
  'You type "brb" and come back three days later.',
  'You have 4,000 unread messages and still say "I\'m always on my phone".',
  'You say "I\'ll be there in 5 minutes" while still in bed.',
  'Your phone battery is at 1% and you are still choosing a song.',
  'You open the fridge every 10 minutes like new food will appear.',
  'You are the reason the group chat has a mute button.',
  'You reply "lol" to everything, even bad news.',
  'You screenshot things you will never look at again.',
];

const FACTS = [
  'Honey never spoils. Edible honey has been found in ancient Egyptian tombs.',
  'Octopuses have three hearts and blue blood.',
  'Bananas are berries, but strawberries are not.',
  'A day on Venus is longer than its year.',
  'Kenya\'s Lake Turkana is the largest permanent desert lake in the world.',
  'The first computer bug was a real moth stuck in a machine in 1947.',
  'Wombat droppings are cube-shaped.',
  'Sharks are older than trees.',
];

const RIDDLES = [
  ['What has keys but cannot open locks?', 'A keyboard'],
  ['What gets wetter the more it dries?', 'A towel'],
  ['What has a head and a tail but no body?', 'A coin'],
  ['The more you take, the more you leave behind. What am I?', 'Footsteps'],
  ['What can travel around the world while staying in a corner?', 'A stamp'],
];

const mention = (jid) => `@${num(jid)}`;

module.exports = [
  {
    name: 'compliment',
    category: 'Fun',
    desc: 'Compliment someone (mention or reply)',
    async run({ sock, from, m, sender }) {
      const target = getTargets(m.message)[0] || sender;
      await sock.sendMessage(from, { text: `💐 ${mention(target)}, ${pick(COMPLIMENTS)}`, mentions: [target] }, { quoted: m });
    },
  },
  {
    name: 'flirt',
    category: 'Fun',
    desc: 'A cheesy pick-up line',
    async run({ sock, from, m, sender }) {
      const target = getTargets(m.message)[0];
      await sock.sendMessage(from, { text: `😏 ${target ? `${mention(target)}, ` : ''}${pick(FLIRTS)}`, mentions: target ? [target] : [] }, { quoted: m });
    },
  },
  {
    name: 'insult',
    aliases: ['roast'],
    category: 'Fun',
    desc: 'A friendly roast (mention or reply)',
    async run({ sock, from, m, sender }) {
      const target = getTargets(m.message)[0] || sender;
      await sock.sendMessage(from, { text: `🔥 ${mention(target)}, ${pick(ROASTS)}\n\n_(just joking, love you)_`, mentions: [target] }, { quoted: m });
    },
  },
  {
    name: 'ship',
    category: 'Fun',
    desc: 'Love meter for two people: ship @a @b',
    group: true,
    async run({ sock, from, m, sender, metadata }) {
      const t = getTargets(m.message);
      const members = metadata.participants.map((p) => p.id);
      const a = t[0] || sender;
      let b = t[1];
      if (!b) {
        const others = members.filter((x) => num(x) !== num(a));
        b = pick(others);
      }
      // Same pair always gives the same score.
      const seed = [num(a), num(b)].sort().join('');
      let h = 0;
      for (const c of seed) h = (h * 31 + c.charCodeAt(0)) % 101;
      const bar = '█'.repeat(Math.round(h / 10)) + '░'.repeat(10 - Math.round(h / 10));
      const verdict = h > 85 ? 'Soulmates! 💍' : h > 65 ? 'Looking good 😍' : h > 40 ? 'Could work 🙂' : h > 20 ? 'Just friends 🤝' : 'Not today 😅';
      await sock.sendMessage(
        from,
        { text: `💘 *SHIP*\n\n${mention(a)} ❤️ ${mention(b)}\n\n[${bar}] *${h}%*\n${verdict}`, mentions: [a, b] },
        { quoted: m }
      );
    },
  },
  {
    name: 'rate',
    category: 'Fun',
    desc: 'Rate anything: rate my cooking',
    async run({ m, args, reply }) {
      const what = args.join(' ').trim() || 'you';
      let h = 0;
      for (const c of what.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) % 101;
      await reply(`⭐ I rate *${what}* a *${h}/100*`);
    },
  },
  {
    name: 'hacklove',
    aliases: ['hack'],
    category: 'Fun',
    desc: 'Fake "hacking" animation (a joke, nothing is hacked)',
    async run({ sock, from, m, sender }) {
      const target = getTargets(m.message)[0] || sender;
      const steps = [
        '💻 *Starting...*',
        '💻 Connecting to the mainframe... 12%',
        '💻 Bypassing firewall... 34%',
        '💻 Downloading feelings... 58%',
        '💻 Decrypting heart... 81%',
        '💻 Almost there... 97%',
        `❤️ *Done!* ${mention(target)} secretly likes pizza.\n\n_(this is a joke, nothing was hacked)_`,
      ];
      const sent = await sock.sendMessage(from, { text: steps[0], mentions: [target] }, { quoted: m });
      for (const s of steps.slice(1)) {
        await sleep(1200);
        await sock.sendMessage(from, { text: s, edit: sent.key, mentions: [target] }).catch(() => {});
      }
    },
  },
  {
    name: 'fact',
    category: 'Fun',
    desc: 'A random fun fact',
    async run({ reply }) {
      await reply(`🧠 *Did you know?*\n\n${pick(FACTS)}`);
    },
  },
  {
    name: 'riddle',
    category: 'Fun',
    desc: 'A riddle (answer follows after 20 seconds)',
    async run({ sock, from, m, reply }) {
      const [q, a] = pick(RIDDLES);
      await reply(`🧩 *Riddle*\n\n${q}\n\n_Answer in 20 seconds..._`);
      setTimeout(() => sock.sendMessage(from, { text: `✅ *Answer:* ${a}` }, { quoted: m }).catch(() => {}), 20000);
    },
  },
  {
    name: 'rps',
    category: 'Fun',
    desc: 'Rock paper scissors: rps rock',
    async run({ args, reply, prefix }) {
      const opts = ['rock', 'paper', 'scissors'];
      const me = (args[0] || '').toLowerCase();
      if (!opts.includes(me)) return reply(`✊ Usage: ${prefix}rps rock | paper | scissors`);
      const bot = pick(opts);
      const win = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
      const result = me === bot ? "It's a draw 🤝" : win[me] === bot ? 'You win 🎉' : 'I win 😎';
      await reply(`You: ${me}\nMe: ${bot}\n\n${result}`);
    },
  },
  {
    name: 'slot',
    aliases: ['slots'],
    category: 'Fun',
    desc: 'Spin the slot machine',
    async run({ reply }) {
      const s = ['🍒', '🍋', '🍇', '🔔', '⭐', '7️⃣'];
      const r = [pick(s), pick(s), pick(s)];
      const result = r[0] === r[1] && r[1] === r[2] ? '🎉 JACKPOT!' : r[0] === r[1] || r[1] === r[2] || r[0] === r[2] ? '🙂 Two match, nice!' : '😅 No luck. Spin again!';
      await reply(`🎰 [ ${r.join(' | ')} ]\n\n${result}`);
    },
  },
  {
    name: 'meme',
    category: 'Fun',
    desc: 'A random meme',
    async run(ctx) {
      await sendMeme(ctx, '');
    },
  },
  {
    name: 'memesearch',
    aliases: ['memefrom'],
    category: 'Fun',
    desc: 'Meme from a subreddit: memesearch dankmemes',
    async run(ctx) {
      const sub = (ctx.args[0] || '').replace(/^r\//, '');
      if (!/^\w{2,30}$/.test(sub)) return ctx.reply(`😂 Usage: ${ctx.prefix}memesearch <subreddit>\nExample: ${ctx.prefix}memesearch wholesomememes`);
      await sendMeme(ctx, sub);
    },
  },
];

async function sendMeme({ sock, from, m, reply }, sub) {
  try {
    let meme;
    for (const p of providers.meme) {
      try {
        const j = await getJson(fill(p.url, sub).replace(/\/$/, ''), { timeout: 12000 });
        if (j.url && !j.nsfw) {
          meme = j;
          break;
        }
      } catch {
        /* try next */
      }
    }
    if (!meme) throw new Error('no meme');
    const { buffer } = await getBuffer(meme.url, { maxBytes: 8 * 1024 * 1024, timeout: 30000 });
    await sock.sendMessage(from, { image: buffer, caption: `😂 *${meme.title || 'Meme'}*\n${meme.subreddit ? `r/${meme.subreddit}\n` : ''}\n_${config.FOOTER}_` }, { quoted: m });
  } catch (e) {
    console.error('[meme]', e.message);
    await reply('❌ Could not fetch a meme right now. Try again.');
  }
}
