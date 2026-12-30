import { initializeDatabase } from './database.js';
import { createApp } from './app.js';

try {
  const pool = await initializeDatabase();
  const port = Number(process.env.PORT || 3000);
  if (!process.env.APP_PASSWORD) {
    console.warn('APP_PASSWORD is unset. Protect access at your reverse proxy before exposing the app.');
  }
  const server = createApp(pool).listen(port, '0.0.0.0', () => console.log(`NEC Capstone listening on port ${port}`));
  let stopping = false;
  async function shutdown() {
    if (stopping) return;
    stopping = true;
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  }
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
} catch (error) {
  console.error('Startup failed:', error.message);
  process.exitCode = 1;
}
