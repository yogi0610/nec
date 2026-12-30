import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';

async function withServer(pool, options, run) {
  const server = createApp(pool, options).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await run(base); } finally {
    await new Promise(resolve => server.close(resolve));
  }
}
const input = { title: 'Project', organization: 'Lab', domain: 'Web', description: 'Build a portal.' };

test('CRUD routes use parameterized queries and handle missing or stale rows', async () => {
  const calls = [];
  const pool = { query: async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes('count(*)')) return { rows: [{ total: 1 }] };
    if (sql.includes('INSERT INTO')) return { rowCount: 1, rows: [{ id: 1, ...input }] };
    if (sql.includes('UPDATE ')) return { rowCount: 0, rows: [] };
    if (sql.includes('SELECT 1 FROM')) return { rowCount: 1, rows: [{}] };
    if (sql.includes('DELETE FROM')) return { rowCount: 1, rows: [{ id: 1 }] };
    return { rowCount: 1, rows: [{ id: 1, ...input }] };
  } };
  await withServer(pool, { password: '' }, async base => {
    const json = { 'Content-Type': 'application/json' };
    let response = await fetch(base + '/api/opportunities?q=web');
    assert.equal((await response.json()).total, 1);
    response = await fetch(base + '/api/opportunities', { method: 'POST', headers: json, body: JSON.stringify(input) });
    assert.equal(response.status, 201);
    response = await fetch(base + '/api/opportunities/1');
    assert.equal(response.status, 200);
    response = await fetch(base + '/api/opportunities/1', { method: 'PUT', headers: json, body: JSON.stringify({ ...input, version: 1 }) });
    assert.equal(response.status, 409);
    response = await fetch(base + '/api/opportunities/1?version=1', { method: 'DELETE' });
    assert.equal(response.status, 204);
    assert.ok(calls.some(c => c.sql.includes('INSERT INTO') && c.sql.includes('$1') && c.params[0] === 'Project'));
  });
});
test('rejects invalid input and cross-origin writes', async () => {
  await withServer({ query: async () => { throw new Error('Unexpected query'); } }, { password: '' }, async base => {
    const headers = { 'Content-Type': 'application/json' };
    assert.equal((await fetch(base + '/api/opportunities', { method: 'POST', headers, body: '{}' })).status, 400);
    assert.equal((await fetch(base + '/api/opportunities', { method: 'POST', headers: { ...headers, Origin: 'https://example.org' }, body: JSON.stringify(input) })).status, 403);
    assert.equal((await fetch(base + '/api/opportunities/0')).status, 400);
  });
});
test('basic authentication protects the application', async () => {
  await withServer({ query: async () => ({ rows: [] }) }, { username: 'staff', password: 'secret' }, async base => {
    assert.equal((await fetch(base + '/api/opportunities')).status, 401);
    const headers = { Authorization: 'Basic ' + Buffer.from('staff:secret').toString('base64') };
    assert.equal((await fetch(base + '/api/opportunities/1', { headers })).status, 404);
  });
});
