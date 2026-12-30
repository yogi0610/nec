import express from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { validateOpportunity, validId } from './validation.js';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const columns = `id, title, organization, domain, description, skills, contact_email,
  status, team_size, to_char(deadline, 'YYYY-MM-DD') AS deadline, is_sample, version,
  created_at, updated_at`;
const values = v => [v.title, v.organization, v.domain, v.description, v.skills,
  v.contact_email, v.status, v.team_size, v.deadline];
const digest = s => createHash('sha256').update(s).digest();

export function createApp(pool, options = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });
  app.get('/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1 FROM capstone.opportunities LIMIT 1');
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({ status: 'unavailable' });
    }
  });
  const password = options.password ?? process.env.APP_PASSWORD;
  const username = options.username ?? process.env.APP_USERNAME ?? 'coordinator';
  if (password) {
    const expected = digest(`${username}:${password}`);
    app.use((req, res, next) => {
      const auth = req.get('authorization') || '';
      const supplied = auth.startsWith('Basic ') ? Buffer.from(auth.slice(6), 'base64').toString('utf8') : '';
      if (!timingSafeEqual(expected, digest(supplied))) {
        res.set('WWW-Authenticate', 'Basic realm="NEC Capstone", charset="UTF-8"');
        return res.status(401).send('Authentication required.');
      }
      next();
    });
  }
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.get('origin');
      // Browsers send Origin for cross-site writes. Nginx must preserve Host.
      if (origin) {
        try {
          if (new URL(origin).host !== req.get('host')) return res.status(403).json({ error: 'Cross-origin request rejected.' });
        } catch {
          return res.status(403).json({ error: 'Invalid origin.' });
        }
      }
      if (req.method !== 'DELETE' && !req.is('application/json')) {
        return res.status(415).json({ error: 'JSON content type required.' });
      }
      if (req.method === 'DELETE' && req.get('sec-fetch-site') === 'cross-site') {
        return res.status(403).json({ error: 'Cross-site request rejected.' });
      }
    }
    next();
  });
  app.use('/api', express.json({ limit: '32kb' }));

  app.get('/api/opportunities', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 180) : '';
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const page = Math.max(1, Math.min(100000, Number.parseInt(req.query.page, 10) || 1));
    const params = [q, status];
    const where = `WHERE ($1 = '' OR strpos(lower(title || ' ' || organization || ' ' || domain || ' ' || skills), lower($1)) > 0)
      AND ($2 = '' OR status = $2)`;
    const count = await pool.query(`SELECT count(*)::int AS total FROM capstone.opportunities ${where}`, params);
    const result = await pool.query(`SELECT ${columns} FROM capstone.opportunities ${where}
      ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET $3`, [...params, (page - 1) * 20]);
    res.json({ items: result.rows, total: count.rows[0].total, page });
  });
  app.param('id', (req, res, next, id) => {
    if (!validId(id)) return res.status(400).json({ error: 'Invalid ID.' });
    next();
  });
  app.get('/api/opportunities/:id', async (req, res) => {
    const result = await pool.query(`SELECT ${columns} FROM capstone.opportunities WHERE id = $1`, [req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Opportunity not found.' });
    res.json(result.rows[0]);
  });
  app.post('/api/opportunities', async (req, res) => {
    const { errors, value } = validateOpportunity(req.body);
    if (Object.keys(errors).length) return res.status(400).json({ error: 'Check the form fields.', fields: errors });
    const result = await pool.query(`INSERT INTO capstone.opportunities
      (title, organization, domain, description, skills, contact_email, status, team_size, deadline)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING ${columns}`, values(value));
    res.status(201).json(result.rows[0]);
  });
  app.put('/api/opportunities/:id', async (req, res) => {
    const { errors, value } = validateOpportunity(req.body);
    if (Object.keys(errors).length) return res.status(400).json({ error: 'Check the form fields.', fields: errors });
    if (!Number.isInteger(req.body.version) || req.body.version < 1) return res.status(400).json({ error: 'Version is required.' });
    const result = await pool.query(`UPDATE capstone.opportunities SET
      title=$1, organization=$2, domain=$3, description=$4, skills=$5, contact_email=$6,
      status=$7, team_size=$8, deadline=$9, version=version+1, updated_at=now()
      WHERE id=$10 AND version=$11 RETURNING ${columns}`, [...values(value), req.params.id, req.body.version]);
    if (!result.rowCount) return conflictOrMissing(pool, req.params.id, res);
    res.json(result.rows[0]);
  });
  app.delete('/api/opportunities/:id', async (req, res) => {
    const version = Number(req.query.version);
    if (!Number.isInteger(version) || version < 1) return res.status(400).json({ error: 'Version is required.' });
    const result = await pool.query('DELETE FROM capstone.opportunities WHERE id=$1 AND version=$2 RETURNING id', [req.params.id, version]);
    if (!result.rowCount) return conflictOrMissing(pool, req.params.id, res);
    res.status(204).end();
  });
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint not found.' }));
  app.use(express.static(dist));
  app.use((error, _req, res, _next) => {
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large.' });
    console.error('Request failed:', error.message);
    res.status(500).json({ error: 'An internal error occurred.' });
  });
  return app;
}

async function conflictOrMissing(pool, id, res) {
  const found = await pool.query('SELECT 1 FROM capstone.opportunities WHERE id=$1', [id]);
  return found.rowCount
    ? res.status(409).json({ error: 'This opportunity changed. Refresh and try again.' })
    : res.status(404).json({ error: 'Opportunity not found.' });
}
