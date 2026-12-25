// Daily report + once-a-day update check (v17). Everything is opt-out with a command.
const { jidNormalizedUser } = require('@whiskeysockets/baileys');
const store = require('./store');
const inbox = require('./inbox');
const viewonce = require('./viewonce');
const config = require('../set');

let timer = null;
const DAY = 24 * 60 * 60 * 1000;

const hhmm = () =>
  new Intl.DateTimeFormat('en-GB', { timeZone: config.TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: config.TIMEZONE }).format(new Date());
const hourNow = () => Number(hhmm().split(':')[0]);

// Quiet hours: group commands are ignored between "from" and "to" (hours, 0-23). Owner is never blocked.
function isQuiet() {
  const q = store.getSetting('quiet', null);
  if (!q) return false;
  const h = hourNow();
  return q.from < q.to ? h >= q.from && h < q.to : h >= q.from || h < q.to;
}

function report() {
  const del = inbox.deletedSince(DAY);
  const ed = inbox.editsSince(DAY);
  const by = {};
  for (const d of del) {
    const k = d.name || String(d.sender).split('@')[0];
    by[k] = (by[k] || 0) + 1;
  }
  const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
  return (
    `🗞️ *Daily report* (last 24 hours)\n\n` +
    `🗑️ Deleted: *${del.length}*${top ? ` (most: ${top[0]}, ${top[1]})` : ''}\n` +
    `✏️ Edited: *${ed.length}*\n` +
    `👁️ View-once saved: *${viewonce.stats.withKey}* of ${viewonce.stats.arrived} (since the bot started)\n\n` +
    `Turn off with *.dailyreport off*`
  );
}

async function checkUpdate(sock) {
  if (!store.getSetting('updatecheck', true)) return;
  try {
    const updater = require('./updater');
    const sha = await updater.latest();
    const known = updater.installed().sha || store.getSetting('updBaseline', null);
    if (!known) return void store.setSetting('updBaseline', sha); // first look: remember, say nothing
    if (sha !== known && sha !== store.getSetting('updNotified', null)) {
      store.setSetting('updNotified', sha);
      await sock.sendMessage(jidNormalizedUser(sock.user.id), {
        text: `🆕 A new version of NOVA-MD is on GitHub (${sha.slice(0, 7)}).\nSend *.update* to install it. (Nothing is installed automatically.)`,
      });
    }
  } catch {
    /* no token / offline: stay quiet */
  }
}

function start(sock) {
  if (timer) clearInterval(timer);
  let lastCheck = 0;
  setTimeout(() => checkUpdate(sock), 2 * 60 * 1000).unref();
  timer = setInterval(async () => {
    try {
      if (hhmm() === '08:00' && store.getSetting('dailyreport', true) && store.getSetting('lastReport', '') !== today()) {
        store.setSetting('lastReport', today());
        await sock.sendMessage(jidNormalizedUser(sock.user.id), { text: report() });
      }
      if (Date.now() - lastCheck > 6 * 60 * 60 * 1000) {
        lastCheck = Date.now();
        checkUpdate(sock);
      }
    } catch {
      /* ignore */
    }
  }, 30 * 1000);
  timer.unref();
}

module.exports = { start, isQuiet, report };
