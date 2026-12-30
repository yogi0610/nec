import pg from 'pg';
import { sampleProjects } from './samples.js';

const { Pool, Client } = pg;

function config(database) {
  return {
    host: process.env.PGHOST || 'localhost',
    port: Number(process.env.PGPORT || 5432),
    user: process.env.PGUSER || 'postgres',
    password: process.env.PGPASSWORD,
    database,
    connectionTimeoutMillis: 10000,
    ...(process.env.PGSSL === 'true' ? { ssl: { rejectUnauthorized: true } } : {})
  };
}

export async function initializeDatabase() {
  const name = process.env.PGDATABASE || 'NEC';
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(name)) {
    throw new Error('PGDATABASE must be a PostgreSQL identifier of at most 63 characters.');
  }
  const maintenance = new Client(config(process.env.PGMAINTENANCE_DB || 'postgres'));
  await maintenance.connect();
  try {
    // Serialize creation across simultaneous application starts.
    await maintenance.query('SELECT pg_advisory_lock(18403, 1)');
    const existing = await maintenance.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (!existing.rowCount) {
      try {
        await maintenance.query(`CREATE DATABASE "${name}"`);
      } catch (error) {
        if (error.code !== '42P04') throw error;
      }
    }
  } finally {
    await maintenance.end();
  }

  const pool = new Pool({ ...config(name), max: 10 });
  pool.on('error', error => console.error('Idle database connection error:', error.message));
  const client = await pool.connect();
  let released = false;
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(18403, 2)');
    await client.query(`
      CREATE SCHEMA IF NOT EXISTS capstone;
      CREATE TABLE IF NOT EXISTS capstone.migrations (
        name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS capstone.opportunities (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        title varchar(180) NOT NULL,
        organization varchar(160) NOT NULL,
        domain varchar(100) NOT NULL,
        description text NOT NULL,
        skills text NOT NULL DEFAULT '',
        contact_email varchar(254) NOT NULL DEFAULT '',
        status text NOT NULL DEFAULT 'Open'
          CHECK (status IN ('Open','Under review','Assigned','Completed','Closed')),
        team_size integer NOT NULL DEFAULT 4 CHECK (team_size BETWEEN 1 AND 20),
        deadline date,
        is_sample boolean NOT NULL DEFAULT false,
        version integer NOT NULL DEFAULT 1,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS opportunities_status_idx ON capstone.opportunities(status);
    `);
    if (process.env.SEED_SAMPLE_DATA === 'true') {
      const seeded = await client.query("SELECT 1 FROM capstone.migrations WHERE name = 'sample-v1'");
      if (!seeded.rowCount) {
        for (const [index, row] of sampleProjects.entries()) {
          const [title, domain, skills, description] = row;
          await client.query(`
            INSERT INTO capstone.opportunities
              (title, organization, domain, description, skills, contact_email, status, team_size, deadline, is_sample)
            VALUES ($1,$2,$3,$4,$5,'',$6,$7,CURRENT_DATE + $8::integer,true)
          `, [title, 'NEC sample lab', domain, description, skills,
              ['Open', 'Open', 'Under review'][index % 3], 3 + index % 3, 14 + index * 3]);
        }
        await client.query("INSERT INTO capstone.migrations(name) VALUES ('sample-v1')");
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    client.release();
    released = true;
    await pool.end();
    throw error;
  } finally {
    if (!released) client.release();
  }
  return pool;
}
