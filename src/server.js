const express = require('express');
const path = require('path');
require('./db'); // makes sure the database and tables exist

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public'))); // the POS screen

const auth = require('./auth');
app.use('/api', auth.publicRouter);
app.use('/api', auth.requireAuth);
app.use('/api', require('./routes/menu'));
app.use('/api', require('./routes/ingredients'));
app.use('/api', require('./routes/orders'));
app.use('/api', require('./reports'));
app.use('/api', auth.router);

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// One place that turns errors into clean JSON replies
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
  if (err.status) return res.status(err.status).json({ error: err.message });
  const msg = String(err.message || '');
  if (msg.includes('UNIQUE constraint')) return res.status(409).json({ error: 'That name already exists' });
  if (msg.includes('FOREIGN KEY') || msg.includes('CHECK constraint')) return res.status(400).json({ error: 'Invalid data' });
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, () => console.log(`Resto POS running at http://localhost:${PORT}`));
