// ---- supervisor: lets .update restart the bot by itself (exit code 42) and roll back a bad update ----
if (!process.env.NOVA_CHILD) {
  const { spawn } = require('child_process');
  const fs = require('fs');
  const path = require('path');
  const run = () => {
    const child = spawn(process.execPath, [__filename, ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, NOVA_CHILD: '1' } });
    const stop = (sig) => () => child.kill(sig);
    process.once('SIGTERM', stop('SIGTERM'));
    process.once('SIGINT', stop('SIGINT'));
    child.on('exit', (code, signal) => {
      process.removeAllListeners('SIGTERM');
      process.removeAllListeners('SIGINT');
      let testing = false;
      try { testing = !!JSON.parse(fs.readFileSync(path.join(__dirname, '.update-state.json'), 'utf8')).pending; } catch {}
      if (code === 42 || (testing && code)) return setTimeout(run, 1000);
      process.exit(code === null ? 1 : code);
    });
  };
  run();
}
if (!process.env.NOVA_CHILD) return;
const updater = require('./lib/updater');
if (updater.guard() === 'rolledback') process.exit(updater.RESTART_CODE);

const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  Browsers,
  BufferJSON,
  jidNormalizedUser,
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const qrcode = require('qrcode-terminal');

const config = require('./set');
const store = require('./lib/store');
const settings = require('./lib/settings');
const antidelete = require('./lib/antidelete');
const activity = require('./lib/activity');
const health = require('./lib/health');
const names = require('./lib/names');
const inbox = require('./lib/inbox');
const viewonce = require('./lib/viewonce');
const scheduler = require('./lib/scheduler');
global.__nova = global.__nova || { reconnects: [], lastError: '' };
const luckyAD = config.ENGINE === 'lucky' ? require('./lucky/commands/antidelete') : null;
global.__novaViewOnceAuto = !!luckyAD; // Nova's own view-once forwarding replaces the one inside the Lucky anti-delete file
const pairpage = require('./lib/pairpage');
const statusLib = require('./lib/status');
const mediaLib = require('./lib/media');
const { commands } = require('./lib/loader');
const { SESSION_DIR, restoreSession, clearSession, isLinkedCreds, restoreCredsBackup, backupCreds, makeCredsSaver } = require('./lib/session');
const { num, sameUser, sleep, getText, getContextInfo, pick } = require('./lib/utils');

const logger = pino({ level: 'silent' });
const startedAt = Date.now();
health.hookConsole();

// ---------- helpers ----------------------------------------------------

// A participant may be listed under id, lid or phoneNumber depending on the
// WhatsApp account, so check all of them against the person we are testing.
const matchesParticipant = (p, jid) => [p.id, p.lid, p.phoneNumber].some((x) => x && sameUser(x, jid));

const isAdminIn = (metadata, jid) => !!metadata && !!jid && metadata.participants.some((p) => p.admin && matchesParticipant(p, jid));

const LINK_RE = /chat\.whatsapp\.com\/[A-Za-z0-9]{10,}/i;
const REACTIONS = ['❤️', '🔥', '😂', '👍', '😮', '🙏', '🎉', '💯', '😎', '✨'];

const fillTemplate = (tpl, vars) => tpl.replace(/\{(user|group|desc)\}/g, (_, k) => vars[k] ?? '');

const lastAutoReply = new Map(); // chat -> time, so the bot never spams
const pmWarned = new Set();

// ---------- main -------------------------------------------------------

let failures = 0;
let conflicts = 0;

// start() with a safety net: if starting fails (network down, etc.) try again instead of dying.
function safeStart() {
  start().catch((e) => {
    console.error('[bot] start failed:', e.message);
    setTimeout(safeStart, Math.min(30000, 3000 * ++failures));
  });
}

