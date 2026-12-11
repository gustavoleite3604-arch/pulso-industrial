import express from 'express';
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const derive = promisify(scrypt);
const random = () => randomBytes(32).toString('base64url');
const digest = (value) => createHash('sha256').update(value).digest('hex');
const day = 86400000;
let connection;
function db() {
  if (connection) return connection;
  const dir = process.env.PULSO_DATA_DIR || '.pulso-data';
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  connection = new DatabaseSync(join(dir, 'accounts.sqlite'));
  connection.exec(`CREATE TABLE IF NOT EXISTS accounts (
    email TEXT PRIMARY KEY, hash TEXT, salt TEXT, recovery TEXT, company TEXT, google_id TEXT UNIQUE
  ); CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, email TEXT NOT NULL, expires INTEGER NOT NULL);`);
  return connection;
}
function cookie(req, name) {
  return (
    req.headers.cookie
      ?.split(/;\s*/)
      .find((x) => x.startsWith(name + '='))
      ?.slice(name.length + 1) || ''
  );
}
const cookieOptions = (req) => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: req.secure || process.env.NODE_ENV === 'production',
  path: '/',
});
function startSession(req, res, email, remember) {
  const token = random();
  const duration = remember ? 30 * day : day;
  db()
    .prepare('DELETE FROM sessions WHERE expires <= ? OR token = ?')
    .run(Date.now(), digest(cookie(req, 'pulso_session')));
  db()
    .prepare('INSERT INTO sessions VALUES(?,?,?)')
    .run(digest(token), email, Date.now() + duration);
  res.cookie('pulso_session', token, {
    ...cookieOptions(req),
    ...(remember && { maxAge: duration }),
  });
}
function googleConfig() {
  const {
    GOOGLE_CLIENT_ID: client_id,
    GOOGLE_CLIENT_SECRET: client_secret,
    GOOGLE_REDIRECT_URI: redirect_uri,
  } = process.env;
  return client_id && client_secret && redirect_uri
    ? { client_id, client_secret, redirect_uri }
    : null;
}
export const auth = express.Router();
auth.use(express.json({ limit: '8kb' }));
const attempts = new Map();
const interval = 60000;
const timer = setInterval(() => {
  for (const [key, item] of attempts) if (item.until <= Date.now()) attempts.delete(key);
}, interval);
timer.unref();
auth.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.method === 'POST') {
    if (!req.is('application/json') || req.headers['sec-fetch-site'] === 'cross-site')
      return res.sendStatus(403);
    const now = Date.now(),
      key = req.ip,
      entry = attempts.get(key);
    const count = entry && entry.until > now ? entry : { until: now + interval, hits: 0 };
    attempts.set(key, count);
    if (++count.hits > 30)
      return res.status(429).json({ error: 'Muitas tentativas. Aguarde um minuto.' });
  }
  next();
});
auth.get('/session', (req, res) => {
  const user = db()
    .prepare(
      'SELECT a.email,a.company FROM sessions s JOIN accounts a ON a.email=s.email WHERE token=? AND expires>?',
    )
    .get(digest(cookie(req, 'pulso_session')), Date.now());
  res.json({ user: user || null, google: !!googleConfig() });
});
auth.post('/logout', (req, res) => {
  db()
    .prepare('DELETE FROM sessions WHERE token=?')
    .run(digest(cookie(req, 'pulso_session')));
  res.clearCookie('pulso_session', cookieOptions(req)).json({ ok: true });
});
auth.post(['/register', '/login', '/recover'], async (req, res) => {
  const body = req.body || {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = body.password;
  const fail = (message, status = 400) => res.status(status).json({ error: message });
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    typeof password !== 'string' ||
    password.length < 1 ||
    password.length > 256
  )
    return fail('Confira o e-mail e a senha.');
  const user = db().prepare('SELECT * FROM accounts WHERE email=?').get(email);
  if (req.path === '/login') {
    const trial = await derive(password, user?.salt || 'pulso-account-verification', 64);
    if (!user?.hash || !timingSafeEqual(trial, Buffer.from(user.hash, 'hex')))
      return fail('E-mail ou senha incorretos.', 401);
    if (!db().prepare('SELECT 1 FROM accounts WHERE email=? AND hash=?').get(email, user.hash))
      return fail('Tente entrar novamente.', 401);
    startSession(req, res, email, body.remember === true);
    return res.json({ ok: true });
  }
  if (password.length < 10) return fail('Use pelo menos 10 caracteres na senha.');
  if (
    req.path === '/recover' &&
    (!user?.recovery || typeof body.key !== 'string' || digest(body.key.trim()) !== user.recovery)
  )
    return fail('Confira o e-mail e a chave de recuperação.');
  if (body.company != null && typeof body.company !== 'string') return fail('Confira o nome da empresa.');
  const company = body.company?.trim() || null;
  if (company && company.length > 150) return fail('Use até 150 caracteres para a empresa.');
  const salt = random(),
    recovery = random(),
    hash = (await derive(password, salt, 64)).toString('hex');
  if (req.path === '/register') {
    const result = db()
      .prepare('INSERT OR IGNORE INTO accounts(email,hash,salt,recovery,company) VALUES(?,?,?,?,?)')
      .run(email, hash, salt, digest(recovery), company);
    if (!result.changes) return fail('Já existe uma conta com esse e-mail.', 409);
  } else {
    const result = db()
      .prepare('UPDATE accounts SET hash=?,salt=?,recovery=? WHERE email=? AND recovery=?')
      .run(hash, salt, digest(recovery), email, user.recovery);
    if (!result.changes) return fail('A chave já foi utilizada.');
    db().prepare('DELETE FROM sessions WHERE email=?').run(email);
  }
  startSession(req, res, email, false);
  res.status(200).json({ recovery });
});
auth.get('/google', (req, res) => {
  const config = googleConfig();
  if (!config) return res.redirect('/conta?google=indisponivel');
  const state = random();
  res.cookie('pulso_google_state', state, { ...cookieOptions(req), maxAge: 600000 });
  const params = new URLSearchParams({
    client_id: config.client_id,
    redirect_uri: config.redirect_uri,
    response_type: 'code',
    scope: 'openid email',
    state,
  });
  res.redirect('https://accounts.google.com/o/oauth2/v2/auth?' + params);
});
auth.get('/google/callback', async (req, res) => {
  const config = googleConfig(),
    state = cookie(req, 'pulso_google_state');
  res.clearCookie('pulso_google_state', cookieOptions(req));
  if (!config || !state || state !== req.query.state || typeof req.query.code !== 'string')
    return res.redirect('/conta?google=falhou');
  try {
    const token = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        ...config,
        code: req.query.code,
        grant_type: 'authorization_code',
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!token.ok) throw Error();
    const { access_token } = await token.json();
    const profile = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: 'Bearer ' + access_token },
      signal: AbortSignal.timeout(10000),
    });
    if (!profile.ok) throw Error();
    const user = await profile.json();
    if (!user.sub || !user.email || user.email_verified !== true) throw Error();
    const email = user.email.toLowerCase();
    db()
      .prepare('INSERT OR IGNORE INTO accounts(email,google_id) VALUES(?,?)')
      .run(email, user.sub);
    const account = db().prepare('SELECT email FROM accounts WHERE google_id=?').get(user.sub);
    if (!account) return res.redirect('/conta?google=senha');
    startSession(req, res, account.email, false);
    return res.redirect('/');
  } catch {
    return res.redirect('/conta?google=falhou');
  }
});
