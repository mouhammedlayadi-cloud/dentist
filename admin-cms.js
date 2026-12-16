'use strict';

(function () {
  const A = window.ClinicAdmin;
  if (!A) return;
  const { $, apiFetch, showToast, openModal, closeModal, askConfirm } = A;

  const THEME_PRESETS = {
    meta: { primary: '#0866ff', whatsapp: '#0f8043', bg: '#ffffff', bg_alt: '#f5f7fb', ink: '#0b1220', footer_bg: '#0b1220' },
    navy: { primary: '#1d4ed8', whatsapp: '#15803d', bg: '#ffffff', bg_alt: '#f1f5f9', ink: '#0f172a', footer_bg: '#0f172a' },
    emerald: { primary: '#059669', whatsapp: '#047857', bg: '#ffffff', bg_alt: '#f0fdf4', ink: '#064e3b', footer_bg: '#064e3b' },
    teal: { primary: '#0d9488', whatsapp: '#0f766e', bg: '#ffffff', bg_alt: '#f0fdfa', ink: '#134e4a', footer_bg: '#0f172a' },
  };

  const USAGE_LABELS = {
    gallery: 'معرض العيادة',
    doctor: 'صورة الطبيب',
    logo: 'الشعار',
    favicon: 'الأيقونة',
    video: 'فيديو',
    general: 'عام',
  };

  const cms = {
    draft: null,
    defaults: null,
    sections: [],
    services: [],
    media: [],
    supportsSignedUpload: false,
    dirty: false,
    hasUnpublished: false,
    editLang: { brand: 'ar', content: 'ar', contact: 'ar' },
    mediaFilter: 'all',
    pickerCallback: null,
    replaceMediaId: 0,
    quickTargetPath: '',
    quickUsage: 'general',
    activePreviewToken: '',
    previewBasePath: '/',
  };

  function getPath(obj, path) {
    return path.split('.').reduce((acc, k) => (acc && acc[k] !== undefined ? acc[k] : undefined), obj);
  }
  function setPath(obj, path, val) {
    const parts = path.split('.');
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = val;
  }

  function updateDraftUi() {
    const pill = $('draft-pill');
    const draftBtn = $('btn-save-draft');
    const pending = cms.dirty || cms.hasUnpublished;
    if (pill) {
      pill.hidden = !pending;
      pill.textContent = cms.dirty ? 'غير محفوظ' : 'مسودة غير منشورة';
    }
    if (draftBtn) {
      draftBtn.hidden = !cms.dirty;
    }
  }

  function markDirty() {
    cms.dirty = true;
    updateDraftUi();
  }

  async function loadSiteConfig() {
    const data = await apiFetch('/api/admin/cms/site');
    cms.draft = data.draft;
    cms.defaults = data.defaults;
    cms.sections = (data.sections || []).map((s) => ({
      key: s.key,
      label_ar: s.label_ar,
      sort_order: s.draft_sort_order,
      is_visible: Boolean(s.draft_is_visible),
    }));
    cms.hasUnpublished = Boolean(data.has_draft_changes);
    cms.dirty = false;
    cms.loadedMapUrl = String(data.draft?.contact?.maps_url || '').trim();
    updateDraftUi();
    syncSidebarBrand();
    renderAllConfigForms();
    setMapHint('الصق أي رابط من خرائط Google وسيتم تحديد الموقع تلقائياً دون الحاجة لإدخال الإحداثيات.');
  }

  function syncSidebarBrand() {
    if (!cms.draft) return;
    const logo = $('sb-logo');
    const name = $('sb-site-name');
    if (logo) logo.src = cms.draft.brand?.logo_url || '/logo.svg';
    if (name) name.textContent = cms.draft.brand?.short_name?.ar || 'عيادة الأسنان';
  }

  function renderAllConfigForms() {
    if (!cms.draft) return;
    document.querySelectorAll('[data-cfg]').forEach((el) => {
      const val = getPath(cms.draft, el.getAttribute('data-cfg'));
      if (val !== undefined && val !== null) el.value = String(val);
    });
    $('prev-logo').src = cms.draft.brand.logo_url || '/logo.svg';
    $('prev-favicon').src = cms.draft.brand.favicon_url || '/favicon.svg';
    $('prev-doctor').src = cms.draft.brand.doctor_photo_url || '/images/doctor-zouaoui.jpg';
    const enabled = cms.draft.languages?.enabled || ['ar'];
    $('lang-fr-toggle').checked = enabled.includes('fr');
    $('lang-en-toggle').checked = enabled.includes('en');
    renderBrandLocFields();
    renderContactLocFields();
    renderSectionsOrder();
    renderContentAccordions();
  }

  function makeLocInput(label, path, lang, { multiline = false, rows = 3 } = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'field';
    const lbl = document.createElement('label');
    lbl.textContent = lang === 'ar' ? label : `${label} (${lang.toUpperCase()})`;
    const el = document.createElement(multiline ? 'textarea' : 'input');
    if (multiline) el.rows = rows;
    else el.type = 'text';
    el.dir = lang === 'ar' ? 'rtl' : 'ltr';
    const obj = getPath(cms.draft, path) || {};
    el.value = obj[lang] || '';
    el.addEventListener('input', () => {
      setPath(cms.draft, `${path}.${lang}`, el.value);
      markDirty();
      if (path === 'brand.short_name' && lang === 'ar') syncSidebarBrand();
    });
    wrap.append(lbl, el);
    return wrap;
  }

  function renderBrandLocFields() {
    const lang = cms.editLang.brand;
    const box = $('brand-loc-fields');
    box.innerHTML = '';
    box.append(
      makeLocInput('اسم العيادة', 'brand.site_name', lang),
      makeLocInput('الاسم المختصر في الأعلى', 'brand.short_name', lang),
      makeLocInput('اسم الطبيب', 'brand.doctor_name', lang),
      makeLocInput('التخصص', 'brand.specialty', lang),
      makeLocInput('الشهادة', 'brand.degree', lang),
      makeLocInput('سنوات الخبرة', 'brand.experience_label', lang)
    );

    const seo = $('seo-loc-fields');
    seo.innerHTML = '';
    seo.append(
      makeLocInput('عنوان الموقع في Google', 'seo.title', lang),
      makeLocInput('وصف الموقع في Google', 'seo.description', lang, { multiline: true, rows: 2 })
    );
  }

  function renderContactLocFields() {
    const lang = cms.editLang.contact;
    const box = $('contact-loc-fields');
    box.innerHTML = '';
    box.append(
      makeLocInput('الحي أو الشارع', 'contact.address', lang),
      makeLocInput('المدينة', 'contact.city', lang),
      makeLocInput('الولاية', 'contact.region', lang),
      makeLocInput('البلد', 'contact.country', lang)
    );
  }

  function renderSectionsOrder() {
    const list = $('sections-order-list');
    list.innerHTML = '';
    cms.sections.forEach((s, idx) => {
      const row = document.createElement('div');
      row.className = 'row-item';

      const main = document.createElement('div');
      main.className = 'row-main';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = s.is_visible;
      const txt = document.createElement('div');
      txt.className = 'row-text';
      const st = document.createElement('strong'); st.textContent = s.label_ar;
      const sp = document.createElement('span'); sp.textContent = s.is_visible ? 'ظاهر' : 'مخفي';
      chk.addEventListener('change', () => {
        s.is_visible = chk.checked;
        sp.textContent = chk.checked ? 'ظاهر' : 'مخفي';
        markDirty();
      });
      txt.append(st, sp);
      main.append(chk, txt);

      const act = document.createElement('div');
      act.className = 'row-actions';
      const up = document.createElement('button');
      up.type = 'button'; up.className = 'btn btn-ghost btn-xs'; up.textContent = '↑'; up.disabled = idx === 0;
      up.addEventListener('click', () => {
        [cms.sections[idx - 1], cms.sections[idx]] = [cms.sections[idx], cms.sections[idx - 1]];
        markDirty(); renderSectionsOrder();
      });
      const dn = document.createElement('button');
      dn.type = 'button'; dn.className = 'btn btn-ghost btn-xs'; dn.textContent = '↓'; dn.disabled = idx === cms.sections.length - 1;
      dn.addEventListener('click', () => {
        [cms.sections[idx + 1], cms.sections[idx]] = [cms.sections[idx], cms.sections[idx + 1]];
        markDirty(); renderSectionsOrder();
      });
      act.append(up, dn);
      row.append(main, act);
      list.appendChild(row);
    });
  }

  function renderContentAccordions() {
    const lang = cms.editLang.content;
    const host = $('content-accordions');
    host.innerHTML = '';

    const groups = [
      {
        title: 'أعلى الصفحة (الترحيب)', open: true,
        fields: [
          ['شارة الموقع', 'hero.eyebrow_loc', false],
          ['شارة الحي', 'hero.eyebrow_addr', false],
          ['النص التعريفي', 'hero.desc', true],
          ['نص زر الحجز', 'hero.cta_primary', false],
          ['نص زر الاتصال', 'hero.cta_secondary', false],
        ],
      },
      {
        title: 'عن الطبيب والعيادة', open: false,
        fields: [
          ['السطر التعريفي', 'about.role', false],
          ['الفقرة الأولى', 'about.p1', true],
          ['الفقرة الثانية', 'about.p2', true],
          ['عنوان نهج العمل', 'about.approach_heading', false],
        ],
        extra: (body) => {
          (cms.draft.about.approach_items || []).forEach((it, idx) => {
            const w = document.createElement('div'); w.className = 'field';
            const l = document.createElement('label'); l.textContent = `نقطة ${idx + 1}`;
            const inp = document.createElement('input');
            inp.type = 'text'; inp.dir = lang === 'ar' ? 'rtl' : 'ltr';
            inp.value = it[lang] || '';
            inp.addEventListener('input', () => { it[lang] = inp.value; markDirty(); });
            w.append(l, inp);
            body.appendChild(w);
          });
        },
      },
      {
        title: 'عناوين الأقسام والحجز', open: false,
        fields: [
          ['عنوان الخدمات', 'services_section.title', false],
          ['وصف الخدمات', 'services_section.desc', false],
          ['عنوان المعرض', 'gallery_section.title', false],
          ['عنوان الفيديوهات', 'videos_section.title', false],
          ['عنوان الحجز', 'booking_section.title', false],
          ['رسالة تأكيد استلام الموعد', 'booking_section.confirmation_msg', true],
          ['عنوان التواصل', 'contact_section.title', false],
          ['وصف أسفل الصفحة', 'footer.desc', true],
          ['حقوق النشر', 'footer.copyright', false],
        ],
      },
    ];

    groups.forEach((g) => {
      const det = document.createElement('details');
      det.className = 'cms-acc';
      if (g.open) det.open = true;
      const sum = document.createElement('summary'); sum.textContent = g.title;
      const body = document.createElement('div'); body.className = 'cms-acc-body';
      g.fields.forEach(([lbl, path, multi]) => body.appendChild(makeLocInput(lbl, path, lang, { multiline: multi })));
      if (g.extra) g.extra(body);
      det.append(sum, body);
      host.appendChild(det);
    });
  }

  document.querySelectorAll('[data-cfg]').forEach((el) => {
    el.addEventListener('input', () => {
      if (!cms.draft) return;
      let val = el.value;
      if (el.getAttribute('data-cfg-type') === 'int') val = parseInt(val, 10);
      setPath(cms.draft, el.getAttribute('data-cfg'), val);
      // Keep raw phone synced automatically when user edits display phone
      if (el.id === 'inp-phone-display') {
        const digits = String(val).replace(/[^\d+]/g, '');
        if (digits.length >= 9) {
          setPath(cms.draft, 'contact.phone_raw', digits);
          const rawEl = document.querySelector('[data-cfg="contact.phone_raw"]');
          if (rawEl) rawEl.value = digits;
        }
      }
      markDirty();
    });
  });

  document.querySelectorAll('.lang-switch[data-lang-scope]').forEach((group) => {
    const scope = group.getAttribute('data-lang-scope');
    group.querySelectorAll('.lang-chip[data-edit-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lang = btn.getAttribute('data-edit-lang');
        group.querySelectorAll('.lang-chip').forEach((b) => b.classList.toggle('is-active', b === btn));
        cms.editLang[scope] = lang;
        if (scope === 'brand') renderBrandLocFields();
        else if (scope === 'content') renderContentAccordions();
        else if (scope === 'contact') renderContactLocFields();
      });
    });
  });

  function syncEnabledLangs() {
    const arr = ['ar'];
    if ($('lang-fr-toggle').checked) arr.push('fr');
    if ($('lang-en-toggle').checked) arr.push('en');
    setPath(cms.draft, 'languages.enabled', arr);
    markDirty();
  }
  $('lang-fr-toggle').addEventListener('change', syncEnabledLangs);
  $('lang-en-toggle').addEventListener('change', syncEnabledLangs);

  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = THEME_PRESETS[btn.getAttribute('data-preset')];
      if (!p || !cms.draft) return;
      cms.draft.theme = { ...cms.draft.theme, ...p };
      markDirty();
      renderAllConfigForms();
      showToast('تم اختيار اللون — اضغط «حفظ ونشر» أو «معاينة».');
    });
  });
  $('btn-reset-theme').addEventListener('click', () => {
    if (!cms.defaults) return;
    cms.draft.theme = { ...cms.defaults.theme };
    markDirty();
    renderAllConfigForms();
    showToast('تمت استعادة الألوان الافتراضية.');
  });

  // Save / Publish / Preview / Discard
  async function saveDraft(silent = false) {
    if (!cms.draft) return true;
    const mapsEl = $('inp-maps-url');
    if (mapsEl && mapsEl.value.trim() && mapsEl.value.trim() !== (cms.loadedMapUrl || '')) {
      clearTimeout(mapResolveTimer);
      await resolveMapLink({ manual: false });
    }
    const btn = $('btn-save-draft');
    if (btn) btn.disabled = true;
    try {
      const data = await apiFetch('/api/admin/cms/site/draft', {
        method: 'PUT',
        body: { config: cms.draft, sections: cms.sections },
      });
      cms.dirty = false;
      cms.hasUnpublished = Boolean(data.has_draft_changes);
      updateDraftUi();
      if (!silent) showToast('تم حفظ المسودة.');
      return true;
    } catch (err) {
      showToast(err.message, true);
      return false;
    } finally { if (btn) btn.disabled = false; }
  }

  async function publishAll() {
    if (cms.dirty) {
      const ok = await saveDraft(true);
      if (!ok) return;
    }
    const btn = $('btn-publish');
    btn.disabled = true;
    btn.textContent = 'جارٍ الحفظ...';
    try {
      await apiFetch('/api/admin/cms/site/publish', { method: 'POST', body: {} });
      cms.dirty = false;
      cms.hasUnpublished = false;
      updateDraftUi();
      closeModal('preview-modal');
      showToast('تم الحفظ والنشر بنجاح.');
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = 'حفظ ونشر';
    }
  }

  async function openPreview() {
    if (cms.dirty) {
      const ok = await saveDraft(true);
      if (!ok) return;
    }
    try {
      const lang = $('preview-lang').value || 'ar';
      const data = await apiFetch('/api/admin/cms/site/preview-token', { method: 'POST', body: { lang } });
      cms.activePreviewToken = data.token;
      cms.previewBasePath = data.basePath || '/';
      $('preview-iframe').src = data.url;
      $('prev-open-tab').href = data.url;
      openModal('preview-modal');
    } catch (err) { showToast(err.message, true); }
  }

  $('btn-save-draft').addEventListener('click', () => saveDraft(false));
  $('btn-publish').addEventListener('click', publishAll);
  $('prev-publish-now').addEventListener('click', publishAll);
  $('btn-preview').addEventListener('click', openPreview);
  $('preview-lang').addEventListener('change', () => {
    if (!cms.activePreviewToken) return;
    const url = `${cms.previewBasePath || '/'}?lang=${$('preview-lang').value}&preview=${encodeURIComponent(cms.activePreviewToken)}`;
    $('preview-iframe').src = url;
    $('prev-open-tab').href = url;
  });
  $('prev-desk').addEventListener('click', () => {
    $('preview-iframe').classList.remove('is-mobile');
    $('prev-desk').classList.add('is-active');
    $('prev-mob').classList.remove('is-active');
  });
  $('prev-mob').addEventListener('click', () => {
    $('preview-iframe').classList.add('is-mobile');
    $('prev-mob').classList.add('is-active');
    $('prev-desk').classList.remove('is-active');
  });
  $('btn-discard-draft').addEventListener('click', () => {
    askConfirm('إلغاء التعديلات', 'العودة إلى آخر نسخة منشورة وإلغاء التغييرات غير المنشورة؟', 'نعم، إلغاء', async () => {
      try { await apiFetch('/api/admin/cms/site/discard', { method: 'POST' }); await loadSiteConfig(); showToast('تمت الاستعادة.'); }
      catch (err) { showToast(err.message, true); }
    });
  });

  // Services
  async function loadServices() {
    try {
      const data = await apiFetch('/api/admin/cms/services');
      cms.services = data.services || [];
      renderServices();
    } catch (err) { showToast(err.message, true); }
  }

  function renderServices() {
    const list = $('services-list');
    list.innerHTML = '';
    if (!cms.services.length) {
      const p = document.createElement('p'); p.className = 'muted-sm';
      p.textContent = 'لا توجد خدمات بعد. اضغط «+ خدمة جديدة».';
      list.appendChild(p); return;
    }
    cms.services.forEach((sv, idx) => {
      const row = document.createElement('div'); row.className = 'row-item';
      const txt = document.createElement('div'); txt.className = 'row-text';
      const st = document.createElement('strong'); st.textContent = sv.title_ar;
      const sp = document.createElement('span'); sp.textContent = sv.desc_ar ? sv.desc_ar.slice(0, 80) : '';
      txt.append(st, sp);

      const act = document.createElement('div'); act.className = 'row-actions';
      if (!sv.is_visible || sv.status !== 'published') {
        const pill = document.createElement('span');
        pill.className = 'tag tag-amber';
        pill.textContent = !sv.is_visible ? 'مخفية' : 'مسودة';
        act.appendChild(pill);
      }
      const up = document.createElement('button');
      up.type = 'button'; up.className = 'btn btn-ghost btn-xs'; up.textContent = '↑'; up.disabled = idx === 0;
      up.addEventListener('click', () => moveService(idx, idx - 1));
      const dn = document.createElement('button');
      dn.type = 'button'; dn.className = 'btn btn-ghost btn-xs'; dn.textContent = '↓'; dn.disabled = idx === cms.services.length - 1;
      dn.addEventListener('click', () => moveService(idx, idx + 1));
      const edit = document.createElement('button');
      edit.type = 'button'; edit.className = 'btn btn-ghost btn-xs'; edit.textContent = 'تعديل';
      edit.addEventListener('click', () => openServiceModal(sv));
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'btn btn-danger-ghost btn-xs'; del.textContent = 'حذف';
      del.addEventListener('click', () => {
        askConfirm('حذف خدمة', `حذف خدمة «${sv.title_ar}»؟`, 'حذف', async () => {
          try { await apiFetch(`/api/admin/cms/services/${sv.id}`, { method: 'DELETE' }); showToast('تم الحذف.'); loadServices(); }
          catch (err) { showToast(err.message, true); }
        });
      });
      act.append(up, dn, edit, del);
      row.append(txt, act);
      list.appendChild(row);
    });
  }

  async function moveService(from, to) {
    const arr = [...cms.services];
    [arr[from], arr[to]] = [arr[to], arr[from]];
    try {
      await apiFetch('/api/admin/cms/services/reorder', { method: 'POST', body: { ids: arr.map((s) => s.id) } });
      cms.services = arr; renderServices();
    } catch (err) { showToast(err.message, true); }
  }

  function openServiceModal(sv) {
    $('service-form').reset();
    $('svc-id').value = sv ? sv.id : '';
    $('service-modal-title').textContent = sv ? 'تعديل خدمة' : 'خدمة جديدة';
    $('svc-title-ar').value = sv?.title_ar || '';
    $('svc-title-fr').value = sv?.title_fr || '';
    $('svc-title-en').value = sv?.title_en || '';
    $('svc-desc-ar').value = sv?.desc_ar || '';
    $('svc-desc-fr').value = sv?.desc_fr || '';
    $('svc-desc-en').value = sv?.desc_en || '';
    $('svc-tags-ar').value = (sv?.tags_ar || []).join('، ');
    $('svc-tags-fr').value = (sv?.tags_fr || []).join(', ');
    $('svc-tags-en').value = (sv?.tags_en || []).join(', ');
    $('svc-icon').value = sv?.icon || 'tooth';
    $('svc-status').value = sv?.status || 'published';
    $('svc-image').value = sv?.image_url || '';
    $('svc-visible').checked = sv ? Boolean(sv.is_visible) : true;
    const det = $('service-form').querySelector('details');
    if (det) det.open = false;
    openModal('service-modal');
  }

  $('btn-new-service').addEventListener('click', () => openServiceModal(null));
  $('service-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $('svc-id').value;
    const payload = {
      title_ar: $('svc-title-ar').value.trim(),
      title_fr: $('svc-title-fr').value.trim(),
      title_en: $('svc-title-en').value.trim(),
      desc_ar: $('svc-desc-ar').value.trim(),
      desc_fr: $('svc-desc-fr').value.trim(),
      desc_en: $('svc-desc-en').value.trim(),
      tags_ar: $('svc-tags-ar').value,
      tags_fr: $('svc-tags-fr').value,
      tags_en: $('svc-tags-en').value,
      icon: $('svc-icon').value,
      status: $('svc-status').value,
      image_url: $('svc-image').value.trim(),
      is_visible: $('svc-visible').checked,
    };
    try {
      if (id) await apiFetch(`/api/admin/cms/services/${id}`, { method: 'PATCH', body: payload });
      else await apiFetch('/api/admin/cms/services', { method: 'POST', body: payload });
      closeModal('service-modal');
      showToast('تم حفظ الخدمة.');
      loadServices();
    } catch (err) { showToast(err.message, true); }
  });

  // Media
  function fmtBytes(n) {
    if (!n) return '';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  function compressImageFile(file, maxDim = 1600, quality = 0.82) {
    return new Promise((resolve) => {
      if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.type === 'image/x-icon') {
        const fr = new FileReader();
        fr.onload = () => resolve({ blob: file, dataUrl: fr.result, mime: file.type, width: null, height: null, compressed: false });
        fr.readAsDataURL(file);
        return;
      }
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        canvas.toBlob((blob) => {
          const done = (out) => {
            const fr = new FileReader();
            fr.onload = () => resolve({ blob: out, dataUrl: fr.result, mime: out.type || file.type, width, height, compressed: true });
            fr.readAsDataURL(out);
          };
          if (blob) return done(blob);
          canvas.toBlob((fb) => done(fb || file), 'image/jpeg', quality);
        }, 'image/webp', quality);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        const fr = new FileReader();
        fr.onload = () => resolve({ blob: file, dataUrl: fr.result, mime: file.type, width: null, height: null, compressed: false });
        fr.readAsDataURL(file);
      };
      img.src = objUrl;
    });
  }

  async function uploadSingleFile(file, usage, replaceId = 0) {
    const maxDim = (usage === 'logo' || usage === 'favicon') ? 512 : 1600;
    const isVideo = file.type.startsWith('video/');
    const prepared = isVideo
      ? { blob: file, dataUrl: null, mime: file.type, width: null, height: null }
      : await compressImageFile(file, maxDim, 0.82);

    const baseTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 80);

    if (cms.supportsSignedUpload && prepared.mime !== 'image/svg+xml') {
      try {
        const signed = await apiFetch('/api/admin/cms/media/sign', {
          method: 'POST',
          body: { file_name: baseTitle || 'media', mime_type: prepared.mime, size_bytes: prepared.blob.size },
        });
        const putRes = await fetch(signed.signed_url, {
          method: 'PUT',
          headers: { 'Content-Type': prepared.mime },
          body: prepared.blob,
        });
        if (!putRes.ok) throw new Error('فشل رفع الملف.');
        const confirmed = await apiFetch('/api/admin/cms/media/confirm', {
          method: 'POST',
          body: {
            url: signed.public_url, storage_path: signed.storage_path, mime_type: prepared.mime,
            size_bytes: prepared.blob.size, width: prepared.width, height: prepared.height,
            usage, title_ar: baseTitle, replace_id: replaceId || undefined,
          },
        });
        return confirmed.media;
      } catch (err) {
        if (err?.data?.error !== 'USE_SERVER_UPLOAD') throw err;
      }
    }

    let dataUrl = prepared.dataUrl;
    if (!dataUrl) {
      dataUrl = await new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(fr.result);
        fr.onerror = () => rej(new Error('تعذر قراءة الملف.'));
        fr.readAsDataURL(prepared.blob);
      });
    }
    const res = await apiFetch('/api/admin/cms/media/upload', {
      method: 'POST',
      body: {
        data_url: dataUrl, file_name: baseTitle || 'media', usage, title_ar: baseTitle,
        width: prepared.width, height: prepared.height, replace_id: replaceId || undefined,
      },
    });
    return res.media;
  }

  async function handleFilesUpload(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const status = $('upload-status');
    const usage = $('upload-usage').value;
    status.hidden = false;
    let done = 0;
    for (const f of files) {
      status.textContent = `جارٍ الرفع (${done + 1}/${files.length})...`;
      try { await uploadSingleFile(f, usage); done += 1; }
      catch (err) { showToast(`${f.name}: ${err.message}`, true); }
    }
    status.textContent = `تم رفع ${done} ملف بنجاح.`;
    setTimeout(() => { status.hidden = true; }, 3500);
    await loadMedia();
  }

  $('media-file-input').addEventListener('change', (e) => { handleFilesUpload(e.target.files); e.target.value = ''; });
  const dz = $('media-dropzone');
  dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('is-drag'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('is-drag'));
  dz.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('is-drag'); handleFilesUpload(e.dataTransfer.files); });

  $('hidden-replace-input').addEventListener('change', async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f || !cms.replaceMediaId) return;
    const existing = cms.media.find((m) => m.id === cms.replaceMediaId);
    try {
      showToast('جارٍ الاستبدال...');
      await uploadSingleFile(f, existing?.usage || 'gallery', cms.replaceMediaId);
      showToast('تم الاستبدال.');
      await loadMedia();
      await loadSiteConfig();
    } catch (err) { showToast(err.message, true); }
  });

  $('hidden-quick-input').addEventListener('change', async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f || !cms.quickTargetPath) return;
    try {
      showToast('جارٍ الرفع...');
      const media = await uploadSingleFile(f, cms.quickUsage);
      setPath(cms.draft, cms.quickTargetPath, media.url);
      markDirty();
      renderAllConfigForms();
      syncSidebarBrand();
      showToast('تم التحديث — اضغط «حفظ ونشر».');
    } catch (err) { showToast(err.message, true); }
  });

  document.querySelectorAll('[data-quick-upload]').forEach((btn) => {
    btn.addEventListener('click', () => {
      cms.quickTargetPath = btn.getAttribute('data-quick-upload');
      cms.quickUsage = btn.getAttribute('data-upload-usage') || 'general';
      $('hidden-quick-input').click();
    });
  });

  async function loadMedia() {
    try {
      const data = await apiFetch('/api/admin/cms/media');
      cms.media = data.media || [];
      cms.supportsSignedUpload = Boolean(data.supportsSignedUpload);
      renderMedia();
    } catch (err) { showToast(err.message, true); }
  }

  function renderMedia() {
    const grid = $('media-grid');
    grid.innerHTML = '';
    const filtered = cms.media.filter((m) => {
      if (cms.mediaFilter === 'all') return true;
      if (cms.mediaFilter === 'brand') return m.usage === 'logo' || m.usage === 'favicon';
      if (cms.mediaFilter === 'video') return m.kind === 'video';
      return m.usage === cms.mediaFilter;
    });
    if (!filtered.length) {
      const p = document.createElement('p'); p.className = 'muted-sm';
      p.textContent = 'لا توجد ملفات هنا.';
      grid.appendChild(p); return;
    }
    filtered.forEach((m) => {
      const card = document.createElement('div'); card.className = 'media-card';
      const prev = document.createElement('div'); prev.className = 'media-preview';
      if (m.kind === 'image') {
        const img = document.createElement('img');
        img.src = m.url; img.alt = m.alt_ar || m.title_ar || ''; img.loading = 'lazy';
        prev.appendChild(img);
      } else if (m.mime_type === 'text/html') {
        const sp = document.createElement('span'); sp.textContent = '▶ فيديو خارجي';
        prev.appendChild(sp);
      } else {
        const v = document.createElement('video'); v.src = m.url; v.muted = true; v.preload = 'metadata';
        prev.appendChild(v);
      }

      const info = document.createElement('div'); info.className = 'media-info';
      const title = document.createElement('strong'); title.textContent = m.title_ar || 'ملف';
      const meta = document.createElement('div'); meta.className = 'media-meta';
      const u = document.createElement('span'); u.textContent = USAGE_LABELS[m.usage] || m.usage;
      const sz = document.createElement('span');
      if (m.size_bytes) sz.dir = 'ltr';
      sz.textContent = m.size_bytes ? fmtBytes(m.size_bytes) : (m.is_visible ? 'ظاهر' : 'مخفي');
      meta.append(u, sz);

      const act = document.createElement('div'); act.className = 'media-actions';
      const edit = document.createElement('button');
      edit.type = 'button'; edit.className = 'btn btn-ghost btn-xs'; edit.textContent = 'تعديل';
      edit.addEventListener('click', () => {
        $('med-id').value = m.id;
        $('med-usage').value = m.usage;
        $('med-title-ar').value = m.title_ar || '';
        $('med-title-fr').value = m.title_fr || '';
        $('med-title-en').value = m.title_en || '';
        $('med-alt-ar').value = m.alt_ar || '';
        $('med-visible').checked = Boolean(m.is_visible);
        const det = $('media-form').querySelector('details');
        if (det) det.open = false;
        openModal('media-modal');
      });
      const rep = document.createElement('button');
      rep.type = 'button'; rep.className = 'btn btn-ghost btn-xs'; rep.textContent = 'استبدال';
      rep.addEventListener('click', () => { cms.replaceMediaId = m.id; $('hidden-replace-input').click(); });
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'btn btn-danger-ghost btn-xs'; del.textContent = 'حذف';
      del.addEventListener('click', () => {
        askConfirm('حذف ملف', `حذف «${m.title_ar || 'هذا الملف'}» نهائياً؟`, 'حذف', async () => {
          try { await apiFetch(`/api/admin/cms/media/${m.id}`, { method: 'DELETE' }); showToast('تم الحذف.'); await loadMedia(); await loadSiteConfig(); }
          catch (err) { showToast(err.message, true); }
        });
      });
      act.append(edit, rep, del);
      info.append(title, meta, act);
      card.append(prev, info);
      grid.appendChild(card);
    });
  }

  document.querySelectorAll('[data-mfilter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      cms.mediaFilter = btn.getAttribute('data-mfilter');
      document.querySelectorAll('[data-mfilter]').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderMedia();
    });
  });

  $('media-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/admin/cms/media/${$('med-id').value}`, {
        method: 'PATCH',
        body: {
          usage: $('med-usage').value,
          title_ar: $('med-title-ar').value.trim(),
          title_fr: $('med-title-fr').value.trim(),
          title_en: $('med-title-en').value.trim(),
          alt_ar: $('med-alt-ar').value.trim(),
          is_visible: $('med-visible').checked,
        },
      });
      closeModal('media-modal');
      showToast('تم الحفظ.');
      loadMedia();
    } catch (err) { showToast(err.message, true); }
  });

  $('btn-add-video-url').addEventListener('click', () => {
    $('video-url-form').reset();
    const det = $('video-url-form').querySelector('details');
    if (det) det.open = false;
    openModal('video-url-modal');
  });
  $('video-url-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/cms/media/video-url', {
        method: 'POST',
        body: {
          url: $('vid-url').value.trim(),
          title_ar: $('vid-title-ar').value.trim(),
          title_fr: $('vid-title-fr').value.trim(),
          title_en: $('vid-title-en').value.trim(),
        },
      });
      closeModal('video-url-modal');
      showToast('تمت إضافة الفيديو. يمكنك إظهار قسم الفيديوهات من «تعديل الموقع ← النصوص والأقسام».');
      loadMedia();
    } catch (err) { showToast(err.message, true); }
  });

  async function openMediaPicker(onSelect) {
    cms.pickerCallback = onSelect;
    if (!cms.media.length) await loadMedia();
    const grid = $('picker-grid');
    grid.innerHTML = '';
    const imgs = cms.media.filter((m) => m.kind === 'image');
    const defaults = [{ url: '/logo.svg', title_ar: 'الشعار الافتراضي' }, { url: '/favicon.svg', title_ar: 'الأيقونة الافتراضية' }];
    [...defaults, ...imgs].forEach((m) => {
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'picker-item';
      const img = document.createElement('img'); img.src = m.url; img.alt = '';
      const sp = document.createElement('span'); sp.textContent = m.title_ar || 'صورة';
      btn.append(img, sp);
      btn.addEventListener('click', () => { closeModal('picker-modal'); if (cms.pickerCallback) cms.pickerCallback(m.url); });
      grid.appendChild(btn);
    });
    openModal('picker-modal');
  }

  document.querySelectorAll('[data-pick-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const path = btn.getAttribute('data-pick-target');
      openMediaPicker((url) => { setPath(cms.draft, path, url); markDirty(); renderAllConfigForms(); syncSidebarBrand(); });
    });
  });
  $('btn-pick-svc-img').addEventListener('click', () => openMediaPicker((url) => { $('svc-image').value = url; }));
  // Automatic Google Maps coordinates extraction
  const DEFAULT_MAP_HINT = 'الصق أي رابط من خرائط Google وسيتم تحديد الموقع تلقائياً دون الحاجة لإدخال الإحداثيات.';
  let mapResolveTimer = null;
  let mapResolveSeq = 0;

  function setMapHint(text, stateClass = '') {
    const el = $('map-resolve-hint');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('is-ok', 'is-warn');
    if (stateClass) el.classList.add(stateClass);
  }

  function applyCoords(lat, lng) {
    if (!cms.draft) return;
    setPath(cms.draft, 'contact.maps_lat', lat);
    setPath(cms.draft, 'contact.maps_lng', lng);
    const latEl = document.querySelector('[data-cfg="contact.maps_lat"]');
    const lngEl = document.querySelector('[data-cfg="contact.maps_lng"]');
    if (latEl) latEl.value = lat;
    if (lngEl) lngEl.value = lng;
    markDirty();
  }

  function validLatLngClient(latRaw, lngRaw) {
    const lat = Number(latRaw);
    const lng = Number(lngRaw);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    if (lat === 0 && lng === 0) return null;
    return { lat: String(Number(lat.toFixed(6))), lng: String(Number(lng.toFixed(6))) };
  }

  function extractCoordsClient(raw) {
    const input = String(raw || '').trim();
    if (!input) return null;
    const direct = input.match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,،\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
    if (direct) return validLatLngClient(direct[1], direct[2]);
    let decoded = input;
    try { decoded = decodeURIComponent(input); } catch {}
    const pins = [...decoded.matchAll(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/g)];
    if (pins.length) {
      const ok = validLatLngClient(pins[pins.length - 1][1], pins[pins.length - 1][2]);
      if (ok) return ok;
    }
    try {
      const u = new URL(input);
      for (const k of ['q', 'query', 'll', 'destination', 'center', 'sll']) {
        const v = u.searchParams.get(k);
        if (!v) continue;
        const m = v.trim().match(/(?:loc:)?(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/i);
        if (m) {
          const ok = validLatLngClient(m[1], m[2]);
          if (ok) return ok;
        }
      }
    } catch {}
    const at = decoded.match(/@(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
    if (at) {
      const ok = validLatLngClient(at[1], at[2]);
      if (ok) return ok;
    }
    const seg = decoded.match(/\/(?:search|place)\/(-?\d{1,2}\.\d+)[,+\s]+(-?\d{1,3}\.\d+)/i);
    if (seg) {
      const ok = validLatLngClient(seg[1], seg[2]);
      if (ok) return ok;
    }
    return null;
  }

  async function resolveMapLink({ manual = false } = {}) {
    const inp = $('inp-maps-url');
    if (!inp || !cms.draft) return;
    const raw = inp.value.trim();
    if (!raw) {
      setMapHint(DEFAULT_MAP_HINT);
      return;
    }
    if (!manual && raw === cms.loadedMapUrl) return;

    const local = extractCoordsClient(raw);
    if (local) {
      if (!/^https?:\/\//i.test(raw)) {
        const canonical = `https://www.google.com/maps?q=${local.lat},${local.lng}`;
        inp.value = canonical;
        setPath(cms.draft, 'contact.maps_url', canonical);
      }
      applyCoords(local.lat, local.lng);
      cms.loadedMapUrl = inp.value.trim();
      setMapHint('تم تحديد الموقع على الخريطة تلقائياً ✓', 'is-ok');
      if (manual) showToast('تم تحديث موقع الخريطة تلقائياً.');
      return;
    }

    if (!/^https?:\/\//i.test(raw)) {
      if (manual) setMapHint('يرجى لصق رابط صحيح من خرائط Google.', 'is-warn');
      return;
    }

    const seq = ++mapResolveSeq;
    const btn = $('btn-resolve-map');
    if (btn) btn.disabled = true;
    setMapHint('جارٍ قراءة الموقع من الرابط...');
    try {
      const data = await apiFetch('/api/admin/cms/site/resolve-map', { method: 'POST', body: { url: raw } });
      if (seq !== mapResolveSeq) return;
      if (data && data.ok && data.lat && data.lng) {
        applyCoords(data.lat, data.lng);
        cms.loadedMapUrl = raw;
        setMapHint('تم تحديد الموقع على الخريطة تلقائياً ✓', 'is-ok');
        if (manual) showToast('تم تحديث موقع الخريطة تلقائياً.');
        return;
      }
    } catch {
      if (seq !== mapResolveSeq) return;
    } finally {
      if (btn && seq === mapResolveSeq) btn.disabled = false;
    }

    if (raw !== cms.loadedMapUrl) {
      applyCoords('', '');
      cms.loadedMapUrl = raw;
    }
    setMapHint('لم تُستخرج الإحداثيات من هذا الرابط المختصر — ستعرض الخريطة العنوان المكتوب أعلاه تلقائياً، أو الصق الرابط الكامل من المتصفح.', 'is-warn');
  }

  const mapsInput = $('inp-maps-url');
  if (mapsInput) {
    mapsInput.addEventListener('input', () => {
      clearTimeout(mapResolveTimer);
      mapResolveTimer = setTimeout(() => resolveMapLink({ manual: false }), 650);
    });
    mapsInput.addEventListener('change', () => {
      clearTimeout(mapResolveTimer);
      resolveMapLink({ manual: false });
    });
  }
  const mapsBtn = $('btn-resolve-map');
  if (mapsBtn) mapsBtn.addEventListener('click', () => {
    clearTimeout(mapResolveTimer);
    resolveMapLink({ manual: true });
  });

  window.ClinicCMS = {
    async init() { await loadSiteConfig(); },
    async onTab(tab) {
      if (!cms.draft) await loadSiteConfig();
      if (tab === 'services') await loadServices();
      else if (tab === 'media') await loadMedia();
    },
  };
})();
