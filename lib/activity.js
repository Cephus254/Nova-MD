// Counts messages per member of each group (for .groupstats and .myactivity).
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'data');
const FILE = path.join(DIR, 'activity.json');

let data = {};
try {
  fs.mkdirSync(DIR, { recursive: true });
  if (fs.existsSync(FILE)) data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
} catch {
  data = {};
}

let timer = null;
const save = () => {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    fs.writeFile(FILE, JSON.stringify(data), () => {});
  }, 30000);
  timer.unref();
};

function count(group, user) {
  const g = (data[group] ||= { total: 0, users: {} });
  g.total++;
  g.users[user] = (g.users[user] || 0) + 1;
  save();
}

const get = (group) => data[group] || { total: 0, users: {} };

module.exports = { count, get };
