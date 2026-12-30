import test from 'node:test';
import assert from 'node:assert/strict';
import { validateOpportunity, validId } from '../server/validation.js';
import { sampleProjects } from '../server/samples.js';

const valid = { title: 'Project', organization: 'Lab', domain: 'Web', description: 'Build a portal.' };

test('valid input is trimmed and defaults are supplied', () => {
  const { errors, value } = validateOpportunity({ ...valid, title: ' Project ' });
  assert.deepEqual(errors, {});
  assert.equal(value.title, 'Project');
  assert.equal(value.status, 'Open');
  assert.equal(value.team_size, 4);
  assert.equal(value.deadline, null);
});
test('invalid fields are rejected', () => {
  const { errors } = validateOpportunity({ ...valid, title: '', status: 'Unknown',
    team_size: 21, deadline: '2026-02-30', contact_email: 'bad' });
  for (const key of ['title', 'status', 'team_size', 'deadline', 'contact_email']) assert.ok(errors[key]);
  assert.ok(validateOpportunity(null).errors.body);
  assert.ok(validateOpportunity({ ...valid, description: 'x'.repeat(4001) }).errors.description);
});
test('IDs must fit PostgreSQL integer identity', () => {
  assert.ok(validId('2147483647'));
  for (const id of ['0', '-1', '1e2', '2147483648', '1 OR 1=1']) assert.equal(validId(id), false);
});
test('sample set contains 30 distinct complete projects', () => {
  assert.equal(sampleProjects.length, 30);
  assert.equal(new Set(sampleProjects.map(row => row[0])).size, 30);
  assert.ok(sampleProjects.every(row => row.length === 4 && row.every(Boolean)));
});
