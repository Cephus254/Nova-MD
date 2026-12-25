const fs = require('fs');
const path = require('path');
const { jidNormalizedUser } = require('@whiskeysockets/baileys');
const store = require('../lib/store');
const settings = require('../lib/settings');
const providers = require('../lib/providers');
const resolve = require('../lib/resolve');
const { sourceMedia } = require('../lib/source');
const { getTargets, num } = require('../lib/utils');
const { SESSION_DIR } = require('../lib/session');

const toggle = (name, key, label, note = '') => ({
  name,
  category: 'Owner',
  desc: `${label} (on/off)`,
  owner: true,
  async run({ args, reply, prefix }) {
    const choice = (args[0] || '').toLowerCase();
    if (!['on', 'off'].includes(choice)) return reply(`Usage: ${prefix}${name} on | off\nCurrently: *${settings.flag(key) ? 'on' : 'off'}*${note ? `\n\n${note}` : ''}`);
    settings.set(key, choice === 'on');
    await reply(`✅ ${label} is now *${choice}*.`);
  },
});

const MENU_IMAGE = path.join(__dirname, '..', 'data', 'menu.jpg');

// Sample inputs for .checkapi
const SAMPLES = {
  ytAudio: ['https://youtu.be/dQw4w9WgXcQ', 'audio'],
  ytVideo: ['https://youtu.be/dQw4w9WgXcQ', 'video'],
  tiktok: ['https://www.tiktok.com/@tiktok/video/7106594312292453675', 'video'],
  instagram: ['https://www.instagram.com/p/C0000000000/', 'video'],
  facebook: ['https://www.facebook.com/watch?v=1', 'video'],
  pinterest: ['cats', 'image'],
};

