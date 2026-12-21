// Tiny JSON store for settings that must survive restarts
// (bot mode, per-group antilink / welcome switches).
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'data');
const FILE = path.join(DIR, 'settings.json');

let data = { mode: null, groups: {} };

try {
  fs.mkdirSync(DIR, { recursive: true });
  if (fs.existsSync(FILE)) data = { ...data, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
} catch (e) {
  console.error('[store] could not read settings, starting fresh:', e.message);
}

const save = () => {
  try {
    fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
  } catch (e) {
    console.error('[store] could not save settings:', e.message);
  }
};

module.exports = {
  getMode: (fallback) => data.mode || fallback,
  setMode(mode) {
    data.mode = mode;
    save();
  },
  getSetting: (key, fallback) => (data.settings && key in data.settings ? data.settings[key] : fallback),
  setSetting(key, value) {
    data.settings = { ...(data.settings || {}), [key]: value };
    save();
  },
  getGroup: (jid) => data.groups[jid] || {},
  setGroup(jid, patch) {
    data.groups[jid] = { ...(data.groups[jid] || {}), ...patch };
    save();
  },
};
