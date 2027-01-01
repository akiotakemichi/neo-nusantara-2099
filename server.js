const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

// Pastikan folder data ada
fs.mkdirSync(DATA_DIR, { recursive: true });

function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    console.error(`Gagal membaca ${filePath}:`, err.message);
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

let users = readJson(USERS_FILE, {});
let sessions = readJson(SESSIONS_FILE, {});

function hashPassword(password, salt) {
  const useSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, useSalt, 64).toString('hex');
  return { salt: useSalt, hash };
}

function verifyPassword(password, salt, storedHash) {
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function normalizeUsername(username) {
  return String(username || '').trim().toLowerCase();
}

function validateUsername(username) {
  const trimmed = String(username || '').trim();
  if (trimmed.length < 3 || trimmed.length > 16) {
    return 'Username harus 3–16 karakter.';
  }
  if (!/^[a-zA-Z0-9_]+$/.test(trimmed)) {
    return 'Username hanya boleh berisi huruf, angka, dan underscore (_).';
  }
  return null;
}

function validatePassword(password) {
  const str = String(password || '');
  if (str.length < 4) {
    return 'Password minimal 4 karakter.';
  }
  if (str.length > 64) {
    return 'Password maksimal 64 karakter.';
  }
  return null;
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  cookieHeader.split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx === -1) return;
    const key = pair.slice(0, idx).trim();
    const val = decodeURIComponent(pair.slice(idx + 1).trim());
    cookies[key] = val;
  });
  return cookies;
}

function getSessionToken(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies.nn_session || null;
}

function createSession(usernameKey) {
  const token = crypto.randomBytes(24).toString('hex');
  sessions[token] = {
    userKey: usernameKey,
    createdAt: Date.now()
  };
  writeJsonAtomic(SESSIONS_FILE, sessions);
  return token;
}

function setSessionCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production';
  const flags = [
    `nn_session=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${60 * 60 * 24 * 30}`
  ];
  if (isProd) flags.push('Secure');
  res.setHeader('Set-Cookie', flags.join('; '));
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'nn_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
}

function publicUser(user) {
  return {
    username: user.username,
    colorId: user.colorId || 'cyan',
    district: user.district || 'neo_jakarta',
    createdAt: user.createdAt
  };
}

app.use(express.json({ limit: '16kb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', (_req, res) => {
  res.json({ ok: true, users: Object.keys(users).length });
});

// Cek sesi aktif
app.get('/api/me', (req, res) => {
  const token = getSessionToken(req);
  if (!token || !sessions[token]) {
    return res.status(401).json({ error: 'Belum login.' });
  }
  const user = users[sessions[token].userKey];
  if (!user) {
    delete sessions[token];
    writeJsonAtomic(SESSIONS_FILE, sessions);
    return res.status(401).json({ error: 'Akun tidak ditemukan.' });
  }
  res.json({ user: publicUser(user) });
});

// Daftar akun baru (username tidak boleh sama, case-insensitive)
app.post('/api/register', (req, res) => {
  const rawUsername = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const colorId = String(req.body?.colorId || 'cyan');
  const district = String(req.body?.district || 'neo_jakarta');

  const userErr = validateUsername(rawUsername);
  if (userErr) return res.status(400).json({ error: userErr });

  const passErr = validatePassword(password);
  if (passErr) return res.status(400).json({ error: passErr });

  const key = normalizeUsername(rawUsername);
  if (users[key]) {
    return res.status(409).json({
      error: `Username "${rawUsername}" sudah dipakai. Silakan pilih username lain.`
    });
  }

  const { salt, hash } = hashPassword(password);
  const newUser = {
    username: rawUsername,
    salt,
    passwordHash: hash,
    colorId,
    district,
    createdAt: new Date().toISOString()
  };

  users[key] = newUser;
  writeJsonAtomic(USERS_FILE, users);

  const token = createSession(key);
  setSessionCookie(res, token);

  res.status(201).json({
    message: 'Pendaftaran berhasil!',
    user: publicUser(newUser),
    token
  });
});

// Login dengan username & password
app.post('/api/login', (req, res) => {
  const rawUsername = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');

  if (!rawUsername || !password) {
    return res.status(400).json({ error: 'Username dan password wajib diisi.' });
  }

  const key = normalizeUsername(rawUsername);
  const user = users[key];
  if (!user || !verifyPassword(password, user.salt, user.passwordHash)) {
    return res.status(401).json({ error: 'Username atau password salah.' });
  }

  const token = createSession(key);
  setSessionCookie(res, token);

  res.json({
    message: 'Login berhasil!',
    user: publicUser(user),
    token
  });
});

// Update warna jaket / distrik terakhir user
app.patch('/api/profile', (req, res) => {
  const token = getSessionToken(req);
  if (!token || !sessions[token]) {
    return res.status(401).json({ error: 'Belum login.' });
  }
  const user = users[sessions[token].userKey];
  if (!user) {
    return res.status(401).json({ error: 'Akun tidak ditemukan.' });
  }

  if (typeof req.body?.colorId === 'string') user.colorId = req.body.colorId;
  if (typeof req.body?.district === 'string') user.district = req.body.district;

  writeJsonAtomic(USERS_FILE, users);
  res.json({ user: publicUser(user) });
});

// Logout
app.post('/api/logout', (req, res) => {
  const token = getSessionToken(req);
  if (token && sessions[token]) {
    delete sessions[token];
    writeJsonAtomic(SESSIONS_FILE, sessions);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

// Fallback ke index.html
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Neo-Nusantara 2099 berjalan di port ${PORT}`);
});