module.exports = [
  {
    name: 'autostatus',
    aliases: ['autostatusviewon'],
    category: 'Owner',
    desc: 'Auto view statuses: autostatus on|off, autostatus react on|off',
    owner: true,
    async run({ args, reply, prefix }) {
      const config = require('../set');
      const a = (args[0] || '').toLowerCase();
      const b = (args[1] || '').toLowerCase();
      const state = (v) => (v ? '✅ on' : '❌ off');

      if (a === 'on' || a === 'off') {
        settings.set('autostatus', a === 'on');
        return reply(a === 'on' ? '✅ Auto status view is *on*.\nI will now view every status my contacts post.' : '❌ Auto status view is *off*.');
      }
      if (a === 'react' && (b === 'on' || b === 'off')) {
        settings.set('autostatusReact', b === 'on');
        return reply(b === 'on' ? '💫 Status reactions are *on*.\nI will react to the statuses I view (turn on auto view too).' : '❌ Status reactions are *off*.');
      }
      if (a === 'emoji' && args[1]) {
        settings.set('autostatusEmoji', args[1] === 'random' ? '' : args[1]);
        return reply(`✅ Status reaction emoji: ${args[1] === 'random' ? 'random' : args[1]}`);
      }
      await reply(
        `╭═✦〔 🔄 *ᴀᴜᴛᴏ ꜱᴛᴀᴛᴜꜱ* 〕✦═╮\n│\n` +
          `│ 📱 View statuses: ${state(settings.flag('autostatus', config.AUTO_VIEW_STATUS))}\n` +
          `│ 💫 React to statuses: ${state(settings.flag('autostatusReact', false))}\n│\n` +
          `│ ${prefix}autostatus on | off\n│ ${prefix}autostatus react on | off\n│ ${prefix}autostatus emoji 💚 (or "random")\n` +
          `╰═✦═✦═✦═✦═✦═✦═✦═✦═✦═╯`
      );
    },
  },
  {
    name: 'antiviewonce',
    aliases: ['antivv'],
    category: 'Owner',
    desc: 'Send every view-once photo/video to you the moment it arrives (on/off)',
    owner: true,
    async run({ args, reply, prefix }) {
      const choice = (args[0] || '').toLowerCase();
      const now = store.getSetting('antiviewonce', true);
      if (!['on', 'off'].includes(choice)) {
        return reply(`Usage: ${prefix}antiviewonce on | off\nCurrently: *${now ? 'on' : 'off'}*\n\n(Sends every view-once you receive to your own chat the moment it arrives.)`);
      }
      store.setSetting('antiviewonce', choice === 'on');
      await reply(`👁️ Anti-view-once is now *${choice}*.`);
    },
  },
  toggle('autoreact', 'autoreact', 'Auto react to messages with emojis'),
  toggle('anticall', 'anticall', 'Reject incoming calls'),
  toggle('pmblocker', 'pmblocker', 'Block people who message the bot privately', '⚠️ If the bot runs on your personal number, this blocks your friends who message you. Only use it on a dedicated bot number.'),
  {
    name: 'setprefix',
    category: 'Owner',
    desc: 'Change the command prefix',
    owner: true,
    async run({ args, reply }) {
      const p = (args[0] || '').trim();
      if (!p || p.length > 3 || /\s/.test(p)) return reply('Usage: setprefix <1 to 3 characters>, e.g. setprefix !');
      settings.set('prefix', p);
      await reply(`✅ Prefix is now *${p}*. Use it like ${p}menu`);
    },
  },
  {
    name: 'setbotname',
    category: 'Owner',
    desc: 'Change the bot name shown in the menu',
    owner: true,
    async run({ args, reply }) {
      const n = args.join(' ').trim();
      if (!n || n.length > 30) return reply('Usage: setbotname <name up to 30 characters>');
      settings.set('botName', n);
      await reply(`✅ Bot name is now *${n}*.`);
    },
  },
  {
    name: 'setbotpp',
    category: 'Owner',
    desc: 'Set the bot\'s profile picture (reply to a picture)',
    owner: true,
    async run({ sock, m, reply }) {
      const src = await sourceMedia(sock, m, ['image']).catch(() => null);
      if (!src) return reply('Reply to a picture with the command.');
      try {
        await sock.updateProfilePicture(jidNormalizedUser(sock.user.id), src.buffer);
        await reply('✅ Profile picture updated.');
      } catch (e) {
        console.error('[setbotpp]', e.message);
        await reply('❌ Could not update the profile picture.');
      }
    },
  },
  {
    name: 'setmenuimage',
    category: 'Owner',
    desc: 'Set the picture shown above the menu (reply to a picture, or "off")',
    owner: true,
    async run({ sock, m, args, reply }) {
      if ((args[0] || '').toLowerCase() === 'off') {
        fs.rmSync(MENU_IMAGE, { force: true });
        return reply('✅ Menu picture removed.');
      }
      const src = await sourceMedia(sock, m, ['image']).catch(() => null);
      if (!src) return reply('Reply to a picture with the command (or use "setmenuimage off").');
      fs.mkdirSync(path.dirname(MENU_IMAGE), { recursive: true });
      fs.writeFileSync(MENU_IMAGE, src.buffer);
      await reply('✅ Menu picture saved. Send the menu command to see it.');
    },
  },
  {
    name: 'block',
    category: 'Owner',
    desc: 'Block a number (mention, reply or number)',
    owner: true,
    async run({ sock, m, args, reply }) {
      let target = getTargets(m.message)[0];
      const digits = (args.join('').match(/\d{8,15}/) || [])[0];
      if (!target && digits) target = `${digits}@s.whatsapp.net`;
      if (!target) return reply('Mention, reply to, or give the number to block.');
      await sock.updateBlockStatus(target, 'block');
      await reply(`🚫 Blocked +${num(target)}.`);
    },
  },
  {
    name: 'unblock',
    category: 'Owner',
    desc: 'Unblock a number',
    owner: true,
    async run({ sock, m, args, reply }) {
      let target = getTargets(m.message)[0];
      const digits = (args.join('').match(/\d{8,15}/) || [])[0];
      if (!target && digits) target = `${digits}@s.whatsapp.net`;
      if (!target) return reply('Mention, reply to, or give the number to unblock.');
      await sock.updateBlockStatus(target, 'unblock');
      await reply(`✅ Unblocked +${num(target)}.`);
    },
  },
  {
    name: 'allow',
    category: 'Owner',
    desc: 'Let someone use the bot in private mode: allow @user | remove @user | list',
    owner: true,
    async run({ m, args, reply, prefix }) {
      const list = store.getSetting('allowed', []);
      const action = (args[0] || '').toLowerCase();
      let target = getTargets(m.message)[0];
      const digits = (args.join(' ').match(/\d{8,15}/) || [])[0];
      const n = target ? num(target) : digits;

      if (action === 'list') return reply(list.length ? `✅ *Allowed*\n${list.map((x) => `• +${x}`).join('\n')}` : 'Nobody is on the allowed list.');
      if (!n) return reply(`Usage:\n${prefix}allow @user\n${prefix}allow remove @user\n${prefix}allow list`);
      if (action === 'remove' || action === 'del') {
        store.setSetting('allowed', list.filter((x) => x !== n));
        return reply(`🗑️ Removed +${n}.`);
      }
      if (!list.includes(n)) list.push(n);
      store.setSetting('allowed', list);
      await reply(`✅ +${n} can now use the bot even in private mode.`);
    },
  },
  {
    name: 'settings',
    aliases: ['botsettings', 'config'],
    category: 'Owner',
    desc: 'Show every switch of the bot (on/off) in one message',
    owner: true,
    async run({ from, isGroup, reply, prefix }) {
      const store = require('../lib/store');
      const settingsLib = require('../lib/settings');
      const config = require('../set');
      const antidelete = require('../lib/antidelete');
      const on = (v) => (v ? '✅' : '❌');
      const flag = (k, d = false) => settingsLib.flag(k, d);
      const lines = [
        '╭═══✦〔 ⚙️ *ʙᴏᴛ ꜱᴇᴛᴛɪɴɢꜱ* 〕✦═╮',
        '│',
        `│ 🤖 *Name:* ${settingsLib.botName()}`,
        `│ 🔣 *Prefix:* ${prefix}`,
        `│ 🌍 *Mode:* ${store.getMode(config.MODE) === 'private' ? '👤 private' : '👥 public'}`,
        `│ 🗑️ *Anti-delete:* ${on(antidelete.enabled())}`,
        `│ 👁️ *Anti-view-once:* ${on(store.getSetting('antiviewonce', true))}`,
        `│ ⛳ *Auto status view:* ${on(flag('autostatus', config.AUTO_VIEW_STATUS))}`,
        `│ 💚 *Status react:* ${on(flag('autostatusReact'))}`,
        `│ ☣️ *Auto react:* ${on(flag('autoreact'))}`,
        `│ 📵 *Anti-call:* ${on(flag('anticall'))}`,
        `│ 🛡️ *PM blocker:* ${on(flag('pmblocker'))}`,
        `│ 💬 *Auto-reply:* ${on(flag('autoreplyOn', true))}`,
        `│ 🟢 *Always online:* ${on(config.ALWAYS_ONLINE)}`,
      ];
      if (isGroup) {
        const g = store.getGroup(from);
        lines.push('│', '│ 👥 *This group*',
          `│ • Antilink: ${on(g.antilink)}`,
          `│ • Antitag: ${on(g.antitag)}`,
          `│ • Anti group-mention: ${on(g.antigroupmention)}`,
          `│ • Welcome: ${on(g.welcome)}`,
          `│ • Goodbye: ${on(g.goodbye)}`,
          `│ • Auto-sticker: ${on(g.autosticker)}`);
      } else {
        lines.push('│', '│ 🗒️ *Note:* send this inside a group to see its switches.');
      }
      lines.push('╰═✦═✦═✦═✦═✦═✦═✦═✦═✦═╯');
      await reply(lines.join('\n'));
    },
  },
  {
    name: 'fixsession',
    aliases: ['repair', 'fixbot'],
    category: 'Owner',
    desc: 'Repair "bot is active but does not answer" (resets encryption sessions, keeps your login)',
    owner: true,
    async run({ reply }) {
      const health = require('../lib/health');
      await reply('🔧 Repairing... the bot reconnects in a few seconds. Your login is kept, no re-linking needed.');
      setTimeout(() => health.repairNow(), 1500);
    },
  },
  {
    name: 'cleanprekeys',
    category: 'Owner',
    desc: 'Tidy old session key files (keeps the newest 200)',
    owner: true,
    async run({ reply }) {
      const files = fs
        .readdirSync(SESSION_DIR)
        .filter((f) => f.startsWith('pre-key-'))
        .map((f) => ({ f, t: fs.statSync(path.join(SESSION_DIR, f)).mtimeMs }))
        .sort((a, b) => b.t - a.t);
      const old = files.slice(200);
      old.forEach(({ f }) => fs.rmSync(path.join(SESSION_DIR, f), { force: true }));
      await reply(`🧹 Removed ${old.length} old key file(s). Kept ${Math.min(files.length, 200)}.`);
    },
  },
  {
    name: 'checkapi',
    aliases: ['apicheck', 'testapi'],
    category: 'Owner',
    desc: 'Test which download sources work from this server',
    owner: true,
    async run({ reply }) {
      await reply('🔎 Testing the download sources, this takes up to a minute...');
      const lines = [];
      for (const [service, [sample, want]] of Object.entries(SAMPLES)) {
        const results = await Promise.all((providers[service] || []).map(async (p) => ({ p, r: await resolve.probe(service, p, sample, want) })));
        lines.push(`*${service}*`);
        for (const { p, r } of results) {
          lines.push(r.ok ? `  ${r.media ? '✅' : '🟡'} ${p.name} (${r.ms}ms)${r.media ? '' : ' answered but no file link'}` : `  ❌ ${p.name}: ${r.error}`);
        }
      }
      lines.push('', '✅ works  🟡 answers, check with a real link  ❌ down or blocked', 'If all show ❌, this server may be blocked. Edit lib/providers.js to add other sources.');
      await reply(lines.join('\n'));
    },
  },
];
