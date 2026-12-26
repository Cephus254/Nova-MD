# NOVA-MD

A WhatsApp bot for Node.js, built to run on small free hosts such as Katabump. It links to your own WhatsApp account with a pairing code (no QR scan needed) and answers commands in any chat.

> Unofficial. It is not made or endorsed by WhatsApp. Using bots on a personal number can put the number at risk, so use it at your own risk.

## What it does
- **Menu and tools:** 120+ commands: downloaders (songs, video, TikTok, Instagram), stickers, text effects, translate, weather, group tools and more.
- **Anti-delete:** sends deleted messages and statuses to your own chat, with the sender's name and time.
- **View-once saver:** keeps view-once photos and videos and sends them to your own chat. `.vv` and `.vv2` reveal one on request.
- **Edit alerts, deleted list, daily report, quiet hours** for the owner.
- **Pairing page:** a small web page on the bot's own server for linking with a code.
- **Self-update:** the owner can update the bot from this repo with `.update`.

## Quick start (Katabump or any Node host)
1. Use Node 20 or newer.
2. Upload these files to the main folder (`index.js` must be at the top level), then start the server. It installs what it needs.
3. Set your owner number in the host's variables (`OWNER_NUMBER`) and open the bot's address in a browser to link with the pairing code.
4. Send `.menu` to yourself.

## Settings
Set as environment variables on your host (or edit `set.js`):

| Variable | Meaning |
| --- | --- |
| `OWNER_NUMBER` | Your number, digits only, with country code |
| `OWNER_NAME` | Name shown in the menu |
| `PREFIX` | Command prefix (default `.`) |
| `MODE` | `public` or `private` |
| `TIMEZONE` | For times in reports (default `Africa/Nairobi`) |
| `GITHUB_REPO`, `GITHUB_TOKEN` | Only for `.update` from a private repo |

## Keep private
Never share or upload the `session/` folder or any `creds.json`. They are the login to your WhatsApp account.

## Credits
Built on [Baileys](https://github.com/WhiskeySockets/Baileys). Written with Claude.
