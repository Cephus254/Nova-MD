// Loads every file in /commands. A command file exports an array of:
// { name, aliases?, category, desc, group?, admin?, botAdmin?, owner?, run(ctx) }
const fs = require('fs');
const path = require('path');

const commands = new Map(); // name or alias -> command
const list = []; // unique commands, for the menu

const config = require('../set');
const dir = path.join(__dirname, '..', 'commands');

for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
  try {
    const defs = require(path.join(dir, file));
    for (const cmd of defs) {
      if (cmd.engine && cmd.engine !== config.ENGINE) continue; // anti-delete / view-once: Lucky or Nova version
      list.push(cmd);
      commands.set(cmd.name, cmd);
      for (const alias of cmd.aliases || []) commands.set(alias, cmd);
    }
  } catch (e) {
    console.error(`[loader] failed to load ${file}:`, e.message);
  }
}

console.log(`[loader] ${list.length} commands loaded`);

module.exports = { commands, list };
