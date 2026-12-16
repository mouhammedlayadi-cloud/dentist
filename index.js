'use strict';
const { isSupabaseConfigured, ENV } = require('../config');
let cachedStore = null;
function getStore() {
  if (cachedStore) return cachedStore;
  if (isSupabaseConfigured('admin')) {
    const { createSupabaseStore } = require('./supabase');
    cachedStore = createSupabaseStore();
    return cachedStore;
  }
  if (ENV.isServerless) {
    throw new Error('Missing Supabase environment variables (SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY) in serverless environment.');
  }
  const { createSqliteStore } = require('./sqlite');
  cachedStore = createSqliteStore();
  return cachedStore;
}
module.exports = { getStore };
