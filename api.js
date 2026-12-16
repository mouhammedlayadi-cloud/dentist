'use strict';
process.env.APP_MODE = 'admin';
const serverless = require('serverless-http');
const { createAdminApp } = require('../../src/app-admin');
let cachedHandler = null;
module.exports.handler = async function handler(event, context) {
  context.callbackWaitsForEmptyEventLoop = false;
  if (event && typeof event.path === 'string' && event.path.startsWith('/.netlify/functions/api')) {
    event.path = event.path.slice('/.netlify/functions/api'.length) || '/';
  }
  if (!cachedHandler) {
    const { app } = createAdminApp();
    cachedHandler = serverless(app, { binary: ['image/*', 'font/*', 'video/*', 'application/octet-stream'] });
  }
  return cachedHandler(event, context);
};
