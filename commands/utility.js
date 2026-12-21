const config = require('../set');
const store = require('../lib/store');
const { getJson } = require('../lib/http');
const { fetchDirect } = require('../lib/resolve');
const { getContextInfo } = require('../lib/utils');

const WEATHER = {
  0: 'Clear sky ☀️', 1: 'Mostly clear 🌤️', 2: 'Partly cloudy ⛅', 3: 'Overcast ☁️', 45: 'Fog 🌫️', 48: 'Fog 🌫️',
  51: 'Light drizzle 🌦️', 53: 'Drizzle 🌦️', 55: 'Heavy drizzle 🌧️', 61: 'Light rain 🌧️', 63: 'Rain 🌧️', 65: 'Heavy rain 🌧️',
  71: 'Light snow 🌨️', 73: 'Snow 🌨️', 75: 'Heavy snow ❄️', 80: 'Rain showers 🌦️', 81: 'Rain showers 🌧️', 82: 'Violent showers ⛈️',
  95: 'Thunderstorm ⛈️', 96: 'Thunderstorm with hail ⛈️', 99: 'Thunderstorm with hail ⛈️',
};

const LANGS = {
  english: 'en', swahili: 'sw', french: 'fr', spanish: 'es', german: 'de', arabic: 'ar', portuguese: 'pt', hindi: 'hi',
  chinese: 'zh', japanese: 'ja', korean: 'ko', russian: 'ru', italian: 'it', turkish: 'tr', luganda: 'lg', zulu: 'zu',
  somali: 'so', amharic: 'am', yoruba: 'yo', igbo: 'ig', hausa: 'ha', indonesian: 'id', dutch: 'nl',
};

const BIBLE_BOOKS = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel', '1 Kings',
  '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs', 'Ecclesiastes',
  'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah',
  'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi', 'Matthew', 'Mark', 'Luke', 'John', 'Acts',
  'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians', 'Philippians', 'Colossians', '1 Thessalonians',
  '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James', '1 Peter', '2 Peter', '1 John',
  '2 John', '3 John', 'Jude', 'Revelation',
];