async function start() {
  restoreSession();
  restoreCredsBackup();

  const { state, saveCreds: rawSaveCreds } = await useMultiFileAuthState(SESSION_DIR);
  const saveCreds = makeCredsSaver(state, BufferJSON, rawSaveCreds);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));

  const sock = makeWASocket({
    version,
    logger,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
    // KnightBot pairs as web, then appears as Android: WhatsApp only delivers view-once media to
    // Android identities. Only used when this Baileys version has Browsers.android.
    browser: config.ANDROID_IDENTITY && isLinkedCreds(state.creds) && Browsers.android ? Browsers.android('13') : Browsers.ubuntu('Chrome'),
    markOnlineOnConnect: config.ALWAYS_ONLINE,
    keepAliveIntervalMs: 10000,
    connectTimeoutMs: 60000,
    defaultQueryTimeoutMs: 60000,
    retryRequestDelayMs: 500,
    syncFullHistory: false,
    getMessage: health.getMessage,
    msgRetryCounterCache: health.retryCache,
  });

  sock.ev.on('creds.update', saveCreds);

  // v13: sends to the bot's own number ("Message yourself") fail with bad-request on some accounts
  // (WhatsApp wants the LID form). Learn the working self-chat id from real messages and fall back
  // between the forms. Also fixes the Lucky files, which send to <number>@s.whatsapp.net.
  {
    const rawSend = sock.sendMessage.bind(sock);
    const digits = (j) => String(j || '').split('@')[0].split(':')[0];
    const norm = (j) => { const [u, d] = String(j || '').split('@'); return u.split(':')[0] + '@' + d; };
    const mine = () => [digits(sock.user?.id), digits(sock.user?.lid)].filter(Boolean);
    sock.sendMessage = async (jid, content, opts) => {
      const isSelf = typeof jid === 'string' && /@(s\.whatsapp\.net|lid)$/.test(jid) && mine().includes(digits(jid));
      if (!isSelf) return rawSend(jid, content, opts);
      const cands = [];
      const add = (j) => { if (j && !cands.includes(j)) cands.push(j); };
      add(health.getSelfChat());
      add(jid);
      if (sock.user?.lid) add(norm(sock.user.lid));
      if (sock.user?.id) add(digits(sock.user.id) + '@s.whatsapp.net');
      let err;
      for (const c of cands) {
        try {
          const r = await rawSend(c, content, opts);
          if (c !== health.getSelfChat()) health.setSelfChat(c);
          return r;
        } catch (e) {
          err = e;
          if (!/bad-request/i.test(String(e?.message))) throw e;
        }
      }
      console.log(`[send] could not reach your own chat. Tried: ${cands.join(', ')} -> ${err?.message}`);
      throw err;
    };
    sock.ev.on('messages.upsert', ({ messages }) => {
      for (const m of messages || []) {
        const j = m.key?.remoteJid;
        if (m.key?.fromMe && j && /@(s\.whatsapp\.net|lid)$/.test(j) && mine().includes(digits(j)) && health.getSelfChat() !== j) {
          health.setSelfChat(j);
          console.log(`[bot] own chat id learned (${j.endsWith('@lid') ? 'lid' : 'number'})`);
        }
      }
    });
  }

  // Keep-alive: a heartbeat shows the bot as online, and a watchdog restarts the connection
  // if it has gone quiet (a half-dead connection never reports "close" by itself).
  let lastSignal = Date.now();
  let lastPresence = 0;
  let opened = false;
  let ended = false;
  const restart = (why) => {
    if (ended) return;
    ended = true;
    clearInterval(heartbeat);
    clearInterval(zombieCheck);
    global.__nova.reconnects.push(Date.now());
    console.log(`[bot] ${why}. Reconnecting...`);
    try {
      sock.ev.removeAllListeners();
      sock.end(undefined);
    } catch {
      /* already closed */
    }
    const wait = Math.min(30000, 3000 * ++failures);
    setTimeout(() => safeStart(), wait);
  };
  const heartbeat = setInterval(async () => {
    if (!opened) {
      if (Date.now() - lastSignal > 3 * 60 * 1000) restart('no connection after 3 minutes');
      return;
    }
    try {
      // v16: like KnightBot, no custom ping query (the library's own keep-alive does that). Only refresh presence.
      if (config.ALWAYS_ONLINE && Date.now() - lastPresence > 4 * 60 * 1000) {
        lastPresence = Date.now();
        await sock.sendPresenceUpdate('available');
      }
      lastSignal = Date.now();
    } catch {
      if (Date.now() - lastSignal > 4 * 60 * 1000) restart('connection stopped answering');
    }
  }, 60 * 1000);
  heartbeat.unref();
  health.setOnTrouble(() => restart('repairing the encryption sessions'));
  // "Zombie" connection: looks open but nothing arrives any more (Baileys issue #2331).
  // Any event from WhatsApp (messages, receipts, presence) proves it is alive.
  let lastEvent = Date.now();
  sock.ev.process(() => {
    lastEvent = Date.now();
  });
  const zombieCheck = setInterval(() => {
    if (opened && !ended && Date.now() - lastEvent > 60 * 60 * 1000) {
      lastEvent = Date.now();
      restart('nothing received from WhatsApp for 60 minutes (stuck connection)');
    }
  }, 60 * 1000);
  zombieCheck.unref();
  sock.ev.on('messages.upsert', ({ messages }) => {
    lastSignal = Date.now();
    for (const m of messages) health.remember(m);
  });

  pairpage.setSocket(sock);
  // "registered" can stay false even after linking, so also look for the account (creds.me).
  const isLinked = () => isLinkedCreds(sock.authState.creds);
  pairpage.start(); // the panel website stays up after linking and shows the status
  pairpage.setInfo(() => ({ startedAt, commands: new Set([...commands.values()]).size, mode: store.getMode(config.MODE) }));
  // "Log out & re-link" button of the panel (only works when PANEL_PASSWORD is set)
  pairpage.setRelink(async () => {
    try {
      sock.ev.removeAllListeners(); // so the logout below is not treated as an accident
    } catch {
      /* not important */
    }
    try {
      await sock.logout();
    } catch {
      /* already logged out */
    }
    clearSession();
    restart('re-link requested from the panel');
  });

  let pairingRequested = false;

  // ---------- connection ----------
  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      pairpage.setReady(true);
      const pairNumber = (config.PAIR_NUMBER || '').replace(/\D/g, '');
      if (pairNumber && !isLinked()) {
        if (!pairingRequested) {
          pairingRequested = true;
          try {
            await sleep(1500);
            const code = await sock.requestPairingCode(pairNumber);
            const pretty = code?.match(/.{1,4}/g)?.join('-') || code;
            console.log('\n==============================================');
            console.log(`  PAIRING CODE:  ${pretty}`);
            console.log('  WhatsApp > Linked devices > Link with phone number');
            console.log('==============================================\n');
          } catch (e) {
            pairingRequested = false;
            console.error('[pair] could not get a pairing code:', e.message);
          }
        }
      } else if (!pairNumber) {
        console.log('\nScan this QR code in WhatsApp > Linked devices:\n');
        qrcode.generate(qr, { small: true });
      }
    }

    if (connection === 'open') {
      if (updater.pending()) setTimeout(() => updater.markHealthy(), 90 * 1000).unref?.();
      opened = true;
      failures = 0;
      conflicts = 0;
      lastSignal = Date.now();
      lastEvent = Date.now();
      setTimeout(backupCreds, 15000).unref();
      scheduler.start(sock);
      pairpage.stop();
      pairpage.setOnline(true);
      console.log(`[bot] ${settings.botName()} connected as ${num(sock.user.id)} (Baileys ${(() => { try { return JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'node_modules', '@whiskeysockets', 'baileys', 'package.json'), 'utf8')).version; } catch { return '?'; } })()}, identity ${config.ANDROID_IDENTITY && Browsers.android ? 'android' : 'web'})`);
      try {
        const self = jidNormalizedUser(sock.user.id);
        // v16: a reconnect is not news; tell the owner at most once per 30 minutes
        if (Date.now() - (global.__lastOnlineNote || 0) < 30 * 60 * 1000) throw new Error('skip');
        global.__lastOnlineNote = Date.now();
        await sock.sendMessage(self, {
          text:
            `✅ *${settings.botName()}* is online.\n` +
            `Prefix: ${settings.prefix()}\nMode: ${store.getMode(config.MODE)}\n` +
            `Type ${settings.prefix()}menu to see commands.`,
        });
      } catch {
        /* not important */
      }
      if (health.takeHealedNotice()) {
        sock
          .sendMessage(jidNormalizedUser(sock.user.id), {
            text: `🔧 *Self-repair done.* Some messages could not be read (the encryption sessions were out of step), so I reset them. Your login was kept. If a command got no reply just now, send it again.`,
          })
          .catch(() => {});
      }
    }

    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      const why = String(lastDisconnect?.error?.message || '');
      if (code === 440 || code === DisconnectReason.connectionReplaced || /conflict|replaced/i.test(why)) {
        conflicts++;
        console.log(`[bot] this login is open somewhere else too (conflict ${conflicts}/3). Two copies of the bot on one login break each other.`);
        if (conflicts >= 3) {
          console.log('[bot] giving up reconnecting. Stop the other copy (another server, a second Katabump app, WhatsApp Web) and restart this one.');
          ended = true;
          clearInterval(heartbeat);
          return;
        }
        opened = false;
        ended = false;
        failures = Math.max(failures, 10); // wait about 30 seconds
        return restart('conflict, waiting before trying again');
      }
      if (code === DisconnectReason.loggedOut) {
        console.log('[bot] logged out from WhatsApp. Clearing session. Restart to pair again.');
        clearSession();
        process.exit(1);
      }
      opened = false;
      pairpage.setOnline(false);
      // v15.2: a 500 from the server is NOT fixed by deleting our sessions (that made a loop). Just reconnect.
      // The decrypt-failure counter in lib/health.js still repairs when messages really cannot be read.
      restart(`connection closed (code ${code})`);
    }
  });

  // ---------- welcome / goodbye ----------
  sock.ev.on('group-participants.update', async ({ id, participants, action }) => {
    try {
      const g = store.getGroup(id);
      const wantWelcome = action === 'add' && g.welcome;
      const wantBye = action === 'remove' && g.goodbye;
      if (!wantWelcome && !wantBye) return;

      const metadata = await sock.groupMetadata(id);
      const jids = participants.map((p) => (typeof p === 'string' ? p : p.id));
      const vars = {
        user: jids.map((j) => '@' + num(j)).join(', '),
        group: metadata.subject,
        desc: metadata.desc || '',
      };
      const text = wantWelcome
        ? fillTemplate(g.welcomeText || '👋 Welcome {user} to *{group}*!\n\n{desc}\n\nType ' + settings.prefix() + 'menu to see what I can do.', vars)
        : fillTemplate(g.goodbyeText || '👋 Goodbye {user}. We will miss you in *{group}*.', vars);
      await sock.sendMessage(id, { text: text.trim(), mentions: jids });
    } catch (e) {
      console.error('[welcome]', e.message);
    }
  });

  // ---------- calls ----------
  sock.ev.on('call', async (calls) => {
    if (!settings.flag('anticall')) return;
    for (const c of calls) {
      if (c.status !== 'offer') continue;
      try {
        await sock.rejectCall(c.id, c.from);
        await sock.sendMessage(c.from, { text: `📵 Calls to this number are not accepted. Please send a message instead.` });
      } catch (e) {
        console.error('[anticall]', e.message);
      }
    }
  });

  // ---------- messages ----------
  // v13+: Baileys 7 can deliver senders as @lid ids; use the phone-number form when WhatsApp gives it.
  const fixKey = (m) => {
    const k = m?.key;
    if (!k) return;
    if (k.remoteJid && k.remoteJid.endsWith('@lid') && k.remoteJidAlt) k.remoteJid = k.remoteJidAlt;
    if (k.participant && k.participant.endsWith('@lid') && k.participantAlt) k.participant = k.participantAlt;
  };
  // Edited messages: send the owner "before / after" (setting .antiedit, default on).
  const notifyEdit = async (id, edited, m) => {
    if (!id || !store.getSetting('antiedit', true)) return;
    const e = inbox.onEdit(id, edited?.message || edited, m);
    if (!e) return;
    const number = String(e.sender).split('@')[0].split(':')[0];
    const where = e.chat?.endsWith('@g.us') ? await sock.groupMetadata(e.chat).then((g) => g.subject).catch(() => 'a group') : 'private chat';
    await sock
      .sendMessage(jidNormalizedUser(sock.user.id), {
        text:
          `✏️ *Edited message*\n👤 ${e.name ? e.name + ' ' : ''}@${number}\n💬 ${where}\n🕒 ${new Date().toLocaleString('en-GB', { timeZone: config.TIMEZONE, hour12: true })}\n\n` +
          `*Before:* ${e.before === null ? '(was not saved)' : e.before || '(no text)'}\n*After:* ${e.after || '(no text)'}`,
      })
      .catch(() => {});
  };
  sock.ev.on('messages.update', (updates) => {
    for (const u of updates || []) {
      const ed = u.update?.message?.editedMessage?.message;
      if (ed && !u.key?.fromMe && u.key?.remoteJid !== 'status@broadcast') notifyEdit(u.key.id, ed, { key: u.key });
    }
  });
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    for (const m of messages) {
      fixKey(m);
      names.remember(m);
      try {
        inbox.remember(m);
        const pm = m.message?.protocolMessage;
        if (pm?.type === 0) inbox.onDelete(m);
        if (pm?.type === 14 && pm.editedMessage && !m.key.fromMe && m.key.remoteJid !== 'status@broadcast') notifyEdit(pm.key?.id, pm.editedMessage, m);
        if (luckyAD) viewonce.onArrival(sock, m);
      } catch (e) {
        console.log('[extras]', e.message);
      }
      if (m.key?.remoteJid === 'status@broadcast' && !m.key.fromMe && process.env.STATUS_DEBUG !== 'off') {
        const who = String(m.key.participant || '?').split('@')[0];
        if (m.message?.protocolMessage?.type === 0) console.log(`[status] DELETE by ${who} (${type})`);
        else if (m.message) console.log(`[status] new from ${who} (${type}, ${Object.keys(m.message)[0]})`);
      }
    }
    if (type !== 'notify') {
      // v13: "append" messages (arrived while reconnecting) were dropped, so a later delete had no copy.
      // Save recent ones for anti-delete; never run them as commands.
      for (const m of messages) {
        try {
          if (!m.message || m.key?.fromMe || m.message.protocolMessage) continue;
          const ts = Number(m.messageTimestamp?.low ?? m.messageTimestamp ?? 0);
          if (ts && Date.now() / 1000 - ts > 3600) continue;
          if (luckyAD) luckyAD.storeMessage(sock, m).catch(() => {});
          else antidelete.remember(sock, m);
        } catch (e) {}
      }
      if (type !== 'append') console.log(`[in] ignored (type "${type}")`);
      return;
    }

    for (const m of messages) {
      try {
        if (!m.message) continue;
        const from = m.key.remoteJid;
        if (!from) continue;

        // ENGINE "lucky": anti-delete exactly as in Lucky MD (saves each message, restores it when deleted).
        if (luckyAD) {
          if (m.message?.protocolMessage?.type === 0) {
            luckyAD.handleMessageRevocation(sock, m).catch((e) => console.error('[antidelete]', e.message));
            continue;
          }
          luckyAD.storeMessage(sock, m).catch((e) => console.error('[antidelete]', e.message));
        }

        // Someone deleted a message (or status): send the saved copy to the owner.
        const revokedId = luckyAD ? null : antidelete.idFromUpsert(m);
        if (revokedId) {
          const deleter = m.key.participant || (m.key.fromMe ? null : from);
          antidelete
            .report(sock, revokedId, deleter, { from, sender: m.key.participant || from, pushName: m.pushName })
            .catch((e) => console.error('[antidelete]', e.message));
          continue;
        }

        // Keep a copy (and its media) so it can be recovered later.
        try {
          if (!luckyAD) antidelete.remember(sock, m);
        } catch (e) {
          console.error('[cache]', e.message);
        }

        if (from === 'status@broadcast') {
          statusLib.onStatus(sock, m);
          continue;
        }
        if (m.key.id?.startsWith('BAE5') && !m.key.fromMe) continue; // other bots

        const isGroup = from.endsWith('@g.us');
        const sender = m.key.fromMe ? jidNormalizedUser(sock.user.id) : m.key.participant || from;
        const text = getText(m.message).trim();
        if (text.startsWith(settings.prefix())) {
          console.log(`[in] ${isGroup ? 'group' : 'private'}${m.key.fromMe ? ' (you)' : ''}: ${text.slice(0, 40)}`);
        }

        if (config.AUTO_READ && !m.key.fromMe) await sock.readMessages([m.key]);

        const isOwner = m.key.fromMe || config.OWNER_NUMBER.some((o) => sameUser(o, sender));

        // Group data is only fetched when needed.
        let metadata = null;
        if (isGroup) {
          metadata = await sock.groupMetadata(from).catch(() => null);
          activity.count(from, num(sender));
        }

        const g = isGroup ? store.getGroup(from) : {};
        const botIsAdmin = isGroup && (isAdminIn(metadata, sock.user.id) || isAdminIn(metadata, sock.user.lid));
        const senderIsAdmin = isAdminIn(metadata, sender);

        // ----- group protection (only acts when the bot is admin) -----
        if (isGroup && metadata && botIsAdmin && !senderIsAdmin && !isOwner) {
          const ctx = getContextInfo(m.message);
          const tooManyTags = (ctx?.mentionedJid?.length || 0) >= 6;
          const rules = [
            [g.antilink && text && LINK_RE.test(text), '🚫 group links are not allowed here.'],
            [g.antitag && tooManyTags, '🚫 mass tagging is not allowed here.'],
            [g.antigroupmention && m.message.groupStatusMentionMessage, '🚫 group mentions are not allowed here.'],
          ];
          const hit = rules.find(([bad]) => bad);
          if (hit) {
            await sock.sendMessage(from, { delete: m.key });
            await sock.sendMessage(from, { text: `@${num(sender)} ${hit[1]}`, mentions: [sender] });
            continue;
          }
        }

        // ----- auto sticker -----
        if (isGroup && g.autosticker && !m.key.fromMe) {
          const info = mediaLib.describe(m.message);
          if (info && info.kind === 'image' && !info.viewOnce) {
            try {
              const sticker = require('./lib/sticker');
              const buffer = await mediaLib.download(sock, m);
              await sock.sendMessage(from, { sticker: await sticker.fromImage(buffer, { pack: settings.botName(), author: config.OWNER_NAME }) }, { quoted: m });
            } catch (e) {
              console.error('[autosticker]', e.message);
            }
          }
        }

        // ----- auto react -----
        if (settings.flag('autoreact') && !m.key.fromMe && Math.random() < 0.5) {
          sock.sendMessage(from, { react: { text: pick(REACTIONS), key: m.key } }).catch(() => {});
        }

        // ----- private chats: PM blocker -----
        const allowed = store.getSetting('allowed', []);
        const isAllowed = allowed.some((a) => sameUser(a, sender));
        if (!isGroup && !isOwner && !m.key.fromMe && settings.flag('pmblocker') && !isAllowed) {
          if (!pmWarned.has(sender)) {
            pmWarned.add(sender);
            await sock.sendMessage(from, { text: '🚫 This number does not accept private messages. You are being blocked.' });
            await sleep(1500);
            await sock.updateBlockStatus(sender, 'block').catch(() => {});
          }
          continue;
        }

        // ----- command -----
        const prefix = settings.prefix();
        if (!text.startsWith(prefix)) {
          // ----- auto reply to keywords -----
          if (text && !m.key.fromMe && settings.flag('autoreplyOn', true)) {
            const rules = store.getSetting('autoreplies', {});
            const lower = text.toLowerCase();
            const word = Object.keys(rules).find((k) => new RegExp(`(^|\\W)${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\W|$)`, 'i').test(lower));
            const last = lastAutoReply.get(from) || 0;
            if (word && Date.now() - last > 10000) {
              lastAutoReply.set(from, Date.now());
              await sock.sendMessage(from, { text: rules[word] }, { quoted: m });
            }
          }
          continue;
        }

        const [rawName, ...args] = text.slice(prefix.length).trim().split(/\s+/);
        const cmd = commands.get((rawName || '').toLowerCase());
        if (!cmd) {
          console.log(`[in] unknown command: ${rawName}`);
          continue;
        }

        const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: m });

        if (store.getMode(config.MODE) === 'private' && !isOwner && !isAllowed) {
          console.log('[in] ignored: bot is in private mode and this sender is not allowed');
          continue;
        }
        if (isGroup && !m.key.fromMe && !isOwner && scheduler.isQuiet()) continue;
        if (cmd.owner && !isOwner) return void (await reply('👑 Owner only command.'));
        if (cmd.group && !isGroup) return void (await reply('👥 This command works in groups only.'));

        if (cmd.admin && !isOwner && !senderIsAdmin) {
          await reply('⚠️ Only group admins can use this command.');
          continue;
        }
        if (cmd.botAdmin && !botIsAdmin) {
          await reply('⚠️ Make me a group admin first, then try again.');
          continue;
        }

        await cmd.run({
          sock,
          m,
          from,
          sender,
          isGroup,
          isOwner,
          metadata,
          text,
          args,
          prefix,
          commandName: cmd.name,
          pushName: m.pushName,
          reply,
          startedAt,
        });
      } catch (e) {
        global.__nova.lastError = String(e?.message || e).slice(0, 120);
        console.error('[message]', e);
      }
    }
  });

  // ---------- deletions that arrive as message updates ----------
  sock.ev.on('messages.update', async (updates) => {
    for (const u of updates) {
      const id = luckyAD ? null : antidelete.idFromUpdate(u);
      if (id) {
        antidelete
          .report(sock, id, u.key?.participant, { from: u.key?.remoteJid, sender: u.key?.participant || u.key?.remoteJid })
          .catch((e) => console.error('[antidelete]', e.message));
      }
    }
  });

  return sock;
}

process.on('unhandledRejection', (e) => {
  // "bad-request" comes from WhatsApp refusing a retry for a message the bot could not decrypt
  // (usually one sent while the bot was offline). It is harmless, so keep the log short.
  if (e && e.message === 'bad-request') return console.log('[bot] skipped one message it could not decrypt (harmless)');
  global.__nova.lastError = String(e?.message || e).slice(0, 120);
  console.error('[unhandledRejection]', e);
});
process.on('uncaughtException', (e) => console.error('[uncaughtException]', e));

safeStart();
