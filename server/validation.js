const fields = {
  title: 180, organization: 160, domain: 100, description: 4000,
  skills: 1000, contact_email: 254
};
const statuses = ['Open', 'Under review', 'Assigned', 'Completed', 'Closed'];

export function validateOpportunity(input) {
  const errors = {};
  const value = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { errors: { body: 'A JSON object is required.' }, value };
  }
  for (const [key, max] of Object.entries(fields)) {
    if (input[key] != null && typeof input[key] !== 'string') {
      errors[key] = 'Must be text.';
      continue;
    }
    value[key] = (input[key] ?? '').trim();
    if (value[key].length > max) errors[key] = `Maximum ${max} characters.`;
  }
  for (const key of ['title', 'organization', 'domain', 'description']) {
    if (!value[key]) errors[key] = 'Required.';
  }
  if (value.contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.contact_email)) {
    errors.contact_email = 'Enter a valid email address.';
  }
  value.status = input.status ?? 'Open';
  if (!statuses.includes(value.status)) errors.status = 'Invalid status.';
  value.team_size = input.team_size ?? 4;
  if (!Number.isInteger(value.team_size) || value.team_size < 1 || value.team_size > 20) {
    errors.team_size = 'Team size must be an integer from 1 to 20.';
  }
  value.deadline = input.deadline || null;
  if (value.deadline !== null) {
    if (typeof value.deadline !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.deadline) ||
        Number.isNaN(Date.parse(value.deadline)) ||
        new Date(value.deadline).toISOString().slice(0, 10) !== value.deadline) {
      errors.deadline = 'Enter a valid date in YYYY-MM-DD format.';
    }
  }
  return { errors, value };
}

export function validId(id) {
  return /^[1-9]\d{0,9}$/.test(id) && Number(id) <= 2147483647;
}
