// The NOVA-MD panel: a small website served by the bot itself (on the Katabump port).
//   * not linked yet  -> type your number, get the pairing code on screen
//   * linked          -> shows the bot is online (number hidden), and, when PANEL_PASSWORD is set,
//                        a "Re-link" button to start over with a new code
// It runs on YOUR server, so nobody else ever holds your WhatsApp login.
const http = require('http');
const crypto = require('crypto');
const config = require('../set');
const { isLinkedCreds } = require('./session');

let server = null;
let sock = null;
let ready = false; // the socket can hand out a code once WhatsApp has answered
let online = false; // WhatsApp connection is open
let codesGiven = 0;
let info = () => ({});
let relink = null;
const lastByIp = new Map();
const failsByIp = new Map();

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>NOVA-MD Panel</title>
<style>
:root{--bg:#07070f;--bg2:#12102a;--card:#14142b;--line:#2a2a52;--fg:#f1f2ff;--mut:#9ea3d0;--acc:#8b6cff;--acc2:#3dd5f3;--ok:#37e6a0;--err:#ff6b81;--warn:#ffc857}
:root[data-theme=light]{--bg:#f2f3fb;--bg2:#e4e6fb;--card:#fff;--line:#d9dcf3;--fg:#14152b;--mut:#5b6088;--acc:#5b3df0;--acc2:#0a9fc4;--ok:#0a9b63;--err:#d6304a;--warn:#b57a00}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;color:var(--fg);font:16px/1.55 system-ui,-apple-system,Segoe UI,sans-serif;background:radial-gradient(1200px 600px at 50% -10%,var(--bg2),var(--bg));display:flex;flex-direction:column;align-items:center;padding:20px 16px 40px}
.top{width:100%;max-width:460px;display:flex;justify-content:space-between;align-items:center;margin-bottom:18px}
.logo{font-weight:800;letter-spacing:.14em;font-size:15px}.logo b{color:var(--acc)}
.pill{display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border-radius:99px;background:var(--card);border:1px solid var(--line);font-size:13px;color:var(--mut)}
.dot{width:9px;height:9px;border-radius:50%;background:var(--warn);box-shadow:0 0 0 0 currentColor;animation:p 2s infinite;color:var(--warn)}
.dot.ok{background:var(--ok);color:var(--ok)}.dot.bad{background:var(--err);color:var(--err)}
@keyframes p{70%{box-shadow:0 0 0 8px transparent}100%{box-shadow:0 0 0 0 transparent}}
.hero{text-align:center;margin:8px 0 22px;max-width:460px}
.hero h1{margin:0;font-size:clamp(34px,10vw,50px);line-height:1.05;letter-spacing:.04em;background:linear-gradient(90deg,var(--acc),var(--acc2));-webkit-background-clip:text;background-clip:text;color:transparent}
.hero p{margin:10px 0 0;color:var(--mut)}
.card{width:100%;max-width:460px;background:var(--card);border:1px solid var(--line);border-radius:20px;padding:24px;box-shadow:0 18px 50px #0005}
.steps{display:flex;gap:8px;margin-bottom:18px}.steps span{flex:1;text-align:center;font-size:12px;color:var(--mut);padding:8px 4px;border-radius:10px;background:#8883}
.steps span.on{background:linear-gradient(90deg,var(--acc),var(--acc2));color:#fff;font-weight:700}
label{display:block;font-weight:600;margin-bottom:6px}
input{width:100%;padding:14px;font-size:18px;border-radius:12px;border:1.5px solid var(--line);background:transparent;color:var(--fg)}
input:focus{outline:2px solid var(--acc);border-color:transparent}
button{width:100%;margin-top:14px;padding:14px;font-size:17px;font-weight:700;border:0;border-radius:12px;background:linear-gradient(90deg,var(--acc),var(--acc2));color:#fff;cursor:pointer}
button.ghost{background:transparent;border:1.5px solid var(--line);color:var(--fg)}
button.danger{background:var(--err)}button:disabled{opacity:.55;cursor:wait}
.code{font:800 40px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:5px;text-align:center;color:var(--ok);margin:8px 0 4px}
.center{text-align:center}.mut{color:var(--mut)}.err{color:var(--err);margin-top:12px;display:none}
ol{color:var(--mut);padding-left:20px;margin:12px 0 0}
.bar{height:6px;border-radius:9px;background:#8883;overflow:hidden;margin:8px 0}.bar i{display:block;height:100%;width:100%;background:linear-gradient(90deg,var(--acc),var(--acc2));transition:width 1s linear}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px}.grid div{background:#8882;border-radius:12px;padding:12px}.grid small{display:block;color:var(--mut)}
.chips{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:18px 0 0}.chips span{font-size:12.5px;padding:6px 11px;border-radius:99px;border:1px solid var(--line);color:var(--mut)}
details{margin-top:16px;border-top:1px solid var(--line);padding-top:12px}summary{cursor:pointer;color:var(--mut)}
.foot{max-width:460px;text-align:center;color:var(--mut);font-size:12.5px;margin-top:18px}
.hide{display:none}
</style></head><body>
<div class="top"><div class="logo">NOVA<b>·</b>MD</div><div class="pill"><span class="dot" id="dot"></span><span id="state">Checking…</span></div></div>
<div class="hero"><h1>NOVA-MD</h1><p>Your WhatsApp bot, linked in under a minute. No QR scan needed.</p></div>

<div class="card" id="starting"><div class="center mut">Starting up… this page updates by itself.</div></div>

<div class="card hide" id="pair">
  <div class="steps"><span class="on" id="s1">1 Number</span><span id="s2">2 Code</span><span id="s3">3 Link</span></div>
  <div id="formbox">
    <label for="n">WhatsApp number (country code, no +)</label>
    <input id="n" inputmode="numeric" autocomplete="off" placeholder="254791215519">
    <button id="b">Get pairing code</button>
  </div>
  <div id="out" class="hide">
    <div class="center mut">Your pairing code</div>
    <div class="code" id="code"></div>
    <div class="bar"><i id="bar"></i></div>
    <div class="center mut" id="left"></div>
    <button class="ghost" id="copy">Copy code</button>
    <ol><li>Open WhatsApp on that phone</li><li>Settings &rsaquo; Linked devices &rsaquo; Link a device</li><li>Tap <b>Link with phone number instead</b></li><li>Type the code</li></ol>
    <button class="ghost" id="again">Get a new code</button>
  </div>
  <div class="err" id="err"></div>
</div>

<div class="card hide" id="linked">
  <div class="center"><div style="font-size:40px">✅</div><h2 style="margin:6px 0 2px">Nova is linked</h2><div class="mut" id="who"></div></div>
  <div class="grid"><div><small>Status</small><b id="st">-</b></div><div><small>Uptime</small><b id="up">-</b></div><div><small>Commands</small><b id="cm">-</b></div><div><small>Mode</small><b id="md">-</b></div></div>
  <details id="adv" class="hide"><summary>Advanced: link a different number</summary>
    <p class="mut">This logs the bot out and gives you a fresh pairing code. Needs the panel password.</p>
    <input id="pw" type="password" placeholder="Panel password" autocomplete="off">
    <button class="danger" id="rl">Log out &amp; re-link</button><div class="err" id="err2"></div>
  </details>
</div>

<div class="chips"><span>🗑️ Anti-delete</span><span>👁️ View-once</span><span>⛳ Auto status</span><span>🎵 Downloads</span><span>🎨 Text effects</span><span>🛡️ Group tools</span></div>
<div class="foot">Runs on your own server. Nobody else holds your login. Keep this address private.</div>

<script>
const $=id=>document.getElementById(id);let deadline=0,timer=null,lastState='';
const show=n=>['starting','pair','linked'].forEach(k=>$(k).classList.toggle('hide',k!==n));
const fmt=s=>{s=Math.floor(s);const d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60);return (d?d+'d ':'')+(h||d?h+'h ':'')+m+'m'};
async function poll(){
  try{
    const j=await (await fetch('api/status',{cache:'no-store'})).json();
    const d=$('dot'),t=$('state');
    if(j.linked){show('linked');d.className='dot '+(j.online?'ok':'bad');t.textContent=j.online?'Online':'Reconnecting…';
      $('who').textContent=j.number||'';$('st').textContent=j.online?'Online':'Reconnecting';$('up').textContent=fmt(j.uptime);$('cm').textContent=j.commands;$('md').textContent=j.mode;
      $('adv').classList.toggle('hide',!j.canRelink);}
    else if(!j.ready){show('starting');d.className='dot';t.textContent='Starting…'}
    else{ if(lastState!=='pair'||$('pair').classList.contains('hide'))show('pair');d.className='dot';t.textContent='Ready to link'}
    lastState=j.linked?'linked':j.ready?'pair':'starting';
  }catch{$('dot').className='dot bad';$('state').textContent='Server not reachable'}
}
function tick(){const left=Math.max(0,Math.round((deadline-Date.now())/1000));$('bar').style.width=(left/60*100)+'%';$('left').textContent=left?('Expires in '+left+'s'):'Code expired. Get a new one.';if(!left)clearInterval(timer)}
$('b').onclick=async()=>{
  $('err').style.display='none';const number=$('n').value.replace(/\\D/g,'');
  if(number.length<8||number.length>15){$('err').textContent='Enter the full number with country code, digits only.';$('err').style.display='block';return}
  $('b').disabled=true;$('b').textContent='Getting code…';
  try{
    const r=await fetch('api/code',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({number})});
    const j=await r.json();if(!r.ok)throw new Error(j.error||'Something went wrong');
    $('code').textContent=j.code.replace(/(.{4})(.{4})/,'$1-$2');$('formbox').classList.add('hide');$('out').classList.remove('hide');
    $('s1').classList.remove('on');$('s2').classList.add('on');setTimeout(()=>{$('s2').classList.remove('on');$('s3').classList.add('on')},2500);
    deadline=Date.now()+60000;clearInterval(timer);timer=setInterval(tick,1000);tick();
  }catch(e){$('err').textContent=e.message;$('err').style.display='block'}
  $('b').disabled=false;$('b').textContent='Get pairing code';
};
$('again').onclick=()=>{clearInterval(timer);$('out').classList.add('hide');$('formbox').classList.remove('hide');['s2','s3'].forEach(i=>$(i).classList.remove('on'));$('s1').classList.add('on')};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('code').textContent.replace('-',''));$('copy').textContent='Copied ✓'}catch{$('copy').textContent='Select the code and copy it'}setTimeout(()=>$('copy').textContent='Copy code',2000)};
$('rl').onclick=async()=>{
  $('err2').style.display='none';if(!confirm('Log the bot out and start a new link?'))return;
  try{const r=await fetch('api/relink',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:$('pw').value})});
    const j=await r.json();if(!r.ok)throw new Error(j.error||'Failed');$('pw').value='';lastState='';poll()}
  catch(e){$('err2').textContent=e.message;$('err2').style.display='block'}
};
if(matchMedia('(prefers-color-scheme: light)').matches)document.documentElement.dataset.theme='light';
poll();setInterval(poll,5000);
</script></body></html>`;

const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};

const readJson = async (req) => {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 1024) throw Object.assign(new Error('Request too large'), { status: 413 });
  }
  try {
    return JSON.parse(body || '{}');
  } catch {
    throw Object.assign(new Error('Bad request'), { status: 400 });
  }
};

const same = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};

const mask = (n) => {
  const d = String(n || '').split('@')[0].split(':')[0].replace(/\D/g, ''); // drop the device suffix
  return d.length > 6 ? `+${d.slice(0, 3)}•••••${d.slice(-3)}` : '';
};

const isLinked = () => !!sock && isLinkedCreds(sock.authState?.creds);

async function handler(req, res) {
  const url = (req.url || '/').split('?')[0];
  const ip = req.socket.remoteAddress || '?';

  if (req.method === 'GET' && (url === '/' || url === '/index.html')) return send(res, 200, PAGE, 'text/html; charset=utf-8');

  if (req.method === 'GET' && url === '/api/status') {
    const linked = isLinked();
    const i = info();
    return send(res, 200, {
      linked,
      online: linked && online,
      ready: linked || ready,
      number: linked ? mask(sock.user?.id || sock.authState?.creds?.me?.id) : '',
      uptime: i.startedAt ? (Date.now() - i.startedAt) / 1000 : 0,
      commands: i.commands || 0,
      mode: i.mode || '',
      canRelink: !!config.PANEL_PASSWORD && !!relink,
    });
  }

  if (req.method === 'POST' && url === '/api/code') {
    const number = String((await readJson(req)).number || '').replace(/\D/g, '');
    if (number.length < 8 || number.length > 15) return send(res, 400, { error: 'Enter the full number with country code, digits only.' });
    if (!sock || isLinked()) return send(res, 409, { error: 'The bot is already linked.' });
    if (!ready) return send(res, 503, { error: 'The bot is still starting. Wait 10 seconds and try again.' });
    if (Date.now() - (lastByIp.get(ip) || 0) < 5000) return send(res, 429, { error: 'Please wait a few seconds before trying again.' });
    if (codesGiven >= 15) return send(res, 429, { error: 'Too many attempts. Restart the server to try again.' });
    lastByIp.set(ip, Date.now());
    codesGiven++;
    try {
      const code = await sock.requestPairingCode(number);
      console.log(`[panel] pairing code issued for +${number}`);
      return send(res, 200, { code });
    } catch (e) {
      console.error('[panel]', e.message);
      return send(res, 500, { error: 'WhatsApp would not give a code. Check the number and try again.' });
    }
  }

  if (req.method === 'POST' && url === '/api/relink') {
    if (!config.PANEL_PASSWORD || !relink) return send(res, 403, { error: 'Re-linking is switched off. Set PANEL_PASSWORD in set.js to enable it.' });
    const f = failsByIp.get(ip) || { n: 0, t: 0 };
    if (f.n >= 5 && Date.now() - f.t < 15 * 60 * 1000) return send(res, 429, { error: 'Too many wrong passwords. Try again in 15 minutes.' });
    const { password } = await readJson(req);
    if (!same(password || '', config.PANEL_PASSWORD)) {
      failsByIp.set(ip, { n: f.n + 1, t: Date.now() });
      return send(res, 401, { error: 'Wrong password.' });
    }
    failsByIp.delete(ip);
    console.log('[panel] re-link requested from the panel');
    codesGiven = 0;
    send(res, 200, { ok: true });
    setTimeout(() => relink().catch((e) => console.error('[panel] re-link failed:', e.message)), 500);
    return;
  }

  send(res, 404, { error: 'Not found' });
}

function start() {
  if (server || !config.PAIR_PAGE) return;
  const port = Number(process.env.SERVER_PORT || process.env.PORT || config.PAIR_PAGE_PORT || 3000);
  server = http.createServer((req, res) =>
    handler(req, res).catch((e) => send(res, e.status || 500, { error: e.status ? e.message : 'Server error' }))
  );
  server.on('error', (e) => {
    console.error(`[panel] could not start on port ${port}: ${e.message}`);
    server = null;
  });
  server.listen(port, '0.0.0.0', () => {
    console.log('\n==============================================');
    console.log('  NOVA PANEL is running');
    console.log(`  Open:  http://<your-server-address>:${port}`);
    console.log('  (find the address in your Katabump panel, Network tab)');
    console.log(config.PANEL_PASSWORD ? '  Re-link button: on (password set)' : '  Re-link button: off (set PANEL_PASSWORD to turn it on)');
    console.log('==============================================\n');
  });
}

// Kept for the old name: the panel now stays up after linking.
function stop() {
  online = true;
  console.log('[panel] linked. The panel stays available and shows the status.');
}

module.exports = {
  start,
  stop,
  setSocket(s) {
    sock = s;
    ready = false;
    online = false;
  },
  setReady(v) {
    ready = v;
  },
  setOnline(v) {
    online = !!v;
  },
  setInfo(fn) {
    info = fn;
  },
  setRelink(fn) {
    relink = fn;
  },
};
