// ==========================================================
//  NOVA-MD  -  settings
//  Edit the fallback values (the text after ||) or set the
//  same names as environment variables in your Katabump panel.
// ==========================================================

module.exports = {
  // --- Identity ---------------------------------------------
  BOT_NAME: process.env.BOT_NAME || 'NOVA-MD',
  OWNER_NAME: process.env.OWNER_NAME || 'Cephus🎮',

  // Your number, country code first, digits only (no + or spaces).
  // Several owners: separate with commas, e.g. "254700000001,254700000002"
  OWNER_NUMBER: (process.env.OWNER_NUMBER || '254791215519')
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean),

  // --- Login ------------------------------------------------
  // Option A: pairing code. Put the bot's WhatsApp number here
  // (country code first, digits only). The code shows in the console.
  PAIR_NUMBER: process.env.PAIR_NUMBER || '',

  // Option C: pairing page. While the bot is not linked yet, it opens a small web
  // page where you type your number and get the code. It closes once linked.
  PAIR_PAGE: (process.env.PAIR_PAGE || 'true') === 'true',
  ENGINE: (process.env.ENGINE || 'lucky').toLowerCase(), // anti-delete, .vv, .vv2: "lucky" (as in Lucky MD) or "nova"
  PANEL_PASSWORD: process.env.PANEL_PASSWORD || '', // set a password to enable the panel's "Log out & re-link" button
  PAIR_PAGE_PORT: Number(process.env.PAIR_PAGE_PORT || 3000),

  // Updates from GitHub (.update command). For a PRIVATE repo, put a read-only token in GITHUB_TOKEN
  // (Katabump variable) - never write it in this file.
  GITHUB_REPO: process.env.GITHUB_REPO || 'Cephus254/Nova-MD',
  GITHUB_BRANCH: process.env.GITHUB_BRANCH || 'main',
  GITHUB_TOKEN: process.env.GITHUB_TOKEN || '',

  // Option B: session ID (starts with NOVA~). Leave empty if you
  // use a pairing code or QR code. Owner command .getsession makes one.
  SESSION_ID: process.env.SESSION_ID || '',

  // Shown in the menu
  COUNTRY: process.env.COUNTRY || 'Kenya',
  COUNTRY_FLAG: process.env.COUNTRY_FLAG || '🇰🇪',

  // --- Behaviour --------------------------------------------
  PREFIX: process.env.PREFIX || '.',
  MODE: process.env.MODE || 'public', // 'public' = everyone, 'private' = owner only
  AUTO_READ: (process.env.AUTO_READ || 'false') === 'true',
  // (these can also be changed from WhatsApp: .autostatus on/off)
  AUTO_VIEW_STATUS: (process.env.AUTO_VIEW_STATUS || 'false') === 'true',
  ANDROID_IDENTITY: (process.env.ANDROID_IDENTITY || 'true') === 'true', // appear as Android (view-once media), only on Baileys 7
  ALWAYS_ONLINE: (process.env.ALWAYS_ONLINE || 'true') === 'true',

  // --- Anti-delete / view-once ------------------------------
  // Deleted messages (chats, groups and statuses) are sent to the owner's chat.
  // Can also be switched with the owner command: .antidelete on | off
  ANTI_DELETE: (process.env.ANTI_DELETE || 'true') === 'true',
  // Photos, videos and voice notes bigger than this are not saved for recovery.
  CACHE_MEDIA_MAX_MB: Number(process.env.CACHE_MEDIA_MAX_MB || 15),
  TIMEZONE: process.env.TIMEZONE || 'Africa/Nairobi',

  // --- Truth or dare ----------------------------------------
  // Rating of the online questions: 'pg' (clean), 'pg13' or 'r'.
  // The built-in fallback lists are always clean.
  TD_RATING: process.env.TD_RATING || 'pg',

  // Footer shown under the menu
  FOOTER: process.env.FOOTER || 'Powered by NOVA-MD',
};
