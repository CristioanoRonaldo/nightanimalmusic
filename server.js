/**
 * Night Animal Music — Backend Server
 * Node.js built-in modules only (no npm required)
 *
 * Run:   node server.js
 * Open:  http://localhost:3000
 * Admin: http://localhost:3000/admin
 */

const http   = require('http');
const fs     = require('fs');
const path   = require('path');
const url    = require('url');
const crypto = require('crypto');

const PORT        = process.env.PORT || 3000;
const PUBLIC      = path.join(__dirname, 'public');
const TRIALS_FILE = path.join(__dirname, 'data', 'trials.json');
const DATA_DIR    = path.join(__dirname, 'data');

/* ════════════════════════════
   ADMIN CREDENTIALS
════════════════════════════ */
const ADMIN_USERNAME = process.env.ADMIN_USER || 'sreeram';
const ADMIN_PASSWORD = process.env.ADMIN_PASS || 'sreeram2025';

/* ════════════════════════════
   SESSIONS
════════════════════════════ */
const sessions = new Map();

function createSession() {
  const token   = crypto.randomBytes(32).toString('hex');
  const expires = Date.now() + 1000 * 60 * 60 * 8;
  sessions.set(token, { expires });
  return token;
}
function isValidSession(token) {
  if (!token) return false;
  const s = sessions.get(token);
  if (!s) return false;
  if (Date.now() > s.expires) { sessions.delete(token); return false; }
  return true;
}
function getSessionToken(req) {
  const c = req.headers.cookie || '';
  const m = c.match(/admin_session=([a-f0-9]+)/);
  return m ? m[1] : null;
}

/* ════════════════════════════
   DATA SETUP
════════════════════════════ */
if (!fs.existsSync(DATA_DIR))    fs.mkdirSync(DATA_DIR);
if (!fs.existsSync(TRIALS_FILE)) fs.writeFileSync(TRIALS_FILE, JSON.stringify([], null, 2));

/* ════════════════════════════
   MIME TYPES
════════════════════════════ */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.json': 'application/json',
  '.ico':  'image/x-icon',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.svg':  'image/svg+xml',
};

/* ════════════════════════════
   HELPERS
════════════════════════════ */
function sendJSON(res, status, body) {
  const payload = JSON.stringify(body, null, 2);
  res.writeHead(status, {
    'Content-Type':  'application/json',
    'Content-Length': Buffer.byteLength(payload),
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on('end',  () => resolve(body));
    req.on('error', reject);
  });
}

