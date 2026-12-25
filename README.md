# NOVA-MD

A WhatsApp bot built on [Baileys](https://github.com/WhiskeySockets/Baileys) (multi-device) with 120+ commands:
downloads, stickers, text effects, AI, group admin tools, anti-delete and more.

> This is an unofficial bot. WhatsApp can ban numbers that use unofficial clients.
> Use a spare number, not your main one.

## Deploy on Katabump

1. Create a server on [katabump.com](https://katabump.com) using the **Node.js** option.
2. Upload every file in this folder (or the ZIP, then extract it) to the server's file manager.
   Do **not** upload a `node_modules`, `session` or `data` folder.
3. Open `set.js` and optionally set `PAIR_NUMBER` to the number the bot will run on (country code first, digits only).
   `OWNER_NUMBER` and `OWNER_NAME` are already set.
4. Main file: `index.js`. The panel normally runs `npm install` itself; if not, run it in the console.
   (First install takes a while because of the `sharp` image library.)
5. Start the server, then link WhatsApp in **one** of these ways:
   - **Pairing page:** open the address the console prints (`http://<your-server-address>:<port>`; find the
     address and port in the Katabump panel's Network tab), type your number, and the code appears on screen.
   - **Console code:** if `PAIR_NUMBER` is set, a code like `ABCD-1234` is printed in the console instead.
   - **QR code:** if both are empty, a QR code is printed in the console.
6. On the bot's phone: WhatsApp > Settings > Linked devices > Link a device >
   **Link with phone number instead**, then type the code (it expires in about a minute).
7. The bot messages itself "online". Send `.menu` to test.

The pairing page only exists while the bot is not linked, and closes by itself once WhatsApp connects.
Turn it off with `PAIR_PAGE` = `false` in `set.js`. If the host does not expose a public port, use the console code.
Free Katabump servers must be renewed from the dashboard every few days.

## If a download command fails (song, tiktok, video...)

The downloaders use free community services, and YouTube blocks many hosting-server addresses.
So the bot tries several sources in order and gives a clear message if all fail.

1. Send `.checkapi` (owner). It tests every source from your server and shows which ones work.
2. Sources are listed in `lib/providers.js`. Delete dead ones, or add new ones by copying a line.
3. For YouTube, the last fallback is `yt-dlp`, which the bot downloads by itself on first use.

If **everything** shows ❌, the server's address is probably blocked, and no code change fixes that.
Try another host, or add a different source.

## Commands

Send `.menu` for the menu (bot info with country, time and date, then a numbered category list; the full list is
behind "Read more"). `.menu 5` or `.menu media` opens one category, `.menu song` explains one command.
Change the country shown in `set.js` (`COUNTRY`, `COUNTRY_FLAG`).

| Category | Commands |
| --- | --- |
| General | menu, list, ping, alive, runtime, owner, sticker, crop, take, simage, attp, getpp, github, qr, ssweb, tts, groupstats, myactivity |
| AI | ai, imagine, gptimage |
| Admin | tagall, hidetag, kick, promote, demote, mute, unmute, link, del, groupinfo, antilink, antitag, antigroupmention, autosticker, welcome, goodbye, setwelcome, setgoodbye, warn, resetwarn |
| Owner | settings, fixsession, mode, setprefix, setbotname, setbotpp, setmenuimage, antidelete, antiviewonce, autostatus, autoreact, anticall, pmblocker, allow, block, unblock, cleanprekeys, checkapi, restart, getsession |
| Media | song (play, music), ytvideo, tiktok, tiktokaudio, instagram, facebook, pinterest, lyrics |
| Fun | joke, quote, 8ball, flip, dice, truth, dare, td, compliment, flirt, insult, ship, rate, hacklove, fact, riddle, rps, slot, meme, memesearch |
| Utility | calc, time, say, id, translate, weather, bible, biblelist, quran, autoreply, vv (viewonce, ok, wow), vv2 |
| Anime | waifu, neko, megumin, shinobu, random |
| Textmaker | neon, fire, ice, glitch, hacker, matrix, metallic, purple, sand, snow, thunder, light, devil, blackpink, arena, 1917, impressive, leaves |

Admin commands need the sender to be a group admin, and most need the bot to be an admin too.

### Restored messages (anti-delete) and anti-view-once

When someone deletes a message or status, the saved copy is sent to your chat in a report box: sender name and number,
who deleted it (if someone else), the chat (private, group name or status), the type, the time sent and the time deleted,
ending with "message restored • Powered by Claude". Deletions you make yourself are ignored.
The bot saves media the moment it arrives, so a status deleted before you saw it is still recovered.
It must be online when the message arrives. Saved media is kept for 24 hours.
`.antidelete on` / `.antidelete off` switches it.

**Not seeing any reports?** Reports go to `OWNER_NUMBER` - if the bot runs on your own number, that is your
**"Message yourself"** chat. Use `.antidelete test` (sends a sample report) and `.antidelete status` (shows where
reports go, how many messages are saved, deletes noticed and the last error). The bot can only restore messages
it saw arrive while it was online. Saved messages now survive a restart, and if something is deleted that was never
saved you get a short "deleted (not saved)" notice (`.antidelete notices off` to silence it).

With anti-delete on, every **view-once** photo, video or voice note is also sent to you the moment it arrives
(`.antiviewonce on` / `off`), even if it is never opened.

### Auto status

`.autostatus on|off` views your contacts' statuses automatically. `.autostatus react on|off` also reacts to them
(random emoji, or pick one with `.autostatus emoji 💚`).

### View-once (`.vv2`, `.vv`)


Reply to a view-once photo, video or voice note. `.vv2` deletes your command and sends the media to your own chat;
`.vv` posts it in the same chat.

### Notes

- Text effects (`.neon`, `.fire`, ...) use the same ephoto360 effects as Lucky when the optional `mumaker` package installs and
  the service answers. Otherwise Nova draws the effect itself, so the command always works.
- `.lyrics` shows the song details and a link to the lyrics. Lyrics are copyrighted, so they are not copied into the chat.
- `.sticker` and `.crop` work on pictures. Animated stickers and videos are not supported yet.
- `.pmblocker` blocks everyone who messages the bot privately. Only use it on a dedicated bot number.
- Settings changed from WhatsApp (prefix, bot name, toggles) are saved in `data/settings.json`
  and win over `set.js`.

## Settings (`set.js`)

Each setting can also be set as an environment variable with the same name.
`BOT_NAME`, `OWNER_NAME`, `OWNER_NUMBER`, `PAIR_NUMBER`, `SESSION_ID`, `PREFIX`, `MODE` (public/private),
`AUTO_READ`, `AUTO_VIEW_STATUS`, `ALWAYS_ONLINE`, `ANTI_DELETE`, `CACHE_MEDIA_MAX_MB`, `TIMEZONE`, `TD_RATING`.

## Add your own command

Create `commands/mine.js`:

```js
module.exports = [
  {
    name: 'hello',
    aliases: ['hi'],
    category: 'Fun',
    desc: 'Say hello',
    async run({ reply, pushName }) {
      await reply(`Hello ${pushName}!`);
    },
  },
];
```

Restart the bot and it appears in `.menu`. Optional flags: `group: true`, `admin: true`, `botAdmin: true`, `owner: true`.

## Keep your login private

The `session/` folder and any `SESSION_ID` are the keys to the WhatsApp account. Never share them.

MIT licensed. The bundled font (Anton) is under the SIL Open Font License, see `assets/fonts/`.

## Keeping the bot online

- The bot sends a heartbeat every minute, shows as *online* (`ALWAYS_ONLINE` is now `true` by default), and a watchdog restarts the WhatsApp connection if it goes quiet. If starting fails (network down), it retries with a growing delay instead of stopping.
- It cannot keep a *stopped server* alive. If WhatsApp > Linked devices shows "Google Chrome (Ubuntu)" with an old "last active" time, the Katabump server itself is stopped: open the panel, press **Start** (or Restart) and check it is not suspended or expired.
- In the Katabump panel, turn on auto-restart / auto-start if it is offered, and read the console after a crash: the last lines say why it stopped.

## "Active but does not answer" (self-repair)

Symptom: Linked devices shows the bot as *Active*, the panel says *Online*, but commands get no reply and the console is full of `MessageCounterError: Key used already or never filled` / `Failed to decrypt message with any known session`. The saved encryption sessions are out of step.

- **Automatic:** after 12 such failures in 3 minutes the bot deletes the `session-*` / `sender-key-*` files (never `creds.json`), reconnects and tells you in "Message yourself". It does this at most once every 20 minutes.
- **Manual:** send `.fixsession`, or in the panel Files open `session/`, delete everything except `creds.json`, then Restart.
- Like KnightBot, the bot keeps recent messages so WhatsApp can re-send ones that failed to decrypt, and a login open in two places (conflict) is detected instead of the two copies fighting forever. Keep **one** copy of the bot per WhatsApp login.

## Merged from the Lucky files (v8)

- Anti-delete reports now tag the sender and the person who deleted (`@mention`, tappable) and always show "Deleted by".
- `.vv` / `.vv2` use a boxed reveal caption; `.vv2` is delivered to every number in `OWNER_NUMBER` and deletes your command message so nobody sees it.
- `.settings` shows every switch (mode, anti-delete, anti-view-once, auto status, auto react, anti-call, PM blocker, per-group switches).

## Reading the console (v9)

- `[in] private (you): .alive` means the command reached the bot. If you send a command and **no `[in]` line appears**, the bot is not receiving messages (connection or decrypt problem), not ignoring them.
- `[in] unknown command` = wrong command name or prefix. `[in] ignored: ... private mode` = `MODE` is private and the sender is not allowed.
- `connection closed (code 500)` = WhatsApp says "bad session": the bot resets the encryption files once (keeps `creds.json`) and reconnects. `code 503` = WhatsApp server busy, it just retries.
- The pairing page no longer reopens on every reconnect when you are already linked.

## Staying alive like KnightBot (v10)

- **creds.json protection:** a conflict or crash during a write can leave `creds.json` empty or "not registered", and the bot then looks connected but decrypts nothing (Baileys issue #2962). Nova now writes it atomically, never lets an unlinked login overwrite a linked one, and keeps `session/creds.backup.json`, restoring from it automatically at start-up. Keep this file together with `creds.json`.
- **Stuck-connection watchdog:** if WhatsApp sends nothing at all for 20 minutes the connection is rebuilt (issue #2331).
- **Android identity (like KnightBot):** WhatsApp only delivers view-once media to Android identities. With `ANDROID_IDENTITY` on (default) and a Baileys version that has `Browsers.android` (7.x), the linked bot appears as Android. On 6.7.x it is ignored.
- **Optional experiment, Baileys 7:** KnightBot runs `@whiskeysockets/baileys` `7.0.0-rc.9`; Nova runs `^6.7.18`. To try it, change that one line in `package.json` to `"7.0.0-rc.9"`, restart (Katabump reinstalls), and if the bot fails to start or behaves worse, change it back. Not enabled by default because it could not be tested offline.

## The Nova panel website (v11)

The bot serves its own website on the Katabump port (same address as before, `http://<server-address>:<port>`, use `http://`). It no longer closes after you link, so you never get "refused to connect":

- **Not linked:** type your number, get the pairing code (big, with copy button and 60-second countdown).
- **Linked:** shows Online/Reconnecting, uptime, command count and mode. Your number is hidden except the first and last digits.
- **Link a different number / start over:** set `PANEL_PASSWORD` in `set.js` (or as a variable in the panel). The page then shows *Advanced > Log out & re-link*: enter the password, and the bot logs out, wipes the session and shows a fresh code. Wrong passwords are limited (5 tries, then a 15-minute lock). Without a password this button is off.
- Choose a long password and keep the address private. The panel runs on your own server, so nobody else ever holds your login.
- If `SESSION_ID` is set, re-link would restore that old login again: clear `SESSION_ID` first.

## Lucky engine for anti-delete, .vv and .vv2 (v12)

`ENGINE` in `set.js` (default `lucky`) decides which version of **antidelete, .vv and .vv2** runs:

- `lucky`: the three files from Lucky MD, copied unchanged into `lucky/commands/` (only change inside them: time zone `Africa/Kenya` -> `Africa/Nairobi`, because the first one does not exist and crashes the report). `index.js` calls them the way Lucky's `main.js` intended (`storeMessage(sock, message)`; Lucky's own main.js passes the wrong arguments). Small stand-ins `config.js` and `lucky/lib/isOwner.js` replace Lucky's files. The anti-delete on/off switch is stored in `lucky/data/antidelete.json` (shipped as on).
- `nova`: Nova's own versions (`lib/antidelete.js`, `commands/media.js`).

Behaviour to know about the Lucky versions: no persistence across restarts, no "not saved" notice, `.vv2` leaves your command visible in the chat, captions carry "Tech hub Bot" branding and a forwarded-channel tag, and only `viewOnceMessageV2` / `viewOnceMessage` wrappers are saved on arrival (not `viewOnceMessageV2Extension`).

## v13 – why reports / .vv2 never reached "Message yourself"
- Console showed `could not send the report: bad-request` and `Error: bad-request` at `.vv2`: WhatsApp refused messages sent to your own number id. The bot now learns the id that works for your own chat (LID or number) and falls back between them. This also covers the Lucky anti-delete/.vv files, untouched.
- Messages that arrive as type "append" (while reconnecting) are now saved for anti-delete too (they are never run as commands).
- `Cannot derive from empty media key` = WhatsApp did not deliver that view-once media to this linked device. See "Baileys 7 experiment" above.

## v14 – updating from GitHub with `.update`
Repo: `Cephus254/Nova-MD` (private). Put the bot files in the repo (root, or one sub-folder) – never `session/`, `data/` or `creds.json`.
- `.update` downloads the latest code from GitHub, replaces the code files only (session, data and settings are never touched), then restarts the bot by itself.
- `.update check` – is there a newer version? `.update force` – reinstall. `.update rollback` – go back. `.version` – what is installed.
- A backup of the old code is kept in `.backup/`. If the new code fails to start 3 times, the bot goes back to the old version by itself.
- Private repo: create a read-only token (GitHub > Settings > Developer settings > Fine-grained tokens > only this repo > Contents: Read-only) and put it in a Katabump variable `GITHUB_TOKEN`. Never write it in a file or send it in chat.
- Limits: a bug in the supervisor part at the top of `index.js` or in `lib/updater.js` can't repair itself – fix those from the panel.

## v15
- Baileys is now pinned to `7.0.0-rc.9` (the version KnightBot runs). Reason: on 6.7.x every send to your own chat fails with `bad-request` (assertSessions) and view-once media arrives without a key. If the bot will not start after this change, set it back to `"^6.7.18"` in package.json.
- Deleted status/message reports now show the person's name (WhatsApp display name) plus number; deleted statuses are labelled "Status of".
- LID ids from Baileys 7 are converted to phone-number ids when WhatsApp provides them.
- `[send] could not reach your own chat. Tried: ...` is printed when even the fallback fails – send me that line.
- `.autostatusviewon` works as an alias of `.autostatus on`.

## v15.1
- Anti-delete (Lucky engine): a failed media download no longer aborts the save, so deleted statuses/photos are still reported (with name + text/caption, and a note when the file itself was not received). Console lines: `[antidelete] saved a status from ...` and `... was deleted but was not saved before`.

## v15.2 – stops the repair loop
- A server "bad session (500)" no longer wipes the encryption sessions (that created a loop: wipe -> cannot read messages -> more failures -> wipe). It just reconnects.
- Self-repair runs at most 2 times per 6 hours, then prints what to do (delete `session/`, restart, link again) instead of looping.
- The console now shows the Baileys version and identity on connect: `connected as 2547... (Baileys x.y.z, identity android|web)`.

## v16 – what was copied from KnightBot (and why)
- **Baileys 7.3.0.** KnightBot's package.json says `^v7.0.0-rc.9`, which installs the newest 7.x (7.3.0). rc.9 has no `Browsers.android`, 7.3.0 does, so Nova now really appears as an Android device after linking (WhatsApp only delivers view-once media to those). Needs Node 20+.
- **Calmer connection.** No custom ping query (the library's own keep-alive does it); presence refresh every 4 min; "stuck connection" restart after 60 min instead of 20; the "NOVA-MD is online" note at most once per 30 minutes.
- **Status log.** The console prints `[status] new from <number> (...)` and `[status] DELETE by <number>`. KnightBot itself has NO anti-delete for statuses (it returns before its anti-delete runs), so there is nothing to copy there; these lines show what WhatsApp really sends. Turn off with env `STATUS_DEBUG=off`.

## v17
- **View-once, fixed at the root:** WhatsApp strips the file key from the copy quoted in a reply, so `.vv` on a reply could never work by itself. Nova now downloads every view-once the moment it ARRIVES, keeps it (last 50, 60 MB), and sends it to your own chat with name, chat and time (`.antiviewonce on|off`). `.vv` / `.vv2` use that saved copy first and fall back to the Lucky code. Also understands the extra view-once formats (audio wrapper, plain media flagged view-once). If WhatsApp sends no file at all, you get one note per hour and the console shows `[viewonce] ... WITHOUT its media key`.
- The Lucky anti-delete file is unchanged except it no longer forwards view-once itself (Nova does it, once).
- New: edited-message alerts (`.antiedit`), `.deleted [n]`, `.health`, `.quiet 23-6 | off`, `.dailyreport on|off` + `.reportnow` (daily at 08:00), `.updatecheck on|off` (tells you when GitHub has a new version; never installs by itself).
