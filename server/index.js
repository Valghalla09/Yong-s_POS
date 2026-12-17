process.env.TZ = process.env.TZ || 'Asia/Manila'; // receipts and reports use the shop's local time

const express = require('express');
const path = require('path');
const fs = require('fs');
const db = require('./db');
const auth = require('./auth');
const { seedMenu, seedSampleInventory } = require('./seed');

const app = express();
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : process.env.TRUST_PROXY);
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

// Cross-site request guard: browsers always send Origin on cross-site writes.
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next();
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  let originHost = '';
  try { originHost = new URL(origin).host; } catch { /* malformed origin is rejected below */ }
  if (originHost === host || allowedOrigins.includes(origin)) return next();
  res.status(403).json({ error: 'Cross-site request blocked' });
});

// Health check for the hosting platform: OK only when the database answers.
app.get('/api/health', async (req, res) => {
  try {
    await db.raw('select 1');
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false });
  }
});

app.use('/api', auth.publicRouter);
app.use('/api', auth.requireAuth);
app.use('/api', require('./routes/menu'));
app.use('/api', require('./routes/ingredients'));
app.use('/api', require('./routes/orders'));
app.use('/api', require('./reports'));
app.use('/api', auth.router);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Production: serve the built React app (run `npm run build` first).
const dist = path.join(__dirname, '..', 'dist');
if (fs.existsSync(path.join(dist, 'index.html'))) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// One place that turns errors into clean JSON replies
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
  if (err.status) return res.status(err.status).json({ error: err.message });
  const msg = String(err.message || '');
  if (err.code === '23505' || msg.includes('UNIQUE constraint')) return res.status(409).json({ error: 'That name already exists' });
  if (['23503', '23514'].includes(err.code) || msg.includes('FOREIGN KEY') || msg.includes('CHECK constraint'))
    return res.status(400).json({ error: 'Invalid data' });
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

const PORT = Number(process.env.PORT || 3000);
(async () => {
  await db.ensureSchema();
  if (process.env.AUTO_SEED !== 'false') {
    const n = await seedMenu();
    if (n) console.log(`Loaded starter menu: ${n} items.`);
  }
  if (process.env.SAMPLE_DATA !== 'false') {
    const inv = await seedSampleInventory();
    if (inv.ingredients) console.log(`Loaded sample inventory: ${inv.ingredients} ingredients, ${inv.recipes} recipes.`);
  }
  app.listen(PORT, () => console.log(`Yong's Food Hub POS API on http://localhost:${PORT} (${db.isPostgres ? 'PostgreSQL' : 'SQLite'})`));
})().catch((err) => { console.error('Failed to start:', err); process.exit(1); });
