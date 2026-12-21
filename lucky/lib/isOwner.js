// Stand-in for Lucky's lib/isOwner.js (Lucky's original needs its own settings/sudo database).
const config = require('../../set');
const digits = (j) => String(j || '').split('@')[0].split(':')[0].replace(/\D/g, '');

async function isOwnerOrSudo(senderId, sock = null) {
  const id = digits(senderId);
  if (config.OWNER_NUMBER.some((n) => digits(n) === id)) return true;
  if (sock && sock.user) {
    if (digits(sock.user.id) === id) return true;
    if (sock.user.lid && digits(sock.user.lid) === id) return true;
  }
  return false;
}
module.exports = isOwnerOrSudo;
