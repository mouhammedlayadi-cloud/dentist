'use strict';
process.env.APP_MODE = 'admin';
const { ENV } = require('./src/config');
const { createAdminApp } = require('./src/app-admin');
const { app, store } = createAdminApp();
const timer = setInterval(() => { store.pruneExpiredSessions().catch(() => {}); }, 60 * 60 * 1000);
timer.unref();
const port = Number(process.env.PORT) || 3001;
const server = app.listen(port, '0.0.0.0', async () => {
  console.log(`Clinic ADMIN dashboard listening on http://0.0.0.0:${port} (driver=${store.driver})`);
  if (typeof store.needsAdminSetup === 'function' && (await store.needsAdminSetup())) {
    console.log('[ADMIN] No admin account exists yet. Open / to create your first admin account.');
  }
});
function shutdown() { server.close(() => { try { store.close(); } catch (_) {} process.exit(0); }); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
