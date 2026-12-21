// Settings the owner can change from WhatsApp (they are saved in data/settings.json
// and win over the defaults in set.js).
const config = require('../set');
const store = require('./store');

module.exports = {
  botName: () => store.getSetting('botName', config.BOT_NAME),
  prefix: () => store.getSetting('prefix', config.PREFIX),
  flag: (key, fallback = false) => store.getSetting(key, fallback),
  set: (key, value) => store.setSetting(key, value),
};
