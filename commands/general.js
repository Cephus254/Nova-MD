const fs = require('fs');
const path = require('path');
const config = require('../set');
const store = require('../lib/store');
const settings = require('../lib/settings');
const { runtime } = require('../lib/utils');

const MENU_IMAGE = path.join(__dirname, '..', 'data', 'menu.jpg');
const READ_MORE = '‎'.repeat(4001); // WhatsApp folds everything after this behind "Read more"

const ICONS = {
  General: '🧭',
  AI: '🤖',
  Admin: '🛡️',
  Owner: '👑',
  Media: '🎞️',
  Fun: '🎭',
  Utility: '🔧',
  Anime: '👾',
  Textmaker: '🖋️',
};
const ORDER = Object.keys(ICONS);
const NUMBERS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];

// Small-caps lettering for headings.
const SMALL = { a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ꜰ', g: 'ɢ', h: 'ʜ', i: 'ɪ', j: 'ᴊ', k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ʀ', s: 'ꜱ', t: 'ᴛ', u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ' };
const small = (s) => [...String(s).toLowerCase()].map((c) => SMALL[c] || c).join('');

// Everything about "now" is shown in the owner's time zone (Nairobi by default).
function clock() {
  const tz = config.TIMEZONE;
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hour12: false }).format(now)) % 24;
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
  const date = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).format(now);
  const greeting = hour < 5 ? 'Good night 🌙' : hour < 12 ? 'Good morning ☀️' : hour < 17 ? 'Good afternoon 🌤️' : hour < 21 ? 'Good evening 🌆' : 'Good night 🌙';
  return { time, date, greeting };
}

const mb = (bytes) => `${Math.round(bytes / 1024 / 1024)} MB`;

// Groups the command list into ordered categories: [[name, [commands...]], ...]
function categories(list) {
  const cats = {};
  for (const c of list) (cats[c.category] ||= []).push(c);
  const names = [...ORDER.filter((k) => cats[k]), ...Object.keys(cats).filter((k) => !ORDER.includes(k))];
  return names.map((n) => [n, [...new Set(cats[n].map((c) => c.name))].sort()]);
}

function categoryBlock(name, names, prefix) {
  let t = `┏━━━〔 ${ICONS[name] || '📌'} *${small(name)}* · ${names.length} 〕━━━┓\n`;
  for (const n of names) t += `┃ ✦ ${prefix}${n}\n`;
  t += '┗━━━━━━━━━━━━━━━━━━━━┛\n';
  return t;
}

function header({ prefix, pushName, cats, total }) {
  const { time, date, greeting } = clock();
  const mode = store.getMode(config.MODE);
  let t = '╔═══════════════════╗\n';
  t += `   ✦ *${settings.botName().toUpperCase()}* ✦\n`;
  t += `   _${small('smart whatsapp assistant')}_\n`;
  t += '╚═══════════════════╝\n';
  t += `\n👋 ${greeting}, *${pushName || 'friend'}*!\n\n`;
  t += `┏━━━〔 🤖 *${small('bot info')}* 〕━━━┓\n`;
  t += `┃ 👑 ${small('owner')}     : ${config.OWNER_NAME}\n`;
  t += `┃ 🌍 ${small('country')}   : ${config.COUNTRY} ${config.COUNTRY_FLAG}\n`;
  t += `┃ 🕒 ${small('time')}      : ${time} EAT\n`;
  t += `┃ 📅 ${small('date')}      : ${date}\n`;
  t += `┃ ⚡ ${small('prefix')}    : [ ${prefix} ]\n`;
  t += `┃ 🌐 ${small('mode')}      : ${mode}\n`;
  t += `┃ ⏱️ ${small('uptime')}    : ${runtime(process.uptime())}\n`;
  t += `┃ 🧠 ${small('memory')}    : ${mb(process.memoryUsage().rss)}\n`;
  t += `┃ 📦 ${small('commands')}  : ${total}\n`;
  t += '┗━━━━━━━━━━━━━━━━━━━━┛\n\n';
  t += `┏━━━〔 📚 *${small('categories')}* 〕━━━┓\n`;
  cats.forEach(([name, names], i) => {
    t += `┃ ${NUMBERS[i] || '▪️'} ${ICONS[name] || '📌'} ${name} · ${names.length}\n`;
  });
  t += '┗━━━━━━━━━━━━━━━━━━━━┛\n\n';
  t += `💡 *${prefix}menu 5* ${small('opens one category')}\n`;
  t += `💡 *${prefix}menu song* ${small('explains a command')}\n`;
  return t;
}