module.exports = [
  {
    name: 'weather',
    aliases: ['wx', 'forecast'],
    category: 'Utility',
    desc: 'Weather for a city: weather Nairobi',
    async run({ args, reply, prefix }) {
      const city = args.join(' ').trim();
      if (!city) return reply(`🌦️ Usage: ${prefix}weather <city>`);
      try {
        const geo = await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`, { timeout: 12000 });
        const g = geo.results?.[0];
        if (!g) return reply(`❌ I could not find "${city}".`);
        const w = await getJson(
          `https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}` +
            '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code' +
            '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1',
          { timeout: 12000 }
        );
        const c = w.current;
        const d = w.daily;
        await reply(
          `🌍 *${g.name}${g.admin1 ? `, ${g.admin1}` : ''}, ${g.country || ''}*\n\n` +
            `${WEATHER[c.weather_code] || 'Unknown'}\n` +
            `🌡️ ${c.temperature_2m}°C (feels ${c.apparent_temperature}°C)\n` +
            `💧 Humidity: ${c.relative_humidity_2m}%\n` +
            `💨 Wind: ${c.wind_speed_10m} km/h\n` +
            `📈 Today: ${d.temperature_2m_min[0]}°C to ${d.temperature_2m_max[0]}°C\n` +
            `☔ Rain chance: ${d.precipitation_probability_max[0]}%`
        );
      } catch (e) {
        console.error('[weather]', e.message);
        await reply('❌ Could not get the weather right now.');
      }
    },
  },
  {
    name: 'translate',
    aliases: ['tr', 'trt'],
    category: 'Utility',
    desc: 'Translate: translate swahili hello friend',
    async run({ m, args, reply, prefix }) {
      const target = (args[0] || '').toLowerCase();
      const code = LANGS[target] || (/^[a-z]{2}$/.test(target) ? target : null);
      const q = m.message?.extendedTextMessage?.contextInfo?.quotedMessage;
      const quoted = q?.conversation || q?.extendedTextMessage?.text || '';
      const text = (code ? args.slice(1).join(' ') : args.join(' ')).trim() || quoted;
      if (!code || !text) {
        return reply(
          `🌐 Usage: ${prefix}translate <language> <text>\nExample: ${prefix}translate swahili good morning\n` +
            `Or reply to a message: ${prefix}translate french\n\nLanguages: ${Object.keys(LANGS).join(', ')}`
        );
      }
      try {
        const r = await getJson(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.slice(0, 450))}&langpair=autodetect|${code}`, { timeout: 15000 });
        const out = r.responseData?.translatedText;
        if (!out || /INVALID|QUERY LENGTH/i.test(out)) throw new Error('no translation');
        await reply(`🌐 *${target || code}*\n\n${out}`);
      } catch (e) {
        console.error('[translate]', e.message);
        await reply('❌ Could not translate that right now.');
      }
    },
  },
  {
    name: 'bible',
    aliases: ['verse'],
    category: 'Utility',
    desc: 'Bible verse: bible john 3:16',
    async run({ args, reply, prefix }) {
      const ref = args.join(' ').trim();
      if (!ref) return reply(`📖 Usage: ${prefix}bible <book chapter:verse>\nExample: ${prefix}bible john 3:16\nSee books: ${prefix}biblelist`);
      try {
        const r = await getJson(`https://bible-api.com/${encodeURIComponent(ref)}`, { timeout: 12000 });
        if (!r.text) throw new Error('not found');
        await reply(`📖 *${r.reference}*\n\n${r.text.trim()}\n\n_${r.translation_name || 'Bible'}_`);
      } catch {
        await reply(`❌ I could not find "${ref}". Try like: ${prefix}bible psalms 23:1-4`);
      }
    },
  },
  {
    name: 'biblelist',
    aliases: ['biblebooks'],
    category: 'Utility',
    desc: 'List the books of the Bible',
    async run({ reply }) {
      await reply(`📚 *Books of the Bible*\n\n*Old Testament*\n${BIBLE_BOOKS.slice(0, 39).join(', ')}\n\n*New Testament*\n${BIBLE_BOOKS.slice(39).join(', ')}`);
    },
  },
  {
    name: 'quran',
    aliases: ['ayah'],
    category: 'Utility',
    desc: 'Quran verse: quran 2:255',
    async run({ args, reply, prefix }) {
      const ref = (args[0] || '').trim();
      if (!/^\d{1,3}:\d{1,3}$/.test(ref)) return reply(`🕌 Usage: ${prefix}quran <surah:ayah>\nExample: ${prefix}quran 2:255`);
      try {
        const [ar, en] = await Promise.all([
          getJson(`https://api.alquran.cloud/v1/ayah/${ref}/quran-uthmani`, { timeout: 12000 }),
          getJson(`https://api.alquran.cloud/v1/ayah/${ref}/en.sahih`, { timeout: 12000 }),
        ]);
        if (!ar.data || !en.data) throw new Error('not found');
        await reply(`🕌 *${en.data.surah.englishName} (${ref})*\n\n${ar.data.text}\n\n${en.data.text}\n\n_Translation: Saheeh International_`);
      } catch {
        await reply('❌ I could not find that verse. Check the surah and ayah numbers.');
      }
    },
  },
  {
    name: 'github',
    aliases: ['gh'],
    category: 'General',
    desc: 'GitHub profile: github <username>',
    async run({ sock, from, m, args, reply, prefix }) {
      const user = (args[0] || '').replace(/^@/, '');
      if (!/^[\w-]{1,39}$/.test(user)) return reply(`🐙 Usage: ${prefix}github <username>`);
      try {
        const u = await getJson(`https://api.github.com/users/${user}`, { timeout: 12000 });
        const text =
          `🐙 *${u.name || u.login}* (@${u.login})\n` +
          (u.bio ? `📝 ${u.bio}\n` : '') +
          (u.location ? `📍 ${u.location}\n` : '') +
          `\n📦 Repos: ${u.public_repos}\n👥 Followers: ${u.followers} | Following: ${u.following}\n` +
          `📅 Joined: ${u.created_at.slice(0, 10)}\n🔗 ${u.html_url}`;
        if (u.avatar_url) await sock.sendMessage(from, { image: { url: u.avatar_url }, caption: text }, { quoted: m }).catch(() => reply(text));
        else await reply(text);
      } catch {
        await reply(`❌ I could not find GitHub user "${user}".`);
      }
    },
  },
  {
    name: 'qr',
    aliases: ['qrcode'],
    category: 'General',
    desc: 'Make a QR code: qr <text or link>',
    async run({ sock, from, m, args, reply, prefix }) {
      const text = args.join(' ').trim();
      if (!text) return reply(`🔳 Usage: ${prefix}qr <text or link>`);
      if (text.length > 500) return reply('Keep it under 500 characters.');
      try {
        const r = await fetchDirect('qr', text, {}, { maxBytes: 3 * 1024 * 1024 });
        await sock.sendMessage(from, { image: r.buffer, caption: `🔳 ${text.slice(0, 100)}\n\n_${config.FOOTER}_` }, { quoted: m });
      } catch (e) {
        console.error('[qr]', e.message);
        await reply('❌ Could not make the QR code right now.');
      }
    },
  },
  {
    name: 'ssweb',
    aliases: ['screenshot', 'ss'],
    category: 'General',
    desc: 'Screenshot a website: ssweb <link>',
    async run({ sock, from, m, args, reply, prefix }) {
      let url = (args[0] || '').trim();
      if (!url) return reply(`📸 Usage: ${prefix}ssweb <website link>`);
      if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
      if (!/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(url)) return reply('That does not look like a website link.');
      await sock.sendMessage(from, { react: { text: '📸', key: m.key } }).catch(() => {});
      try {
        const r = await fetchDirect('screenshot', url, {}, { maxBytes: 8 * 1024 * 1024 });
        await sock.sendMessage(from, { image: r.buffer, caption: `📸 ${url}\n\n_${config.FOOTER}_` }, { quoted: m });
      } catch (e) {
        console.error('[ssweb]', e.message);
        await reply('❌ Could not take a screenshot of that site.');
      }
    },
  },
  {
    name: 'tts',
    aliases: ['say2', 'speak'],
    category: 'General',
    desc: 'Text to speech: tts <text> (or tts sw <text>)',
    async run({ sock, from, m, args, reply, prefix }) {
      let lang = 'en';
      if (/^[a-z]{2}(-[A-Z]{2})?$/.test(args[0] || '') && args.length > 1) lang = args.shift();
      const text = args.join(' ').trim() || getContextInfo(m.message)?.quotedMessage?.conversation || '';
      if (!text) return reply(`🔊 Usage: ${prefix}tts <text>\nOther language: ${prefix}tts sw habari yako`);
      if (text.length > 190) return reply('Keep it under 190 characters.');
      try {
        const r = await fetchDirect('tts', text, { lang }, { maxBytes: 3 * 1024 * 1024 });
        await sock.sendMessage(from, { audio: r.buffer, mimetype: 'audio/mpeg', ptt: true }, { quoted: m });
      } catch (e) {
        console.error('[tts]', e.message);
        await reply('❌ Could not make the voice note right now.');
      }
    },
  },
  {
    name: 'autoreply',
    category: 'Utility',
    desc: 'Auto replies: autoreply add hi=Hello! | list | del hi',
    owner: true,
    async run({ args, reply, prefix }) {
      const rules = store.getSetting('autoreplies', {});
      const action = (args[0] || '').toLowerCase();

      if (action === 'add') {
        const rest = args.slice(1).join(' ');
        const i = rest.indexOf('=');
        if (i < 1) return reply(`Usage: ${prefix}autoreply add <word>=<reply>\nExample: ${prefix}autoreply add price=Our prices start at 500 KES`);
        const word = rest.slice(0, i).trim().toLowerCase();
        const text = rest.slice(i + 1).trim();
        if (!word || !text) return reply('Both the word and the reply are needed.');
        rules[word] = text;
        store.setSetting('autoreplies', rules);
        return reply(`✅ When someone says *${word}* I will reply:\n${text}`);
      }
      if (action === 'del' || action === 'remove') {
        const word = args.slice(1).join(' ').trim().toLowerCase();
        if (!rules[word]) return reply('I do not have that word.');
        delete rules[word];
        store.setSetting('autoreplies', rules);
        return reply(`🗑️ Removed *${word}*.`);
      }
      if (action === 'list') {
        const entries = Object.entries(rules);
        return reply(entries.length ? `💬 *Auto replies*\n\n${entries.map(([k, v]) => `• ${k} → ${v}`).join('\n')}` : 'No auto replies yet.');
      }
      if (action === 'on' || action === 'off') {
        store.setSetting('autoreplyOn', action === 'on');
        return reply(`💬 Auto reply is now *${action}*.`);
      }
      const on = store.getSetting('autoreplyOn', true);
      await reply(`💬 Auto reply is *${on ? 'on' : 'off'}*.\n\n${prefix}autoreply add <word>=<reply>\n${prefix}autoreply del <word>\n${prefix}autoreply list\n${prefix}autoreply on | off`);
    },
  },
];
