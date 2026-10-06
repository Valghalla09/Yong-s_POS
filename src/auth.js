const crypto = require('crypto');
const express = require('express');
const db = require('./db');
const { HttpError, bad, int, str, found, idParam, hashPin, checkPin } = require('./util');

const sessions = new Map();        // cookie token -> { id, name, role, exp } (cleared when the server restarts)
const fails = new Map();           // user id -> { n, until }  (slows down PIN guessing)
const HOURS12 = 12 * 60 * 60 * 1000;

// Cashiers may only do these; the owner may do everything.
const CASHIER_OK = [
  /^GET \/menu$/, /^GET \/orders(\/\d+)?$/, /^POST \/orders$/,
  /^(POST|PUT|DELETE) \/orders\/\d+\/(items|status|pay|void)(\/\d+)?$/,
  /^(GET|POST) \/(me|logout|me\/pin)$/,
];

const tokenOf = (req) => (/(?:^|;\s*)sid=([a-f0-9]+)/.exec(req.headers.cookie || '') || [])[1];

function startSession(res, user) {
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, { id: user.id, name: user.name, role: user.role, exp: Date.now() + HOURS12 });
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${HOURS12 / 1000}`);
  res.json({ name: user.name, role: user.role });
}

function sessionUser(req) {
  const t = tokenOf(req), s = t && sessions.get(t);
  if (!s) return null;
  if (s.exp < Date.now()) { sessions.delete(t); return null; }
  return s;
}

function requireAuth(req, res, next) {
  const u = sessionUser(req);
  if (!u) return res.status(401).json({ error: 'Please log in' });
  req.user = u;
  if (u.role !== 'owner' && !CASHIER_OK.some((r) => r.test(`${req.method} ${req.path}`)))
    return res.status(403).json({ error: 'Owner access only' });
  next();
}

// ---- Public (no login needed)
const publicRouter = express.Router();
publicRouter.get('/setup/status', (req, res) => {
  const owners = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'owner'").get().n;
  res.json({ needs_setup: owners === 0 });
});
publicRouter.post('/setup', (req, res) => {
  const name = str(req.body.name, 'name');
  const pin = String(req.body.pin ?? '');
  if (!/^\d{4,8}$/.test(pin)) throw bad('PIN must be 4 to 8 digits');

  const createOwner = db.transaction(() => {
    if (db.prepare("SELECT 1 FROM users WHERE role = 'owner' LIMIT 1").get())
      throw new HttpError(409, 'Owner setup has already been completed');
    const result = db.prepare('INSERT INTO users (name, role, pin_hash) VALUES (?, ?, ?)')
      .run(name, 'owner', hashPin(pin));
    return Number(result.lastInsertRowid);
  });
  const id = createOwner();
  startSession(res, { id, name, role: 'owner' });
});
publicRouter.get('/login/users', (req, res) => {
  res.json(db.prepare('SELECT id, name, role FROM users WHERE active = 1 ORDER BY role DESC, name').all());
});
publicRouter.post('/login', (req, res) => {
  const id = int(req.body.user_id, 'user_id', 1);
  const f = fails.get(id) || { n: 0, until: 0 };
  if (f.until > Date.now()) throw new HttpError(429, 'Too many wrong PINs. Wait a minute and try again.');
  const u = db.prepare('SELECT * FROM users WHERE id = ? AND active = 1').get(id);
  if (!u || !checkPin(req.body.pin ?? '', u.pin_hash)) {
    if (++f.n >= 5) { f.until = Date.now() + 60000; f.n = 0; }
    fails.set(id, f);
    throw new HttpError(401, 'Wrong PIN');
  }
  fails.delete(id);
  startSession(res, u);
});

// ---- Logged in
const router = express.Router();
router.get('/me', (req, res) => res.json({ id: req.user.id, name: req.user.name, role: req.user.role }));
router.post('/logout', (req, res) => {
  sessions.delete(tokenOf(req));
  res.setHeader('Set-Cookie', 'sid=; Max-Age=0; Path=/');
  res.json({ ok: true });
});
router.post('/me/pin', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!checkPin(req.body.old_pin ?? '', u.pin_hash)) throw bad('Current PIN is wrong');
  const n = String(req.body.new_pin ?? '');
  if (!/^\d{4,8}$/.test(n)) throw bad('New PIN must be 4 to 8 digits');
  db.prepare('UPDATE users SET pin_hash = ? WHERE id = ?').run(hashPin(n), u.id);
  res.json({ ok: true });
});

// ---- Staff management (owner only, enforced by requireAuth)
router.get('/users', (req, res) => res.json(db.prepare('SELECT id, name, role, active FROM users ORDER BY role DESC, name').all()));
router.post('/users', (req, res) => {
  const name = str(req.body.name, 'name');
  const role = req.body.role === 'owner' ? 'owner' : 'cashier';
  const pin = String(req.body.pin ?? '');
  if (!/^\d{4,8}$/.test(pin)) throw bad('PIN must be 4 to 8 digits');
  const r = db.prepare('INSERT INTO users (name, role, pin_hash) VALUES (?,?,?)').run(name, role, hashPin(pin));
  res.status(201).json({ id: Number(r.lastInsertRowid), name, role });
});
router.put('/users/:id', (req, res) => {
  const id = idParam(req.params.id);
  found(db.prepare('SELECT id FROM users WHERE id = ?').get(id), 'User');
  if (req.body.pin !== undefined) {
    if (!/^\d{4,8}$/.test(String(req.body.pin))) throw bad('PIN must be 4 to 8 digits');
    db.prepare('UPDATE users SET pin_hash = ? WHERE id = ?').run(hashPin(req.body.pin), id);
  }
  if (req.body.active !== undefined) {
    if (id === req.user.id && !req.body.active) throw bad("You can't deactivate your own login");
    db.prepare('UPDATE users SET active = ? WHERE id = ?').run(req.body.active ? 1 : 0, id);
  }
  res.json({ ok: true });
});

module.exports = { publicRouter, router, requireAuth, sessionUser };