module.exports = [
  {
    name: 'menu',
    aliases: ['help', 'commands', 'allmenu', 'fullmenu'],
    category: 'General',
    desc: 'Show the menu: menu | menu <number or category> | menu <command>',
    async run({ sock, from, m, prefix, pushName, args, reply }) {
      const { list, commands } = require('../lib/loader'); // lazy: avoids a circular require
      const cats = categories(list);
      const ask = (args[0] || '').toLowerCase().replace(prefix, '');

      if (ask) {
        // .menu 3  or  .menu media  -> one category
        const byNumber = /^\d+$/.test(ask) ? cats[Number(ask) - 1] : null;
        const byName = cats.find(([n]) => n.toLowerCase() === ask);
        const chosen = byNumber || byName;
        if (chosen) {
          const text =
            `${categoryBlock(chosen[0], chosen[1], prefix)}\n` +
            `💡 ${small('type')} *${prefix}menu <command>* ${small('for help')}\n_${config.FOOTER}_`;
          return sock.sendMessage(from, { text }, { quoted: m });
        }
        // .menu song -> help for one command
        const c = commands.get(ask);
        if (!c) return reply(`❌ I do not have a command or category called "${ask}".`);
        const al = (c.aliases || []).map((a) => prefix + a).join(', ');
        return reply(
          `ℹ️ *${prefix}${c.name}*\n${c.desc || ''}\n` +
            (al ? `\nAlso: ${al}` : '') +
            `\nCategory: ${c.category}` +
            (c.owner ? '\n👑 Owner only' : c.admin ? '\n🛡️ Group admins only' : '')
        );
      }

      const head = header({ prefix, pushName, cats, total: list.length });
      const body = cats.map(([n, names]) => categoryBlock(n, names, prefix)).join('\n') + `\n_${config.FOOTER}_`;

      // A picture caption is limited to about 1000 characters, so with a menu picture the header goes
      // in the caption and the full list follows as a normal message.
      if (fs.existsSync(MENU_IMAGE)) {
        try {
          await sock.sendMessage(from, { image: fs.readFileSync(MENU_IMAGE), caption: head.slice(0, 1000) }, { quoted: m });
          return await sock.sendMessage(from, { text: body });
        } catch {
          /* fall back to plain text */
        }
      }
      await sock.sendMessage(from, { text: `${head}${READ_MORE}\n${body}` }, { quoted: m });
    },
  },
  {
    name: 'ping',
    aliases: ['speed'],
    category: 'General',
    desc: 'Check response speed',
    async run({ sock, from, m }) {
      const start = Date.now();
      const sent = await sock.sendMessage(from, { text: '🏓 Pinging...' }, { quoted: m });
      const ms = Date.now() - start;
      await sock.sendMessage(from, { text: `🏓 *Pong!* ${ms}ms`, edit: sent.key });
    },
  },
  {
    name: 'alive',
    category: 'General',
    desc: 'Check that the bot is online',
    async run({ reply }) {
      await reply(`✅ *${settings.botName()}* is alive and running.\n🌍 ${config.COUNTRY} ${config.COUNTRY_FLAG}\n⏱️ Uptime: ${runtime(process.uptime())}`);
    },
  },
  {
    name: 'runtime',
    aliases: ['uptime'],
    category: 'General',
    desc: 'How long the bot has been running',
    async run({ reply }) {
      await reply(`⏱️ Running for ${runtime(process.uptime())}`);
    },
  },
  {
    name: 'owner',
    category: 'General',
    desc: 'Show the owner contact',
    async run({ sock, from, m }) {
      const number = config.OWNER_NUMBER[0];
      const vcard =
        'BEGIN:VCARD\nVERSION:3.0\n' +
        `FN:${config.OWNER_NAME}\n` +
        `TEL;type=CELL;type=VOICE;waid=${number}:+${number}\n` +
        'END:VCARD';
      await sock.sendMessage(from, { contacts: { displayName: config.OWNER_NAME, contacts: [{ vcard }] } }, { quoted: m });
    },
  },
];
