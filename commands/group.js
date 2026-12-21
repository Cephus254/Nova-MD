const store = require('../lib/store');
const { getTargets, num } = require('../lib/utils');

module.exports = [
  {
    name: 'tagall',
    aliases: ['everyone'],
    category: 'Admin',
    desc: 'Mention every member',
    group: true,
    admin: true,
    async run({ sock, from, m, metadata, args }) {
      const members = metadata.participants.map((p) => p.id);
      let text = `📣 *ATTENTION EVERYONE*\n${args.join(' ') ? `💬 ${args.join(' ')}\n` : ''}\n`;
      text += members.map((id) => `• @${num(id)}`).join('\n');
      await sock.sendMessage(from, { text, mentions: members }, { quoted: m });
    },
  },
  {
    name: 'hidetag',
    aliases: ['tag'],
    category: 'Admin',
    desc: 'Send a message that silently mentions everyone',
    group: true,
    admin: true,
    async run({ sock, from, metadata, args, reply }) {
      if (!args.length) return reply('Usage: hidetag <message>');
      const members = metadata.participants.map((p) => p.id);
      await sock.sendMessage(from, { text: args.join(' '), mentions: members });
    },
  },
  {
    name: 'kick',
    aliases: ['remove'],
    category: 'Admin',
    desc: 'Remove a member (mention or reply)',
    group: true,
    admin: true,
    botAdmin: true,
    async run({ sock, from, m, reply }) {
      const targets = getTargets(m.message);
      if (!targets.length) return reply('Mention or reply to the person you want to remove.');
      await sock.groupParticipantsUpdate(from, targets, 'remove');
      await reply(`👢 Removed ${targets.length} member(s).`);
    },
  },
  {
    name: 'promote',
    category: 'Admin',
    desc: 'Make a member admin (mention or reply)',
    group: true,
    admin: true,
    botAdmin: true,
    async run({ sock, from, m, reply }) {
      const targets = getTargets(m.message);
      if (!targets.length) return reply('Mention or reply to the person you want to promote.');
      await sock.groupParticipantsUpdate(from, targets, 'promote');
      await reply('⬆️ Promoted to admin.');
    },
  },
  {
    name: 'demote',
    category: 'Admin',
    desc: 'Remove admin rights (mention or reply)',
    group: true,
    admin: true,
    botAdmin: true,
    async run({ sock, from, m, reply }) {
      const targets = getTargets(m.message);
      if (!targets.length) return reply('Mention or reply to the admin you want to demote.');
      await sock.groupParticipantsUpdate(from, targets, 'demote');
      await reply('⬇️ Admin rights removed.');
    },
  },
  {
    name: 'mute',
    aliases: ['close'],
    category: 'Admin',
    desc: 'Only admins can send messages',
    group: true,
    admin: true,
    botAdmin: true,
    async run({ sock, from, reply }) {
      await sock.groupSettingUpdate(from, 'announcement');
      await reply('🔇 Group closed. Only admins can send messages.');
    },
  },
  {
    name: 'unmute',
    aliases: ['open'],
    category: 'Admin',
    desc: 'Everyone can send messages',
    group: true,
    admin: true,
    botAdmin: true,
    async run({ sock, from, reply }) {
      await sock.groupSettingUpdate(from, 'not_announcement');
      await reply('🔊 Group opened. Everyone can send messages.');
    },
  },
  {
    name: 'link',
    aliases: ['invite'],
    category: 'Admin',
    desc: 'Get the group invite link',
    group: true,
    admin: true,
    botAdmin: true,
    async run({ sock, from, reply }) {
      const code = await sock.groupInviteCode(from);
      await reply(`🔗 https://chat.whatsapp.com/${code}`);
    },
  },
  {
    name: 'groupinfo',
    aliases: ['ginfo'],
    category: 'Admin',
    desc: 'Show group details',
    group: true,
    async run({ reply, metadata }) {
      const admins = metadata.participants.filter((p) => p.admin).length;
      const created = new Date(metadata.creation * 1000).toDateString();
      await reply(
        `👥 *${metadata.subject}*\n\n` +
          `Members: ${metadata.participants.length}\n` +
          `Admins: ${admins}\n` +
          `Created: ${created}\n\n` +
          `${metadata.desc ? `📝 ${metadata.desc}` : 'No description set.'}`
      );
    },
  },
  {
    name: 'antilink',
    category: 'Admin',
    desc: 'Delete invite links from non-admins (on/off)',
    group: true,
    admin: true,
    botAdmin: true,
    async run({ from, args, reply }) {
      const choice = (args[0] || '').toLowerCase();
      if (!['on', 'off'].includes(choice)) {
        const now = store.getGroup(from).antilink ? 'on' : 'off';
        return reply(`Usage: antilink on | off\nCurrently: *${now}*`);
      }
      store.setGroup(from, { antilink: choice === 'on' });
      await reply(`🚫 Anti-link is now *${choice}*.`);
    },
  },
  {
    name: 'welcome',
    category: 'Admin',
    desc: 'Greet new members (on/off)',
    group: true,
    admin: true,
    async run({ from, args, reply }) {
      const choice = (args[0] || '').toLowerCase();
      if (!['on', 'off'].includes(choice)) {
        const now = store.getGroup(from).welcome ? 'on' : 'off';
        return reply(`Usage: welcome on | off\nCurrently: *${now}*`);
      }
      store.setGroup(from, { welcome: choice === 'on' });
      await reply(`👋 Welcome messages are now *${choice}*.`);
    },
  },
  {
    name: 'del',
    aliases: ['delete'],
    category: 'Admin',
    desc: 'Delete a message (reply to it)',
    group: true,
    admin: true,
    botAdmin: true,
    async run({ sock, from, m, reply }) {
      const ctx = m.message?.extendedTextMessage?.contextInfo;
      if (!ctx?.stanzaId) return reply('Reply to the message you want deleted.');
      await sock.sendMessage(from, {
        delete: {
          remoteJid: from,
          fromMe: false,
          id: ctx.stanzaId,
          participant: ctx.participant,
        },
      });
    },
  },
];
