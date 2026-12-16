'use strict';

const express = require('express');
const { CLINIC, ENV, isSmtpConfigured, isSmtpAwaitingPassword } = require('../config');
const {
  createRateLimiter,
  setSessionCookie,
  clearSessionCookie,
  getRequestSessionTokens,
  makeAuthMiddleware,
  requireCsrf,
} = require('../security');
const { parseIsoDate, normalizeAndValidatePhone } = require('../validation');
const { createCmsRouter } = require('./cms');

const VALID_STATUSES = Object.keys(CLINIC.statuses);

function createAdminRouter(store) {
  const router = express.Router();
  const requireAuth = makeAuthMiddleware(store);

  router.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  // Public auth-mode discovery for login label (never exposes secrets)
  router.get('/auth-mode', async (_req, res, next) => {
    try {
      const needsSetup = typeof store.needsAdminSetup === 'function' ? Boolean(await store.needsAdminSetup()) : false;
      res.json({
        driver: store.driver,
        authMode: store.authMode,
        appMode: ENV.appMode,
        publicSiteUrl: ENV.publicSiteUrl,
        needsSetup,
      });
    } catch (err) {
      next(err);
    }
  });

  const setupLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 10,
    keyPrefix: 'admin_setup',
    message: 'تم تجاوز عدد محاولات الإعداد. يرجى المحاولة لاحقاً.',
  });

  // One-time initial admin creation (ONLY in local SQLite mode when 0 users exist)
  router.post('/setup', setupLimiter, async (req, res, next) => {
    try {
      if (store.authMode !== 'local' || typeof store.createInitialAdmin !== 'function') {
        return res.status(403).json({ error: 'الإعداد الأولي غير متاح في هذا الوضع.' });
      }
      if (!(await store.needsAdminSetup())) {
        return res.status(403).json({ error: 'تم إعداد حساب المدير مسبقاً.' });
      }
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const username = typeof body.username === 'string' ? body.username.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      if (!/^[A-Za-z0-9._@-]{3,60}$/.test(username)) {
        return res.status(400).json({ error: 'اسم المستخدم يجب أن يتكون من 3 إلى 60 حرفاً (أحرف إنجليزية أو أرقام).' });
      }
      if (password.length < 8 || password.length > 128) {
        return res.status(400).json({ error: 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.' });
      }
      const user = await store.createInitialAdmin(username, password);
      if (!user) {
        return res.status(403).json({ error: 'تم إعداد حساب المدير مسبقاً.' });
      }
      const { token, csrfToken } = await store.createSession(user);
      setSessionCookie(req, res, token);
      const payload = {
        ok: true,
        user: { username: user.username, role: user.role || 'admin' },
        csrfToken,
        driver: store.driver,
        authMode: store.authMode,
        smtpConfigured: isSmtpConfigured(),
        smtpAwaitingPassword: isSmtpAwaitingPassword(),
        notifyEmail: ENV.smtp.notifyEmail || 'غير محدد',
      };
      if (!ENV.strictFrameProtection) {
        payload.sessionToken = token;
      }
      return res.status(201).json(payload);
    } catch (err) {
      return next(err);
    }
  });

  const loginLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 12,
    keyPrefix: 'admin_login',
    message: 'تم تجاوز عدد محاولات تسجيل الدخول. يرجى الانتظار 15 دقيقة ثم المحاولة مجدداً.',
  });

  router.post('/login', loginLimiter, async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const username = typeof body.username === 'string' ? body.username.trim().slice(0, 120) : '';
      const password = typeof body.password === 'string' ? body.password.slice(0, 160) : '';

      if (!username || !password) {
        return res.status(400).json({ error: 'يرجى إدخال بيانات الدخول كاملة.' });
      }

      let user;
      try {
        user = await store.authenticateAdmin(username, password);
      } catch (authErr) {
        if (authErr && authErr.status === 403) {
          return res.status(403).json({ error: 'هذا الحساب غير مخوّل للدخول إلى لوحة التحكم.' });
        }
        throw authErr;
      }

      if (!user) {
        return res.status(401).json({
          error: store.authMode === 'supabase'
            ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
            : 'اسم المستخدم أو كلمة المرور غير صحيحة.',
        });
      }

      const { token, csrfToken } = await store.createSession(user);
      setSessionCookie(req, res, token);

      const payload = {
        ok: true,
        user: { username: user.username, role: user.role || 'admin' },
        csrfToken,
        driver: store.driver,
        authMode: store.authMode,
        smtpConfigured: isSmtpConfigured(),
        smtpAwaitingPassword: isSmtpAwaitingPassword(),
        notifyEmail: ENV.smtp.notifyEmail || 'غير محدد',
      };
      if (!ENV.strictFrameProtection) {
        payload.sessionToken = token;
      }
      return res.json(payload);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/logout', async (req, res) => {
    try {
      for (const token of getRequestSessionTokens(req)) {
        await store.destroySessionByToken(token);
      }
    } catch (_) { /* ignore */ }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({
      authenticated: true,
      user: { username: req.session.username, role: req.session.role || 'admin' },
      csrfToken: req.session.csrf_token,
      driver: store.driver,
      authMode: store.authMode,
      smtpConfigured: isSmtpConfigured(),
      smtpAwaitingPassword: isSmtpAwaitingPassword(),
      notifyEmail: ENV.smtp.notifyEmail || 'غير محدد',
    });
  });

  // --- Appointments ---
  router.get('/appointments', requireAuth, async (req, res, next) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : 'all';
      const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
      const dateRaw = typeof req.query.date === 'string' ? req.query.date.trim() : '';
      const date = dateRaw && parseIsoDate(dateRaw) ? dateRaw : '';
      const sort = typeof req.query.sort === 'string' ? req.query.sort.trim() : 'date_asc';

      const { rows, counts } = await store.listAppointments({ status, q, date, sort, validStatuses: VALID_STATUSES });
      const appointments = rows.map((row) => ({
        ...row,
        phone_formatted: normalizeAndValidatePhone(row.phone).formatted || row.phone,
      }));
      res.json({ appointments, counts });
    } catch (err) { next(err); }
  });

  router.patch('/appointments/:id', requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'معرّف الطلب غير صالح.' });
      const status = req.body && typeof req.body.status === 'string' ? req.body.status.trim() : '';
      if (!VALID_STATUSES.includes(status)) return res.status(400).json({ error: 'حالة الطلب غير صالحة.' });

      const updated = await store.updateAppointmentStatus(id, status);
      if (!updated) return res.status(404).json({ error: 'لم يتم العثور على الطلب المطلوب.' });
      res.json({
        ok: true,
        appointment: {
          ...updated,
          phone_formatted: normalizeAndValidatePhone(updated.phone).formatted || updated.phone,
        },
      });
    } catch (err) { next(err); }
  });

  router.delete('/appointments/:id', requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'معرّف الطلب غير صالح.' });
      const ok = await store.deleteAppointment(id);
      if (!ok) return res.status(404).json({ error: 'لم يتم العثور على الطلب المطلوب.' });
      res.json({ ok: true });
    } catch (err) { next(err); }
  });

  router.get('/email-logs', requireAuth, async (req, res, next) => {
    try {
      const logs = await store.listEmailLogs(30);
      res.json({
        smtpConfigured: isSmtpConfigured(),
        notifyEmail: ENV.smtp.notifyEmail || 'غير محدد',
        logs,
      });
    } catch (err) { next(err); }
  });

  router.post('/change-password', requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const currentPassword = typeof body.current_password === 'string' ? body.current_password : '';
      const newPassword = typeof body.new_password === 'string' ? body.new_password : '';
      if (!currentPassword || !newPassword) {
        return res.status(400).json({ error: 'يرجى إدخال كلمة المرور الحالية والجديدة.' });
      }
      if (newPassword.length < 8 || newPassword.length > 128) {
        return res.status(400).json({ error: 'يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.' });
      }
      const result = await store.changeAdminPassword(req.session, currentPassword, newPassword);
      if (!result.ok) return res.status(400).json({ error: result.error });
      res.json({ ok: true, message: 'تم تحديث كلمة المرور بنجاح.' });
    } catch (err) { next(err); }
  });

  // Mount full CMS endpoints
  router.use('/cms', createCmsRouter(store, requireAuth, requireCsrf));

  return router;
}

module.exports = { createAdminRouter };
