const fs = require('fs');
const path = require('path');
const config = require('../set');

const SESSION_DIR = path.join(__dirname, '..', 'session');

// If SESSION_ID (NOVA~<base64 of creds.json>) is set and there is no saved
// login yet, turn it into session/creds.json so Baileys can resume it.
function restoreSession() {
  fs.mkdirSync(SESSION_DIR, { recursive: true });
  const credsPath = path.join(SESSION_DIR, 'creds.json');
  if (fs.existsSync(credsPath)) return;

  const id = (config.SESSION_ID || '').trim();
  if (!id) return;

  try {
    const raw = id.replace(/^NOVA~/, '');
    const json = Buffer.from(raw, 'base64').toString('utf8');
    JSON.parse(json); // validate before writing
    fs.writeFileSync(credsPath, json);
    console.log('[session] restored login from SESSION_ID');
  } catch {
    console.error('[session] SESSION_ID is not valid, ignoring it');
  }
}

function clearSession() {
  fs.rmSync(SESSION_DIR, { recursive: true, force: true });
}

// Is this login really linked? "registered" can stay false even after linking, so also accept
// an account id (creds.me). A pending pairing code sets a placeholder me with the name "~".
const isLinkedCreds = (creds) => !!(creds && (creds.registered || (creds.me?.id && creds.me.name !== '~')));

const CREDS = path.join(SESSION_DIR, 'creds.json');
const BACKUP = path.join(SESSION_DIR, 'creds.backup.json');

const readCreds = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

// A conflict or crash in the middle of a write can leave creds.json empty or "not registered"
// (Baileys issue #2962). The bot then looks connected but never decrypts anything. We keep a
// copy of the last good linked login and put it back when creds.json is damaged.
function restoreCredsBackup() {
  fs.mkdirSync(SESSION_DIR, { recursive: true });
  const current = readCreds(CREDS);
  if (isLinkedCreds(current)) return;
  const backup = readCreds(BACKUP);
  if (isLinkedCreds(backup)) {
    fs.copyFileSync(BACKUP, CREDS);
    console.log('[session] creds.json was damaged or unlinked, restored your login from the backup copy');
  }
}

// Call once connected: keeps creds.backup.json equal to the last known good login.
function backupCreds() {
  try {
    if (isLinkedCreds(readCreds(CREDS))) fs.copyFileSync(CREDS, BACKUP);
  } catch {
    /* not important */
  }
}

// Replaces saveCreds: writes atomically (temp file, then rename) and never lets an unlinked
// login overwrite a linked one.
function makeCredsSaver(state, BufferJSON, fallbackSave) {
  return async () => {
    try {
      if (!BufferJSON) return fallbackSave();
      if (!isLinkedCreds(state.creds) && isLinkedCreds(readCreds(CREDS))) {
        console.log('[session] refused to overwrite your linked login with an unlinked one');
        return;
      }
      const tmp = `${CREDS}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state.creds, BufferJSON.replacer));
      fs.renameSync(tmp, CREDS);
    } catch (e) {
      console.error('[session] could not save creds:', e.message);
    }
  };
}

module.exports = { SESSION_DIR, restoreSession, clearSession, isLinkedCreds, restoreCredsBackup, backupCreds, makeCredsSaver };
