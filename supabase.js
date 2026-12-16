'use strict';

const crypto = require('crypto');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const { ENV } = require('../config');
const {
  getDefaultSiteConfig,
  getDefaultSections,
  getDefaultServices,
  getDefaultMedia,
  normalizeSiteConfig,
} = require('../defaults');
const { sha256, generateSessionTokens } = require('../security');
const { getAlgiersNow, addDaysToIso } = require('../validation');

function createSupabaseStore() {
  const { url, anonKey, serviceRoleKey, bucket } = ENV.supabase;
  const authOpts = {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    ...(typeof globalThis.WebSocket === 'undefined' ? { realtime: { transport: require('ws') } } : {}),
  };
  const admin = createClient(url, serviceRoleKey, authOpts);
  const anon = createClient(url, anonKey, authOpts);

  let seededPromise = null;
  async function ensureSeeded() {
    if (seededPromise) return seededPromise;
    seededPromise = (async () => {
      const { data, error } = await admin.from('site_config').select('id').eq('id', 1).maybeSingle();
      if (error) {
        seededPromise = null;
        throw new Error(`Supabase schema not initialized (${error.message}). Run supabase/schema.sql first.`);
      }
      if (!data) {
        const def = getDefaultSiteConfig();
        await admin.from('site_config').upsert({
          id: 1,
          draft_json: def,
          published_json: def,
          has_draft_changes: false,
        }, { onConflict: 'id', ignoreDuplicates: true });

        await admin.from('site_sections').upsert(
          getDefaultSections().map((s) => ({
            ...s,
            draft_sort_order: s.sort_order,
            draft_is_visible: s.is_visible,
          })),
          { onConflict: 'key', ignoreDuplicates: true }
        );

        await admin.from('services').upsert(getDefaultServices(), {
          onConflict: 'slug',
          ignoreDuplicates: true,
        });

        const { count } = await admin.from('media_assets').select('id', { count: 'exact', head: true });
        if (!count) {
          await admin.from('media_assets').insert(getDefaultMedia());
        }
      }
    })();
    return seededPromise;
  }

  function unwrap(res, label) {
    if (res.error) {
      const err = new Error(res.error.message || `Supabase error (${label})`);
      err.code = res.error.code;
      throw err;
    }
    return res.data;
  }

  return {
    driver: 'supabase',
    authMode: 'supabase',
    bucket,

    close() {},

    // --- Auth & Sessions (Supabase Auth + admin_profiles + opaque admin_sessions) ---
    async authenticateAdmin(email, password) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) return null;

      const { data, error } = await anon.auth.signInWithPassword({ email: cleanEmail, password });
      if (error || !data?.user) return null;

      const { data: profile, error: profErr } = await admin
        .from('admin_profiles')
        .select('id, email, full_name, role')
        .eq('id', data.user.id)
        .in('role', ['admin', 'secretary'])
        .maybeSingle();

      if (profErr || !profile) {
        const denied = new Error('NOT_ADMIN');
        denied.status = 403;
        throw denied;
      }

      return { id: profile.id, username: profile.email, email: profile.email, full_name: profile.full_name, role: profile.role };
    },

    async createSession(user) {
      const { token, csrfToken, expiresAt } = generateSessionTokens();
      unwrap(
        await admin.from('admin_sessions').insert({
          token_hash: sha256(token),
          user_id: user.id,
          email: user.email || user.username,
          role: user.role || 'admin',
          csrf_token: csrfToken,
          expires_at: expiresAt,
        }),
        'createSession'
      );
      return { token, csrfToken, expiresAt };
    },

    async getSessionByToken(token) {
      const { data: row, error } = await admin
        .from('admin_sessions')
        .select('id, user_id, email, role, csrf_token, expires_at')
        .eq('token_hash', sha256(token))
        .maybeSingle();
      if (error || !row) return null;
      if (Date.now() > Number(row.expires_at)) {
        await admin.from('admin_sessions').delete().eq('id', row.id);
        return null;
      }
      // Verify role is still active in admin_profiles
      const { data: profile } = await admin
        .from('admin_profiles')
        .select('role')
        .eq('id', row.user_id)
        .in('role', ['admin', 'secretary'])
        .maybeSingle();
      if (!profile) {
        await admin.from('admin_sessions').delete().eq('user_id', row.user_id);
        return null;
      }
      return { ...row, username: row.email, role: profile.role };
    },

    async destroySessionByToken(token) {
      await admin.from('admin_sessions').delete().eq('token_hash', sha256(token));
    },

    async pruneExpiredSessions() {
      await admin.from('admin_sessions').delete().lt('expires_at', Date.now());
    },

    async changeAdminPassword(session, currentPassword, newPassword) {
      const { error: checkErr } = await anon.auth.signInWithPassword({
        email: session.email || session.username,
        password: currentPassword,
      });
      if (checkErr) return { ok: false, error: 'كلمة المرور الحالية غير صحيحة.' };

      const { error: updErr } = await admin.auth.admin.updateUserById(session.user_id, { password: newPassword });
      if (updErr) return { ok: false, error: updErr.message || 'تعذر تحديث كلمة المرور.' };

      await admin.from('admin_sessions').delete().eq('user_id', session.user_id).neq('id', session.id);
      return { ok: true };
    },

    // --- Site Config & Sections ---
    async getSiteConfigRow() {
      await ensureSeeded();
      const row = unwrap(await admin.from('site_config').select('*').eq('id', 1).single(), 'getSiteConfig');
      return {
        draft: normalizeSiteConfig(row.draft_json),
        published: normalizeSiteConfig(row.published_json),
        has_draft_changes: Boolean(row.has_draft_changes),
        updated_at: row.updated_at,
        published_at: row.published_at,
      };
    },

    async saveSiteDraft(draftConfig, sectionsDraft) {
      await ensureSeeded();
      const clean = normalizeSiteConfig(draftConfig);
      unwrap(
        await admin
          .from('site_config')
          .update({ draft_json: clean, has_draft_changes: true, updated_at: new Date().toISOString() })
          .eq('id', 1),
        'saveSiteDraft'
      );
      if (Array.isArray(sectionsDraft)) {
        for (const s of sectionsDraft) {
          await admin
            .from('site_sections')
            .update({ draft_sort_order: Number(s.sort_order) || 1, draft_is_visible: Boolean(s.is_visible) })
            .eq('key', String(s.key));
        }
      }
      return this.getSiteConfigRow();
    },

    async publishSite({ promoteDraftServices = false, promoteDraftPages = false } = {}) {
      const row = await this.getSiteConfigRow();
      const now = new Date().toISOString();
      unwrap(
        await admin
          .from('site_config')
          .update({ published_json: row.draft, has_draft_changes: false, published_at: now, updated_at: now })
          .eq('id', 1),
        'publishSite'
      );
      const secs = await this.listSections();
      for (const s of secs) {
        await admin
          .from('site_sections')
          .update({ sort_order: s.draft_sort_order, is_visible: s.draft_is_visible })
          .eq('key', s.key);
      }
      if (promoteDraftServices) {
        await admin.from('services').update({ status: 'published', updated_at: now }).eq('status', 'draft');
      }
      if (promoteDraftPages) {
        await admin.from('pages').update({ is_published: true, updated_at: now }).eq('is_published', false);
      }
      return this.getSiteConfigRow();
    },

    async discardSiteDraft() {
      const row = await this.getSiteConfigRow();
      unwrap(
        await admin
          .from('site_config')
          .update({ draft_json: row.published, has_draft_changes: false, updated_at: new Date().toISOString() })
          .eq('id', 1),
        'discardSiteDraft'
      );
      const secs = await this.listSections();
      for (const s of secs) {
        await admin
          .from('site_sections')
          .update({ draft_sort_order: s.sort_order, draft_is_visible: s.is_visible })
          .eq('key', s.key);
      }
      return this.getSiteConfigRow();
    },

    async listSections() {
      await ensureSeeded();
      return unwrap(await admin.from('site_sections').select('*').order('draft_sort_order', { ascending: true }), 'listSections');
    },

    async getPublicBundle({ preview = false } = {}) {
      await ensureSeeded();
      const [cfgRes, secRes, svcRes, medRes, pgRes] = await Promise.all([
        admin.from('site_config').select('*').eq('id', 1).single(),
        admin.from('site_sections').select('*').order(preview ? 'draft_sort_order' : 'sort_order', { ascending: true }),
        preview
          ? admin.from('services').select('*').eq('is_visible', true).order('sort_order').order('id')
          : admin.from('services').select('*').eq('is_visible', true).eq('status', 'published').order('sort_order').order('id'),
        admin.from('media_assets').select('*').eq('is_visible', true).order('sort_order').order('id', { ascending: false }),
        preview
          ? admin.from('pages').select('*').order('sort_order').order('id')
          : admin.from('pages').select('*').eq('is_published', true).order('sort_order').order('id'),
      ]);
      const cfg = unwrap(cfgRes, 'bundle.cfg');
      const sections = unwrap(secRes, 'bundle.sec').map((s) => ({
        key: s.key,
        label_ar: s.label_ar,
        sort_order: preview ? s.draft_sort_order : s.sort_order,
        is_visible: preview ? s.draft_is_visible : s.is_visible,
      }));
      return {
        config: normalizeSiteConfig(preview ? cfg.draft_json : cfg.published_json),
        sections,
        services: unwrap(svcRes, 'bundle.svc'),
        media: unwrap(medRes, 'bundle.med'),
        pages: unwrap(pgRes, 'bundle.pg'),
        meta: { updated_at: cfg.updated_at, published_at: cfg.published_at },
      };
    },

    // --- Services CRUD ---
    async listServices() {
      await ensureSeeded();
      return unwrap(await admin.from('services').select('*').order('sort_order').order('id'), 'listServices');
    },
    async createService(data) {
      await ensureSeeded();
      const { data: last } = await admin.from('services').select('sort_order').order('sort_order', { ascending: false }).limit(1);
      const nextOrder = (last?.[0]?.sort_order || 0) + 1;
      return unwrap(
        await admin.from('services').insert({
          slug: data.slug,
          icon: data.icon,
          title_ar: data.title_ar,
          title_fr: data.title_fr,
          title_en: data.title_en,
          desc_ar: data.desc_ar,
          desc_fr: data.desc_fr,
          desc_en: data.desc_en,
          tags_ar: data.tags_ar || [],
          tags_fr: data.tags_fr || [],
          tags_en: data.tags_en || [],
          image_url: data.image_url || '',
          sort_order: data.sort_order ?? nextOrder,
          is_visible: Boolean(data.is_visible),
          status: data.status || 'published',
        }).select('*').single(),
        'createService'
      );
    },
    async updateService(id, data) {
      const patch = { ...data, updated_at: new Date().toISOString() };
      delete patch.id;
      const { data: row, error } = await admin.from('services').update(patch).eq('id', id).select('*').maybeSingle();
      if (error) throw error;
      return row;
    },
    async deleteService(id) {
      const { data, error } = await admin.from('services').delete().eq('id', id).select('id');
      if (error) throw error;
      return Array.isArray(data) && data.length > 0;
    },
    async reorderServices(ids) {
      for (let i = 0; i < ids.length; i++) {
        await admin.from('services').update({ sort_order: i + 1 }).eq('id', Number(ids[i]));
      }
    },

    // --- Media CRUD + Supabase Storage ---
    async listMedia() {
      await ensureSeeded();
      return unwrap(await admin.from('media_assets').select('*').order('sort_order').order('id', { ascending: false }), 'listMedia');
    },
    async getMediaById(id) {
      const { data, error } = await admin.from('media_assets').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data;
    },
    async createSignedUpload(fileName) {
      const cleanName = path.basename(fileName || 'file').replace(/[^a-zA-Z0-9._-]/g, '') || 'file';
      const storagePath = `uploads/${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${cleanName}`;
      const { data, error } = await admin.storage.from(bucket).createSignedUploadUrl(storagePath);
      if (error) throw error;
      const pub = admin.storage.from(bucket).getPublicUrl(storagePath);
      return {
        storage_path: storagePath,
        signed_url: data.signedUrl,
        token: data.token,
        public_url: pub.data.publicUrl,
      };
    },
    async saveUploadedFile(buffer, fileName, mimeType) {
      const cleanName = path.basename(fileName || 'file').replace(/[^a-zA-Z0-9._-]/g, '') || 'file';
      const storagePath = `uploads/${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${cleanName}`;
      const { error } = await admin.storage.from(bucket).upload(storagePath, buffer, {
        contentType: mimeType || 'application/octet-stream',
        upsert: false,
      });
      if (error) throw error;
      const pub = admin.storage.from(bucket).getPublicUrl(storagePath);
      return { storage_path: storagePath, url: pub.data.publicUrl };
    },
    async deleteStorageFile(storagePath) {
      if (!storagePath) return;
      await admin.storage.from(bucket).remove([storagePath]);
    },
    async createMedia(data) {
      await ensureSeeded();
      const { data: last } = await admin.from('media_assets').select('sort_order').order('sort_order', { ascending: false }).limit(1);
      const nextOrder = (last?.[0]?.sort_order || 0) + 1;
      return unwrap(
        await admin.from('media_assets').insert({
          kind: data.kind,
          usage: data.usage || 'gallery',
          title_ar: data.title_ar || '',
          title_fr: data.title_fr || '',
          title_en: data.title_en || '',
          alt_ar: data.alt_ar || '',
          alt_fr: data.alt_fr || '',
          alt_en: data.alt_en || '',
          url: data.url,
          storage_path: data.storage_path || '',
          mime_type: data.mime_type || 'image/jpeg',
          size_bytes: Number(data.size_bytes) || 0,
          width: data.width || null,
          height: data.height || null,
          sort_order: data.sort_order ?? nextOrder,
          is_visible: data.is_visible !== false,
        }).select('*').single(),
        'createMedia'
      );
    },
    async updateMedia(id, data) {
      const patch = { ...data };
      delete patch.id;
      const { data: row, error } = await admin.from('media_assets').update(patch).eq('id', id).select('*').maybeSingle();
      if (error) throw error;
      return row;
    },
    async deleteMedia(id) {
      const row = await this.getMediaById(id);
      if (!row) return null;
      await admin.from('media_assets').delete().eq('id', id);
      if (row.storage_path) {
        await this.deleteStorageFile(row.storage_path);
      }
      return row;
    },

    // --- Pages CRUD ---
    async listPages() {
      await ensureSeeded();
      return unwrap(await admin.from('pages').select('*').order('sort_order').order('id'), 'listPages');
    },
    async getPageBySlug(slug, { preview = false } = {}) {
      await ensureSeeded();
      let q = admin.from('pages').select('*').eq('slug', slug);
      if (!preview) q = q.eq('is_published', true);
      const { data, error } = await q.maybeSingle();
      if (error) throw error;
      return data;
    },
    async createPage(data) {
      await ensureSeeded();
      const { data: last } = await admin.from('pages').select('sort_order').order('sort_order', { ascending: false }).limit(1);
      const nextOrder = (last?.[0]?.sort_order || 0) + 1;
      return unwrap(
        await admin.from('pages').insert({
          slug: data.slug,
          title_ar: data.title_ar,
          title_fr: data.title_fr,
          title_en: data.title_en,
          excerpt_ar: data.excerpt_ar,
          excerpt_fr: data.excerpt_fr,
          excerpt_en: data.excerpt_en,
          body_ar: data.body_ar,
          body_fr: data.body_fr,
          body_en: data.body_en,
          cover_image_url: data.cover_image_url || '',
          show_in_nav: Boolean(data.show_in_nav),
          show_in_footer: data.show_in_footer !== false,
          sort_order: data.sort_order ?? nextOrder,
          is_published: Boolean(data.is_published),
        }).select('*').single(),
        'createPage'
      );
    },
    async updatePage(id, data) {
      const patch = { ...data, updated_at: new Date().toISOString() };
      delete patch.id;
      const { data: row, error } = await admin.from('pages').update(patch).eq('id', id).select('*').maybeSingle();
      if (error) throw error;
      return row;
    },
    async deletePage(id) {
      const { data, error } = await admin.from('pages').delete().eq('id', id).select('id');
      if (error) throw error;
      return Array.isArray(data) && data.length > 0;
    },
    async reorderPages(ids) {
      for (let i = 0; i < ids.length; i++) {
        await admin.from('pages').update({ sort_order: i + 1 }).eq('id', Number(ids[i]));
      }
    },

    // --- Appointments & Emails ---
    async findDuplicateAppointment(phone, date, time) {
      const { data } = await admin
        .from('appointments')
        .select('id')
        .eq('phone', phone)
        .eq('appointment_date', date)
        .eq('appointment_time', time)
        .neq('status', 'cancelled')
        .limit(1);
      return data?.[0] || null;
    },
    async countRecentPendingByPhone(phone) {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { count } = await admin
        .from('appointments')
        .select('id', { count: 'exact', head: true })
        .eq('phone', phone)
        .eq('status', 'new')
        .gte('created_at', since);
      return count || 0;
    },
    async createAppointment(data) {
      const consentAt = new Date().toISOString();
      return unwrap(
        await admin.from('appointments').insert({
          first_name: data.first_name,
          last_name: data.last_name,
          phone: data.phone,
          service: data.service,
          appointment_date: data.appointment_date,
          appointment_time: data.appointment_time,
          note: data.note,
          lang: data.lang || 'ar',
          consent_given: 1,
          consent_at: consentAt,
          status: 'new',
        }).select('*').single(),
        'createAppointment'
      );
    },
    async listAppointments({ status = 'all', q = '', date = '', sort = 'date_asc', validStatuses = [] } = {}) {
      let query = admin.from('appointments').select('*').limit(500);
      if (status !== 'all' && validStatuses.includes(status)) query = query.eq('status', status);
      if (date) query = query.eq('appointment_date', date);
      if (q) {
        const safe = q.replace(/[%_,()]/g, '').trim();
        if (safe) {
          const digits = safe.replace(/\s+/g, '');
          query = query.or(`first_name.ilike.%${safe}%,last_name.ilike.%${safe}%,phone.ilike.%${digits}%`);
        }
      }
      if (sort === 'date_desc') {
        query = query.order('appointment_date', { ascending: false }).order('appointment_time', { ascending: false }).order('id', { ascending: false });
      } else if (sort === 'created_desc') {
        query = query.order('created_at', { ascending: false }).order('id', { ascending: false });
      } else {
        query = query.order('appointment_date', { ascending: true }).order('appointment_time', { ascending: true }).order('id', { ascending: false });
      }

      const [rowsRes, allRes] = await Promise.all([
        query,
        admin.from('appointments').select('status'),
      ]);
      const rows = unwrap(rowsRes, 'listAppointments');
      const all = unwrap(allRes, 'countAppointments');
      const counts = { all: 0, new: 0, confirmed: 0, no_answer: 0, cancelled: 0 };
      for (const r of all) {
        if (Object.prototype.hasOwnProperty.call(counts, r.status)) {
          counts[r.status] += 1;
          counts.all += 1;
        }
      }
      return { rows, counts };
    },
    async updateAppointmentStatus(id, status) {
      const { data, error } = await admin
        .from('appointments')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select('*')
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    async deleteAppointment(id) {
      const { data, error } = await admin.from('appointments').delete().eq('id', id).select('id');
      if (error) throw error;
      return Array.isArray(data) && data.length > 0;
    },
    async logEmail(entry) {
      await admin.from('email_logs').insert({
        appointment_id: entry.appointment_id,
        recipient: entry.recipient,
        subject: entry.subject,
        body_text: entry.body_text,
        status: entry.status,
        error_message: entry.error_message || null,
      });
    },
    async listEmailLogs(limit = 30) {
      return unwrap(await admin.from('email_logs').select('*').order('id', { ascending: false }).limit(limit), 'listEmailLogs');
    },

    // --- Analytics & Overview ---
    async recordPageView(pagePath) {
      const today = getAlgiersNow().dateStr;
      await admin.rpc('increment_page_view', { p_date: today, p_path: String(pagePath || '/').slice(0, 120) });
    },

    async getOverviewStats() {
      await ensureSeeded();
      const today = getAlgiersNow().dateStr;
      const start7 = addDaysToIso(today, -6);

      const [statsRes, apptsRes, recentRes, svcRes, medRes, pgRes, cfg] = await Promise.all([
        admin.from('daily_stats').select('stat_date, views'),
        admin.from('appointments').select('status, appointment_date, created_at'),
        admin.from('appointments').select('*').order('id', { ascending: false }).limit(5),
        admin.from('services').select('id, is_visible, status'),
        admin.from('media_assets').select('id', { count: 'exact', head: true }),
        admin.from('pages').select('id, is_published'),
        this.getSiteConfigRow(),
      ]);

      const statsRows = unwrap(statsRes, 'stats');
      let totalViews = 0;
      let todayViews = 0;
      const viewsMap = new Map();
      for (const r of statsRows) {
        totalViews += r.views;
        if (r.stat_date === today) todayViews += r.views;
        if (r.stat_date >= start7) viewsMap.set(r.stat_date, (viewsMap.get(r.stat_date) || 0) + r.views);
      }

      const apptRows = unwrap(apptsRes, 'appts');
      const apptCounts = { all: 0, new: 0, confirmed: 0, no_answer: 0, cancelled: 0 };
      let todayAppts = 0;
      const apptMap = new Map();
      for (const a of apptRows) {
        if (Object.prototype.hasOwnProperty.call(apptCounts, a.status)) {
          apptCounts[a.status] += 1;
          apptCounts.all += 1;
        }
        if (a.appointment_date === today && a.status !== 'cancelled') todayAppts += 1;
        const cd = String(a.created_at || '').slice(0, 10);
        if (cd >= start7) apptMap.set(cd, (apptMap.get(cd) || 0) + 1);
      }

      const series = [];
      for (let i = -6; i <= 0; i++) {
        const d = addDaysToIso(today, i);
        series.push({ date: d, views: viewsMap.get(d) || 0, appointments: apptMap.get(d) || 0 });
      }

      const svcs = unwrap(svcRes, 'svc');
      const pgs = unwrap(pgRes, 'pg');

      return {
        today,
        totalViews,
        todayViews,
        todayAppts,
        apptCounts,
        servicesCount: svcs.filter((s) => s.is_visible && s.status === 'published').length,
        servicesTotal: svcs.length,
        mediaCount: medRes.count || 0,
        pagesPublished: pgs.filter((p) => p.is_published).length,
        pagesTotal: pgs.length,
        hasDraftChanges: cfg.has_draft_changes,
        series,
        recentAppointments: unwrap(recentRes, 'recent'),
      };
    },
  };
}

module.exports = { createSupabaseStore };
