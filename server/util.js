const crypto = require('crypto');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const bad = (msg) => new HttpError(400, msg);

// Express 4 does not catch rejected promises from async handlers.
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function int(v, name, min = 0) {
  if (!Number.isInteger(v) || v < min) throw bad(`${name} must be a whole number >= ${min}`);
  return v;
}
function num(v, name, min = 0) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min) throw bad(`${name} must be a number >= ${min}`);
  return v;
}
function str(v, name) {
  if (typeof v !== 'string' || !v.trim()) throw bad(`${name} is required`);
  return v.trim();
}
function found(row, what) {
  if (!row) throw new HttpError(404, `${what} not found`);
  return row;
}
const idParam = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw bad('Invalid id');
  return n;
};
const validDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

// Date arithmetic on YYYY-MM-DD strings (no timezone surprises).
function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function hashPin(pin) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(pin), salt, 64);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

function checkPin(pin, stored) {
  if (typeof stored !== 'string') return false;
  const [saltHex, hashHex] = stored.split(':');
  if (!/^[a-f0-9]{32}$/i.test(saltHex || '') || !/^[a-f0-9]{128}$/i.test(hashHex || '')) return false;
  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(String(pin), salt, expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

module.exports = { HttpError, bad, ah, int, num, str, found, idParam, validDate, addDays, hashPin, checkPin };
