const crypto = require('crypto');
const express = require('express');
const db = require('./db');
const { ah, HttpError, bad, int, str, found, idParam, hashPin, checkPin } = require('./util');

const SESSION_MS = 12 * 60 * 60 * 1000;
const fails = new Map(); // "ip:userId" -> { n, until }  (slows down PIN guessing)

// Cashiers may only do these; the owner may do everything.
const CASHIER_OK = [
  /^GET \/menu$/, /^GET \/orders(\/\d+)?$/, /^POST \/orders$/,
  /^(POST|PUT|DELETE) \/orders\/\d+\/(items|status|pay|void)(\/\d+)?$/,
  /^(GET|POST) \/(me|logout|me\/pin)$/,
];

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const tokenOf = (req) => (/(?:^|;\s*)sid=([a-f0-9]+)/.exec(req.headers.cookie || '') || [])[1];
const PIN_RE = /^\d{4,8}$/;

async function startSession(req, res, user) {
  const token = crypto.randomBytes(24).toString('hex');
  await db('sessions').insert({ token_hash: sha(token), user_id: user.id, expires_at: Date.now() + SESSION_MS });
  const secure = process.env.NODE_ENV === 'production' && req.secure ? '; Secure' : '';
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_MS / 1000}${secure}`);
  res.json({ id: user.id, name: user.name, role: user.role });
}

// Looks the user up on every request, so deactivating an account ends its session immediately.
async function sessionUser(req) {
  const t = tokenOf(req);
  if (!t) return null;
  const row = await db('sessions as s').join('users as u', 'u.id', 's.user_id')
    .where('s.token_hash', sha(t)).andWhere('u.active', 1)
    .select('s.expires_at', 'u.id', 'u.name', 'u.role').first();
  if (!row) return null;
  if (Number(row.expires_at) < Date.now()) {
    await db('sessions').where({ token_hash: sha(t) }).del();
    return null;
  }
  return { id: row.id, name: row.name, role: row.role };
}

const requireAuth = ah(async (req, res, next) => {
  const u = await sessionUser(req);
  if (!u) return res.status(401).json({ error: 'Please log in' });
  req.user = u;
  if (u.role !== 'owner' && !CASHIER_OK.some((r) => r.test(`${req.method} ${req.path}`)))
    return res.status(403).json({ error: 'Owner access only' });
  next();
});

// ---- Public (no login needed)
const publicRouter = express.Router();
publicRouter.get('/setup/status', ah(async (req, res) => {
  const row = await db('users').where({ role: 'owner' }).first('id');
  res.json({ needs_setup: !row });
}));
publicRouter.post('/setup', ah(async (req, res) => {
  const name = str(req.body.name, 'name');
  const pin = String(req.body.pin ?? '');
  if (!PIN_RE.test(pin)) throw bad('PIN must be 4 to 8 digits');
  const user = await db.transaction(async (trx) => {
    if (await trx('users').where({ role: 'owner' }).first('id'))
      throw new HttpError(409, 'Owner setup has already been completed');
    const [row] = await trx('users').insert({ name, role: 'owner', pin_hash: hashPin(pin) }).returning('id');
    return { id: row.id, name, role: 'owner' };
  });
  await startSession(req, res, user);
}));
publicRouter.get('/login/users', ah(async (req, res) => {
  res.json(await db('users').where({ active: 1 }).orderBy([{ column: 'role', order: 'desc' }, 'name']).select('id', 'name', 'role'));
}));
publicRouter.post('/login', ah(async (req, res) => {
  const id = int(req.body.user_id, 'user_id', 1);
  const key = `${req.ip}:${id}`;
  const f = fails.get(key) || { n: 0, until: 0 };
  if (f.until > Date.now()) throw new HttpError(429, 'Too many wrong PINs. Wait a minute and try again.');
  const u = await db('users').where({ id, active: 1 }).first();
  if (!u || !checkPin(req.body.pin ?? '', u.pin_hash)) {
    if (++f.n >= 5) { f.until = Date.now() + 60000; f.n = 0; }
    fails.set(key, f);
    throw new HttpError(401, 'Wrong PIN');
  }
  fails.delete(key);
  await startSession(req, res, u);
}));

// ---- Logged in
const router = express.Router();
router.get('/me', (req, res) => res.json(req.user));
router.post('/logout', ah(async (req, res) => {
  const t = tokenOf(req);
  if (t) await db('sessions').where({ token_hash: sha(t) }).del();
  res.setHeader('Set-Cookie', 'sid=; Max-Age=0; Path=/');
  res.json({ ok: true });
}));
router.post('/me/pin', ah(async (req, res) => {
  const u = await db('users').where({ id: req.user.id }).first();
  if (!checkPin(req.body.old_pin ?? '', u.pin_hash)) throw bad('Current PIN is wrong');
  const n = String(req.body.new_pin ?? '');
  if (!PIN_RE.test(n)) throw bad('New PIN must be 4 to 8 digits');
  await db('users').where({ id: u.id }).update({ pin_hash: hashPin(n) });
  res.json({ ok: true });
}));

// ---- Staff management (owner only, enforced by requireAuth)
router.get('/users', ah(async (req, res) => {
  res.json(await db('users').orderBy([{ column: 'role', order: 'desc' }, 'name']).select('id', 'name', 'role', 'active'));
}));
router.post('/users', ah(async (req, res) => {
  const name = str(req.body.name, 'name');
  const role = req.body.role === 'owner' ? 'owner' : 'cashier';
  const pin = String(req.body.pin ?? '');
  if (!PIN_RE.test(pin)) throw bad('PIN must be 4 to 8 digits');
  const [r] = await db('users').insert({ name, role, pin_hash: hashPin(pin) }).returning('id');
  res.status(201).json({ id: r.id, name, role });
}));
router.put('/users/:id', ah(async (req, res) => {
  const id = idParam(req.params.id);
  const user = found(await db('users').where({ id }).first(), 'User');
  const patch = {};
  if (req.body.pin !== undefined) {
    if (!PIN_RE.test(String(req.body.pin))) throw bad('PIN must be 4 to 8 digits');
    patch.pin_hash = hashPin(req.body.pin);
  }
  if (req.body.active !== undefined) {
    const active = req.body.active ? 1 : 0;
    if (!active) {
      if (id === req.user.id) throw bad("You can't deactivate your own login");
      if (user.role === 'owner') {
        const others = await db('users').where({ role: 'owner', active: 1 }).whereNot({ id }).first('id');
        if (!others) throw bad('At least one active owner is required');
      }
    }
    patch.active = active;
  }
  if (Object.keys(patch).length) await db('users').where({ id }).update(patch);
  if (patch.active === 0) await db('sessions').where({ user_id: id }).del();
  res.json({ ok: true });
}));

module.exports = { publicRouter, router, requireAuth };
