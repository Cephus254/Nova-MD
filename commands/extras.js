const fs = require('fs');
const path = require('path');
const store = require('../lib/store');
const inbox = require('../lib/inbox');
const viewonce = require('../lib/viewonce');
const health = require('../lib/health');
const scheduler = require('../lib/scheduler');
const config = require('../set');

const ago = (t) => {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 90) return `${s}s ago`;
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
};
const toggle = (name, key, label, fallback = true) => ({
  name,
  category: 'Owner',
  desc: `${label} (on/off)`,
  owner: true,
  async run({ args, reply, prefix }) {
    const c = (args[0] || '').toLowerCase();
    if (!['on', 'off'].includes(c)) return reply(`Usage: ${prefix}${name} on | off\nNow: *${store.getSetting(key, fallback) ? 'on' : 'off'}*`);
    store.setSetting(key, c === 'on');
    await reply(`✅ ${label} is now *${c}*.`);
  },
});

const baileysVersion = () => {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'node_modules', '@whiskeysockets', 'baileys', 'package.json'), 'utf8')).version;
  } catch {
    return '?';
  }
};

module.exports = [
  {
    name: 'deleted',
    aliases: ['deletedlist', 'inbox'],
    category: 'Owner',
    desc: 'List the last deleted messages/statuses (.deleted 20)',
    owner: true,
    async run({ args, reply }) {
      const n = Math.min(30, Math.max(1, parseInt(args[0], 10) || 10));
      const list = inbox.recentDeleted(n);
      if (!list.length) return reply('Nothing deleted since the bot started recording.');
      const lines = list.map((d, i) => {
        const who = `${d.name ? d.name + ' ' : ''}@${String(d.sender).split('@')[0]}`;
        const where = d.chat === 'status@broadcast' ? 'status' : d.chat.endsWith('@g.us') ? 'group' : 'chat';
        const body = d.saved ? (d.text ? `“${d.text.slice(0, 120)}”` : `(${d.kind})`) : '(was not saved)';
        return `${i + 1}. ${who} · ${where} · ${ago(d.at)}\n   ${body}`;
      });
      await reply(`🗑️ *Last ${list.length} deleted*\n\n${lines.join('\n')}`);
    },
  },
  {
    name: 'health',
    aliases: ['status2', 'botinfo'],
    category: 'Owner',
    desc: 'Uptime, reconnects, versions and view-once stats',
    owner: true,
    async run({ reply, sock, startedAt }) {
      const g = global.__nova || { reconnects: [], lastError: '' };
      const up = Math.round((Date.now() - startedAt) / 60000);
      const day = g.reconnects.filter((t) => Date.now() - t < 86400000).length;
      const vo = viewonce.stats;
      const c = inbox.counts();
      await reply(
        [
          `🩺 *${config.BOT_NAME} health*`,
          `⏱️ Uptime: ${Math.floor(up / 60)}h ${up % 60}m`,
          `🔁 Reconnects (24h): ${day}`,
          `📦 Version: ${require('../package.json').version} · Baileys ${baileysVersion()}`,
          `📱 Identity: ${sock.authState?.creds?.me ? 'linked' : 'not linked'}`,
          `🗑️ Anti-delete: ${require('../lucky/commands/antidelete') ? 'Lucky engine (' + config.ENGINE + ')' : config.ENGINE}`,
          `👁️ View-once: ${vo.arrived} arrived, ${vo.withKey} saved, ${vo.noKey} without file, ${vo.forwarded} forwarded`,
          `📝 Remembered: ${c.remembered} msgs · ${c.deleted} deleted · ${c.edits} edits`,
          `🔧 Self-repairs: ${health.stats.heals}`,
          `⚠️ Last error: ${g.lastError || 'none'}`,
        ].join('\n'),
      );
    },
  },
  {
    name: 'quiet',
    aliases: ['quiethours'],
    category: 'Owner',
    desc: 'Ignore group commands at night: .quiet 23-6 | .quiet off',
    owner: true,
    async run({ args, reply, prefix }) {
      const a = (args[0] || '').toLowerCase();
      if (a === 'off') {
        store.setSetting('quiet', null);
        return reply('🔔 Quiet hours are off.');
      }
      const m = a.match(/^(\d{1,2})-(\d{1,2})$/);
      if (!m || +m[1] > 23 || +m[2] > 23) {
        const q = store.getSetting('quiet', null);
        return reply(`Usage: ${prefix}quiet 23-6 (from hour - to hour, ${config.TIMEZONE}) | ${prefix}quiet off\nNow: ${q ? `*${q.from}:00 - ${q.to}:00*` : '*off*'}${scheduler.isQuiet() ? ' (quiet right now)' : ''}`);
      }
      store.setSetting('quiet', { from: +m[1], to: +m[2] });
      await reply(`🌙 Quiet hours *${m[1]}:00 - ${m[2]}:00*. Group commands from others are ignored then; you are never blocked; anti-delete keeps working.`);
    },
  },
  toggle('dailyreport', 'dailyreport', 'Daily report at 08:00'),
  toggle('antiedit', 'antiedit', 'Edited-message alerts'),
  toggle('updatecheck', 'updatecheck', 'Daily check for a new version on GitHub'),
  {
    name: 'reportnow',
    category: 'Owner',
    desc: 'Send the daily report now',
    owner: true,
    async run({ reply }) {
      await reply(scheduler.report());
    },
  },
];
