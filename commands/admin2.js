const store = require('../lib/store');
const activity = require('../lib/activity');
const { getTargets, num, sameUser } = require('../lib/utils');

const MAX_WARNS = 3;

const onOff = (name, key, label, extraCheck) => ({
  name,
  category: 'Admin',
  desc: `${label} (on/off)`,
  group: true,
  admin: true,
  ...(extraCheck || {}),
  async run({ from, args, reply, prefix }) {
    const choice = (args[0] || '').toLowerCase();
    if (!['on', 'off'].includes(choice)) {
      return reply(`Usage: ${prefix}${name} on | off\nCurrently: *${store.getGroup(from)[key] ? 'on' : 'off'}*`);
    }
    store.setGroup(from, { [key]: choice === 'on' });
    await reply(`✅ ${label} is now *${choice}*.`);
  },
});

const FIELDS_HELP = 'You can use {user} for the member, {group} for the group name and {desc} for the description.';

const setText = (name, key, label) => ({
  name,
  category: 'Admin',
  desc: `Set the ${label} message`,
  group: true,
  admin: true,
  async run({ from, args, reply, prefix }) {
    const text = args.join(' ').trim();
    if (!text) {
      return reply(`Usage: ${prefix}${name} <message>\n${FIELDS_HELP}\n\nExample: ${prefix}${name} Hello {user}, welcome to {group}!`);
    }
    store.setGroup(from, { [key]: text });
    await reply(`✅ ${label} message saved:\n\n${text}`);
  },
});

module.exports = [
  onOff('goodbye', 'goodbye', 'Goodbye messages'),
  onOff('antitag', 'antitag', 'Anti-tag (deletes messages that tag lots of members)'),
  onOff('antigroupmention', 'antigroupmention', 'Anti group-mention (deletes group status mentions)'),
  onOff('autosticker', 'autosticker', 'Auto sticker (turns pictures sent here into stickers)'),
  setText('setwelcome', 'welcomeText', 'welcome'),
  setText('setgoodbye', 'goodbyeText', 'goodbye'),
  {
    name: 'warn',
    category: 'Admin',
    desc: `Warn a member (kicked after ${MAX_WARNS} warnings)`,
    group: true,
    admin: true,
    botAdmin: true,
    async run({ sock, from, m, args, reply }) {
      const target = getTargets(m.message)[0];
      if (!target) return reply('Mention or reply to the member you want to warn.');
      const g = store.getGroup(from);
      const warns = { ...(g.warns || {}) };
      const key = num(target);
      warns[key] = (warns[key] || 0) + 1;
      store.setGroup(from, { warns });
      const reason = args.filter((a) => !a.startsWith('@')).join(' ').trim();
      if (warns[key] >= MAX_WARNS) {
        delete warns[key];
        store.setGroup(from, { warns });
        await sock.sendMessage(from, { text: `🚨 @${key} reached ${MAX_WARNS} warnings and was removed.`, mentions: [target] }, { quoted: m });
        await sock.groupParticipantsUpdate(from, [target], 'remove').catch(() => {});
      } else {
        await sock.sendMessage(
          from,
          { text: `⚠️ @${key} has been warned (${warns[key]}/${MAX_WARNS}).${reason ? `\nReason: ${reason}` : ''}`, mentions: [target] },
          { quoted: m }
        );
      }
    },
  },
  {
    name: 'resetwarn',
    aliases: ['unwarn'],
    category: 'Admin',
    desc: 'Clear a member\'s warnings',
    group: true,
    admin: true,
    async run({ from, m, reply }) {
      const target = getTargets(m.message)[0];
      if (!target) return reply('Mention or reply to the member.');
      const warns = { ...(store.getGroup(from).warns || {}) };
      delete warns[num(target)];
      store.setGroup(from, { warns });
      await reply('✅ Warnings cleared.');
    },
  },
  {
    name: 'groupstats',
    aliases: ['gstats', 'topchatters'],
    category: 'General',
    desc: 'Most active members of this group',
    group: true,
    async run({ sock, from, m, metadata }) {
      const g = activity.get(from);
      const top = Object.entries(g.users)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
      if (!top.length) return sock.sendMessage(from, { text: '📊 No messages counted yet. I start counting from when I joined.' }, { quoted: m });
      const medals = ['🥇', '🥈', '🥉'];
      const text =
        `📊 *${metadata.subject}*\n\n💬 Messages counted: ${g.total}\n👥 Members: ${metadata.participants.length}\n\n*Top chatters*\n` +
        top.map(([user, n], i) => `${medals[i] || `${i + 1}.`} @${user} - ${n}`).join('\n');
      await sock.sendMessage(from, { text, mentions: top.map(([u]) => `${u}@s.whatsapp.net`) }, { quoted: m });
    },
  },
  {
    name: 'myactivity',
    aliases: ['mystats'],
    category: 'General',
    desc: 'How many messages you have sent in this group',
    group: true,
    async run({ sock, from, m, sender }) {
      const g = activity.get(from);
      const mine = g.users[num(sender)] || 0;
      const rank = Object.values(g.users).filter((n) => n > mine).length + 1;
      const pct = g.total ? ((mine / g.total) * 100).toFixed(1) : '0.0';
      await sock.sendMessage(
        from,
        { text: `📈 @${num(sender)}\n\n💬 Messages: ${mine}\n🏆 Rank: #${rank}\n📊 Share of chat: ${pct}%`, mentions: [sender] },
        { quoted: m }
      );
    },
  },
  {
    name: 'getpp',
    aliases: ['pp', 'profilepic'],
    category: 'General',
    desc: 'Get someone\'s profile picture (mention, reply or number)',
    async run({ sock, from, m, args, sender, reply }) {
      let target = getTargets(m.message)[0];
      const digits = (args.join('').match(/\d{8,15}/) || [])[0];
      if (!target && digits) target = `${digits}@s.whatsapp.net`;
      if (!target) target = sender;
      try {
        const url = await sock.profilePictureUrl(target, 'image');
        await sock.sendMessage(from, { image: { url }, caption: `🖼️ Profile picture of +${num(target)}` }, { quoted: m });
      } catch {
        await reply('❌ No profile picture found (they may have no photo, or hide it).');
      }
    },
  },
  {
    name: 'list',
    aliases: ['cmds', 'commandlist'],
    category: 'General',
    desc: 'Compact list of every command',
    async run({ reply, prefix }) {
      const { list } = require('../lib/loader');
      const cats = {};
      for (const c of list) (cats[c.category] ||= []).push(c.name);
      await reply(
        `📜 *All commands (${list.length})*\n\n` +
          Object.entries(cats)
            .map(([cat, names]) => `*${cat}*\n${names.map((n) => prefix + n).join(', ')}`)
            .join('\n\n')
      );
    },
  },
];
