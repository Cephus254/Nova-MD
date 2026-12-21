const updater = require('../lib/updater');
const config = require('../set');

const short = (s) => (s ? String(s).slice(0, 7) : 'unknown');

module.exports = [
  {
    name: 'version',
    aliases: ['ver'],
    category: 'Owner',
    desc: 'Show the bot version and the installed GitHub commit',
    owner: true,
    async run({ reply }) {
      const v = updater.installed();
      await reply(
        `*${config.BOT_NAME}* v${updater.pkgVersion()}\nEngine: ${config.ENGINE}\nGitHub: ${config.GITHUB_REPO} (${config.GITHUB_BRANCH})\nInstalled commit: ${v.sha ? short(v.sha) + ' (' + v.at.slice(0, 16).replace('T', ' ') + ' UTC)' : 'not installed from GitHub yet'}`,
      );
    },
  },
  {
    name: 'update',
    aliases: ['upgrade', 'gitpull'],
    category: 'Owner',
    desc: 'Update the bot from your GitHub repo (.update check | .update force | .update rollback)',
    owner: true,
    async run({ args, reply }) {
      const mode = (args[0] || '').toLowerCase();
      try {
        if (mode === 'rollback') {
          if (!(await updater.rollback())) return reply('No backup found yet.');
          await reply('↩️ Went back to the previous version. Restarting...');
          return setTimeout(() => process.exit(updater.RESTART_CODE), 1500);
        }
        if (mode === 'check') {
          const sha = await updater.latest();
          const cur = updater.installed().sha;
          return reply(sha === cur ? `✅ Up to date (${short(sha)}).` : `🆕 Update available: ${short(sha)}\nInstalled: ${cur ? short(cur) : 'not installed from GitHub yet'}\nSend *.update* to install it.`);
        }
        await reply('⬇️ Checking GitHub...');
        const r = await updater.update({ force: mode === 'force' });
        if (r.upToDate) return reply(`✅ Already up to date (${short(r.sha)}). Use *.update force* to reinstall anyway.`);
        await reply(
          `✅ Updated to ${short(r.sha)} (${r.files} files). Your login and settings were not touched.${r.depsChanged ? `\n📦 Packages ${r.depsOk ? 'installed' : 'could NOT be installed - restart from the panel if the bot fails to start'}.` : ''}\n♻️ Restarting... send *.alive* in ~20 seconds.\nIf the new code cannot start, the bot goes back to the old version by itself.`,
        );
        setTimeout(() => process.exit(updater.RESTART_CODE), 1500);
      } catch (e) {
        await reply(`❌ Update failed: ${e.message}`);
      }
    },
  },
];