function serveStatic(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('404 Not Found');
    }
    const ext  = path.extname(filePath).toLowerCase();
    const mime = MIME[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

function esc(s) {
  return String(s||'')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function parseFormBody(raw) {
  const result = {};
  raw.split('&').forEach(pair => {
    const [k, v] = pair.split('=');
    if (k) result[decodeURIComponent(k.replace(/\+/g,' '))] = decodeURIComponent((v||'').replace(/\+/g,' '));
  });
  return result;
}

function saveRecord(file, entry) {
  try {
    const list = JSON.parse(fs.readFileSync(file, 'utf-8'));
    list.unshift(entry);
    fs.writeFileSync(file, JSON.stringify(list, null, 2));
    return true;
  } catch (e) { console.error('[DB]', e.message); return false; }
}

/* ════════════════════════════
   INSTRUMENT LABEL
════════════════════════════ */
function instrLabel(v) {
  return { guitar:'🎸 Guitar', vocals:'🎤 Vocals', piano:'🎹 Piano', multiple:'🎵 Multiple' }[v] || v;
}
function levelLabel(v) {
  return { beginner:'Complete Beginner', some:'Played a little', intermediate:'Intermediate' }[v] || v;
}

/* ════════════════════════════
   LOGIN PAGE
════════════════════════════ */
function buildLoginPage(error = '') {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Admin Login — Night Animal Music</title>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{min-height:100vh;display:flex;align-items:center;justify-content:center;
    background:#0A0A0F;font-family:'Inter',sans-serif;
    background-image:linear-gradient(rgba(201,168,76,0.03) 1px,transparent 1px),
    linear-gradient(90deg,rgba(201,168,76,0.03) 1px,transparent 1px);
    background-size:60px 60px;}
  .card{background:#111118;border:1px solid rgba(201,168,76,0.15);padding:3rem 2.5rem;
    width:100%;max-width:420px;position:relative;}
  .card::before{content:'';position:absolute;top:0;left:2rem;right:2rem;height:1px;
    background:linear-gradient(90deg,transparent,#C9A84C,transparent);}
  .logo{text-align:center;margin-bottom:2.2rem}
  .logo .icon{font-size:2.8rem;display:block;margin-bottom:0.6rem}
  .logo h1{font-family:'Cormorant Garamond',serif;color:#F0EDE8;font-size:1.8rem;font-weight:700}
  .logo p{color:#706B62;font-size:0.82rem;margin-top:0.25rem;letter-spacing:0.08em;text-transform:uppercase}
  .badge{text-align:center;margin-bottom:1.8rem}
  .badge span{border:1px solid rgba(201,168,76,0.3);color:#C9A84C;font-size:0.7rem;
    letter-spacing:0.2em;text-transform:uppercase;padding:0.3rem 1rem;}
  .error{background:rgba(196,74,74,0.1);border:1px solid rgba(196,74,74,0.3);
    padding:0.8rem 1rem;color:#c44a4a;font-size:0.84rem;margin-bottom:1.2rem;}
  .form-group{margin-bottom:1rem}
  label{display:block;font-size:0.7rem;letter-spacing:0.15em;text-transform:uppercase;
    color:#C9A84C;font-weight:500;margin-bottom:0.35rem}
  input{width:100%;background:#16161F;border:1px solid rgba(201,168,76,0.15);
    padding:0.85rem 1rem;color:#F0EDE8;font-family:'Inter',sans-serif;font-size:0.9rem;
    outline:none;transition:border-color 0.2s;}
  input:focus{border-color:rgba(201,168,76,0.5);}
  input::placeholder{color:#706B62}
  button{width:100%;background:#C9A84C;color:#0A0A0F;border:none;
    padding:0.9rem;font-size:0.88rem;font-weight:600;font-family:'Inter',sans-serif;
    letter-spacing:0.08em;text-transform:uppercase;cursor:pointer;margin-top:0.5rem;
    transition:background 0.2s,transform 0.2s;}
  button:hover{background:#E8C97A;transform:translateY(-1px)}
  .back{text-align:center;margin-top:1.4rem}
  .back a{color:#706B62;font-size:0.82rem;transition:color 0.2s}
  .back a:hover{color:#C9A84C}
</style>
</head>
<body>
<div class="card">
  <div class="logo">
    <span class="icon">🎵</span>
    <h1>Night Animal Music</h1>
    <p>Admin Dashboard</p>
  </div>
  <div class="badge"><span>🔒 Secure Login</span></div>
  ${error ? `<div class="error">❌ ${esc(error)}</div>` : ''}
  <form method="POST" action="/admin/login">
    <div class="form-group">
      <label>Username</label>
      <input type="text" name="username" placeholder="Enter username" required autofocus autocomplete="username" />
    </div>
    <div class="form-group">
      <label>Password</label>
      <input type="password" name="password" placeholder="Enter password" required autocomplete="current-password" />
    </div>
    <button type="submit">Sign In →</button>
  </form>
  <div class="back"><a href="/">← Back to Website</a></div>
</div>
</body></html>`;
}

/* ════════════════════════════
   ADMIN DASHBOARD
════════════════════════════ */
function buildAdminPage() {
  let trials = [];
  try { trials = JSON.parse(fs.readFileSync(TRIALS_FILE, 'utf-8')); } catch {}

  const rows = trials.length === 0
    ? `<tr><td colspan="7" style="text-align:center;color:#706B62;padding:2.5rem;font-style:italic">
        No trial bookings yet. They appear here when students submit the form.
      </td></tr>`
    : trials.map(t => `
      <tr>
        <td style="font-size:0.73rem;color:#706B62;font-family:monospace">${esc(t.id)}</td>
        <td><strong style="color:#F0EDE8">${esc(t.name)}</strong></td>
        <td><a href="tel:${esc(t.phone)}" style="color:#C9A84C;font-weight:500">${esc(t.phone)}</a>
          ${t.email ? `<br><span style="font-size:0.76rem;color:#706B62">${esc(t.email)}</span>` : ''}
        </td>
        <td><span class="tag">${instrLabel(t.instrument)}</span></td>
        <td style="color:#D4CFC8;font-size:0.84rem">${levelLabel(t.level)}</td>
        <td style="color:#706B62;font-size:0.8rem">${esc(t.preferred_time||'—')} · ${esc(t.mode||'—')}</td>
        <td style="color:#706B62;font-size:0.76rem;white-space:nowrap">
          ${new Date(t.timestamp).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})}
        </td>
      </tr>`).join('');

  const guitarCount = trials.filter(t=>t.instrument==='guitar').length;
  const vocalsCount = trials.filter(t=>t.instrument==='vocals').length;
  const pianoCount  = trials.filter(t=>t.instrument==='piano').length;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Admin — Night Animal Music</title>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:#0A0A0F;font-family:'Inter',sans-serif;color:#D4CFC8;min-height:100vh}
  header{background:#111118;border-bottom:1px solid rgba(201,168,76,0.12);
    padding:1rem 2rem;display:flex;align-items:center;justify-content:space-between;
    position:sticky;top:0;z-index:10;}
  .logo{font-family:'Cormorant Garamond',serif;font-size:1.3rem;font-weight:700;color:#C9A84C;
    display:flex;align-items:center;gap:0.4rem}
  .logo span{color:#F0EDE8;font-style:italic}
  header p{font-size:0.76rem;color:#706B62;margin-top:0.1rem;letter-spacing:0.06em}
  .header-right{display:flex;gap:0.8rem;align-items:center}
  .btn-out{background:rgba(196,74,74,0.1);color:#c44a4a;border:1px solid rgba(196,74,74,0.3);
    padding:0.4rem 1rem;font-size:0.8rem;font-weight:600;text-decoration:none;transition:background 0.2s}
  .btn-out:hover{background:rgba(196,74,74,0.2)}
  .btn-back{color:#706B62;font-size:0.8rem;text-decoration:none;border:1px solid rgba(201,168,76,0.15);
    padding:0.4rem 1rem;transition:color 0.2s,border-color 0.2s}
  .btn-back:hover{color:#C9A84C;border-color:rgba(201,168,76,0.4)}

  .stats{display:grid;grid-template-columns:repeat(6,1fr);gap:1px;
    background:rgba(201,168,76,0.08);margin:1.5rem 2rem}
  .stat{background:#0A0A0F;padding:1.3rem;text-align:center}
  .stat-num{font-family:'Cormorant Garamond',serif;font-size:2rem;font-weight:700;color:#C9A84C;line-height:1}
  .stat-label{color:#706B62;font-size:0.7rem;text-transform:uppercase;letter-spacing:0.12em;margin-top:0.3rem}

  .content{padding:0 2rem 3rem}
  .content-hdr{display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem}
  .content-hdr h2{font-family:'Cormorant Garamond',serif;font-size:1.2rem;color:#F0EDE8}
  .refresh{background:#16161F;border:1px solid rgba(201,168,76,0.15);color:#C9A84C;
    padding:0.4rem 1rem;font-size:0.78rem;font-weight:600;text-decoration:none;transition:background 0.2s}
  .refresh:hover{background:#1f1f2e}

  .table-wrap{background:#111118;border:1px solid rgba(201,168,76,0.1);overflow-x:auto}
  table{width:100%;border-collapse:collapse;font-size:0.86rem}
  th{background:#16161F;color:#C9A84C;font-size:0.68rem;letter-spacing:0.15em;
    text-transform:uppercase;padding:0.85rem 1rem;text-align:left;
    border-bottom:1px solid rgba(201,168,76,0.1);font-weight:600}
  td{padding:0.85rem 1rem;border-bottom:1px solid rgba(201,168,76,0.05);vertical-align:top;word-break:break-word}
  tr:hover td{background:rgba(201,168,76,0.02)}
  tr:last-child td{border-bottom:none}
  .tag{display:inline-block;border:1px solid rgba(201,168,76,0.25);color:#C9A84C;
    font-size:0.73rem;padding:0.15rem 0.6rem;font-weight:500}
  .note{text-align:center;padding:1.5rem;color:#706B62;font-size:0.76rem}
</style>
</head>
<body>
<header>
  <div>
    <div class="logo">🎸 <span>Night Animal</span> Music — Admin</div>
    <p>Night Animal Music — Trial Bookings</p>
  </div>
  <div class="header-right">
    <a href="/" class="btn-back">← Website</a>
    <a href="/admin/logout" class="btn-out">🚪 Logout</a>
  </div>
</header>

<div class="stats">
  <div class="stat"><div class="stat-num">${trials.length}</div><div class="stat-label">Total Bookings</div></div>
  <div class="stat"><div class="stat-num">${guitarCount}</div><div class="stat-label">Guitar</div></div>
  <div class="stat"><div class="stat-num">${vocalsCount}</div><div class="stat-label">Vocals</div></div>
  <div class="stat"><div class="stat-num">${pianoCount}</div><div class="stat-label">Piano</div></div>
  <div class="stat"><div class="stat-num">${trials.filter(t=>t.instrument==='multiple').length}</div><div class="stat-label">Multiple</div></div>
  <div class="stat"><div class="stat-num">${trials.length ? new Date(trials[0].timestamp).toLocaleDateString('en-IN',{day:'numeric',month:'short'}) : '—'}</div><div class="stat-label">Latest</div></div>
</div>

<div class="content">
  <div class="content-hdr">
    <h2>📋 Trial Bookings</h2>
    <a href="/admin" class="refresh">🔄 Refresh</a>
  </div>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>ID</th><th>Student</th><th>Contact</th>
          <th>Instrument</th><th>Level</th><th>Preference</th><th>Booked</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  </div>
</div>

<div class="note">Logged in as <strong style="color:#C9A84C">${esc(ADMIN_USERNAME)}</strong> · Session expires in 8 hours · <a href="/admin/logout" style="color:#C9A84C">Logout</a></div>
</body></html>`;
}

/* ════════════════════════════
   MAIN HANDLER
════════════════════════════ */
const server = http.createServer(async (req, res) => {
  const parsed   = url.parse(req.url, true);
  const pathname = parsed.pathname;

  /* API */
  if (pathname.startsWith('/api/')) return handleAPI(req, res, pathname);

  /* Logout */
  if (pathname === '/admin/logout') {
    const t = getSessionToken(req);
    if (t) sessions.delete(t);
    res.writeHead(302, { 'Location':'/admin/login', 'Set-Cookie':'admin_session=; Path=/; HttpOnly; Max-Age=0' });
    return res.end();
  }

  /* Login GET */
  if (pathname === '/admin/login' && req.method === 'GET') {
    if (isValidSession(getSessionToken(req))) { res.writeHead(302,{'Location':'/admin'}); return res.end(); }
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    return res.end(buildLoginPage());
  }

  /* Login POST */
  if (pathname === '/admin/login' && req.method === 'POST') {
    let raw = '';
    try { raw = await readBody(req); } catch {}
    const body = parseFormBody(raw);
    if (body.username === ADMIN_USERNAME && body.password === ADMIN_PASSWORD) {
      const token = createSession();
      res.writeHead(302, {
        'Location':'/admin',
        'Set-Cookie':`admin_session=${token}; Path=/; HttpOnly; Max-Age=28800; SameSite=Strict`
      });
      return res.end();
    }
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    return res.end(buildLoginPage('Incorrect username or password. Please try again.'));
  }

  /* Admin (protected) */
  if (pathname === '/admin') {
    if (!isValidSession(getSessionToken(req))) { res.writeHead(302,{'Location':'/admin/login'}); return res.end(); }
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    return res.end(buildAdminPage());
  }

  /* Static */
  let filePath = path.join(PUBLIC, pathname === '/' ? 'index.html' : pathname);
  if (!filePath.startsWith(PUBLIC)) { res.writeHead(403); return res.end('403'); }
  try { const s = fs.statSync(filePath); if (s.isDirectory()) filePath = path.join(filePath,'index.html'); } catch {}
  serveStatic(res, filePath);
});

/* ════════════════════════════
   API HANDLER
════════════════════════════ */
async function handleAPI(req, res, pathname) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204,{
      'Access-Control-Allow-Origin':'*',
      'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers':'Content-Type',
    });
    return res.end();
  }

  /* POST /api/trial — save trial booking */
  if (pathname === '/api/trial' && req.method === 'POST') {
    let raw;
    try { raw = await readBody(req); }
    catch { return sendJSON(res, 400, { success:false, error:'Bad request' }); }

    let data;
    try { data = JSON.parse(raw); }
    catch { return sendJSON(res, 400, { success:false, error:'Invalid JSON' }); }

    const { name, phone, instrument, level } = data;
    if (!name?.trim() || name.trim().length < 2)      return sendJSON(res, 422, { success:false, error:'Name required' });
    if (!phone?.trim() || !/^\+?[\d\s\-]{7,15}$/.test(phone.trim())) return sendJSON(res, 422, { success:false, error:'Valid phone required' });
    if (!instrument)    return sendJSON(res, 422, { success:false, error:'Instrument required' });
    if (!level)         return sendJSON(res, 422, { success:false, error:'Level required' });

    const entry = {
      id:             Date.now().toString(36),
      name:           name.trim(),
      phone:          phone.trim(),
      email:          (data.email||'').trim(),
      instrument,
      level,
      preferred_time: data.preferred_time || '',
      mode:           data.mode || '',
      message:        (data.message||'').trim(),
      timestamp:      new Date().toISOString(),
      status:         'new',
    };

    const saved = saveRecord(TRIALS_FILE, entry);
    if (!saved) return sendJSON(res, 500, { success:false, error:'Storage error' });

    console.log(`[TRIAL] #${entry.id} — ${entry.name} (${entry.phone}) — ${instrLabel(entry.instrument)}`);
    return sendJSON(res, 201, {
      success: true,
      message: 'Trial booked! Night Animal Music will contact you within 24 hours.',
      id:      entry.id,
    });
  }

  /* GET /api/status */
  if (pathname === '/api/status' && req.method === 'GET') {
    let trials = 0;
    try { trials = JSON.parse(fs.readFileSync(TRIALS_FILE,'utf-8')).length; } catch {}
    return sendJSON(res, 200, {
      success:true, status:'ok', server:'Night Animal Music',
      trials, uptime: process.uptime().toFixed(1)+'s',
      timestamp: new Date().toISOString(),
    });
  }

  return sendJSON(res, 404, { success:false, error:'Not found' });
}

/* ════════════════════════════
   START
════════════════════════════ */
server.listen(PORT, () => {
  console.log('');
  console.log('  🎸  Night Animal Music — Server');
  console.log('  ─────────────────────────────────────');
  console.log(`  🌐  Website  →  http://localhost:${PORT}`);
  console.log(`  🔑  Admin    →  http://localhost:${PORT}/admin`);
  console.log(`  👤  Username →  ${ADMIN_USERNAME}`);
  console.log(`  🔒  Password →  ${ADMIN_PASSWORD}`);
  console.log('  ─────────────────────────────────────');
  console.log('  Press Ctrl+C to stop\n');
});

server.on('error', err => {
  if (err.code === 'EADDRINUSE') console.error(`  ❌ Port ${PORT} in use. Try: PORT=3001 node server.js`);
  else console.error('  ❌ Error:', err.message);
  process.exit(1);
});