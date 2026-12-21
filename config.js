// Stand-in for Lucky's config.js, read by the Lucky .vv and .vv2 files (../../config).
const set = require('./set');
module.exports = { ownerNumber: set.OWNER_NUMBER, botName: set.BOT_NAME, newsletterJid: process.env.NEWSLETTER_JID || '' };
