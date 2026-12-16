'use strict';

const { CLINIC } = require('./config');

function getDefaultSiteConfig() {
  return {
    brand: {
      site_name: {
        ar: 'عيادة الدكتور محمد زواوي',
        fr: 'Cabinet Dr Mohamed Zouaoui',
        en: 'Dr. Mohamed Zouaoui Clinic',
      },
      short_name: {
        ar: 'د. محمد زواوي',
        fr: 'Dr M. Zouaoui',
        en: 'Dr. M. Zouaoui',
      },
      doctor_name: {
        ar: 'الدكتور محمد زواوي',
        fr: 'Dr Mohamed Zouaoui',
        en: 'Dr. Mohamed Zouaoui',
      },
      specialty: {
        ar: 'جراحة الأسنان',
        fr: 'Chirurgie dentaire',
        en: 'Dental Surgery',
      },
      degree: {
        ar: 'دكتور في جراحة الأسنان',
        fr: 'Docteur en chirurgie dentaire',
        en: 'Doctor of Dental Surgery',
      },
      experience_years: 12,
      experience_label: {
        ar: '12 سنة',
        fr: '12 ans',
        en: '12 years',
      },
      logo_url: '/logo.svg',
      favicon_url: '/favicon.svg',
      doctor_photo_url: '/images/doctor-zouaoui.jpg',
    },
    theme: {
      primary: '#0866ff',
      whatsapp: '#0f8043',
      bg: '#ffffff',
      bg_alt: '#f5f7fb',
      ink: '#0b1220',
      footer_bg: '#0b1220',
      font_ar: 'Cairo',
      font_latin: 'Cairo',
      radius: 'default', // 'sharp' | 'default' | 'rounded'
    },
    languages: {
      default: 'ar',
      enabled: ['ar', 'fr', 'en'],
    },
    seo: {
      title: {
        ar: 'الدكتور محمد زواوي | طبيب أسنان فرجيوة، ميلة — حي 5 جويلية',
        fr: 'Dr Mohamed Zouaoui | Dentiste Ferdjioua, Mila — Cité 5 Juillet',
        en: 'Dr. Mohamed Zouaoui | Dentist Ferdjioua, Mila — 5 Juillet District',
      },
      description: {
        ar: 'عيادة الدكتور محمد زواوي، طبيب أسنان فرجيوة، ميلة (حي 5 جويلية)، دكتور في جراحة الأسنان بخبرة 12 سنة. جراحة الأسنان، تقويم الأسنان، أمراض الفم، طب أسنان الأطفال، وقوالب الأسنان. أوقات العمل: السبت إلى الخميس 08:30 - 17:00.',
        fr: 'Cabinet du Dr Mohamed Zouaoui, chirurgien-dentiste à Ferdjioua, Mila (Cité 5 Juillet), 12 ans d’expérience. Chirurgie dentaire, orthodontie, pathologies buccales, pédodontie et empreintes dentaires. Ouvert du samedi au jeudi de 08:30 à 17:00.',
        en: 'Dr. Mohamed Zouaoui Dental Clinic in Ferdjioua, Mila (5 Juillet District). Doctor of Dental Surgery with 12 years of experience: dental surgery, orthodontics, oral medicine, pediatric dentistry, and dental impressions. Open Saturday–Thursday, 08:30–17:00.',
      },
      og_image_url: '/images/doctor-zouaoui.jpg',
    },
    contact: {
      phone_raw: CLINIC.phoneRaw,
      phone_display: CLINIC.phoneDisplay,
      phone_intl: CLINIC.phoneIntl,
      whatsapp: CLINIC.whatsapp,
      email: 'mouhammedlayadi@gmail.com',
      address: {
        ar: 'حي 5 جويلية',
        fr: 'Cité 5 Juillet',
        en: '5 Juillet District',
      },
      city: {
        ar: 'فرجيوة',
        fr: 'Ferdjioua',
        en: 'Ferdjioua',
      },
      region: {
        ar: 'ميلة',
        fr: 'Mila',
        en: 'Mila',
      },
      country: {
        ar: 'الجزائر',
        fr: 'Algérie',
        en: 'Algeria',
      },
      maps_url: CLINIC.mapsUrl,
      maps_lat: CLINIC.mapsLat,
      maps_lng: CLINIC.mapsLng,
      facebook_url: '',
      instagram_url: '',
      hours_open: '08:30',
      hours_close: '17:00',
      closed_day: 5, // 5 = Friday
    },
    hero: {
      eyebrow_loc: {
        ar: 'طبيب أسنان فرجيوة، ميلة',
        fr: 'Dentiste · Ferdjioua, Mila',
        en: 'Dentist · Ferdjioua, Mila',
      },
      eyebrow_addr: {
        ar: 'حي 5 جويلية',
        fr: 'Cité 5 Juillet',
        en: '5 Juillet District',
      },
      desc: {
        ar: 'عيادة مخصصة لفحص وعلاج ومتابعة صحة الفم والأسنان للبالغين والأطفال، بخبرة 12 سنة واستقبال وفق مواعيد منظّمة.',
        fr: 'Cabinet dédié à l’examen, aux soins et au suivi de la santé bucco-dentaire des adultes et des enfants, avec 12 ans d’expérience et un accueil sur rendez-vous.',
        en: 'A dedicated clinic for examination, treatment, and follow-up of oral and dental health for adults and children, backed by 12 years of experience and organized appointments.',
      },
      cta_primary: {
        ar: 'احجز موعدك',
        fr: 'Prendre rendez-vous',
        en: 'Book Appointment',
      },
      cta_secondary: {
        ar: 'اتصل بنا',
        fr: 'Appeler',
        en: 'Call Us',
      },
      badge: {
        ar: 'الاستقبال بمواعيد منظّمة',
        fr: 'Accueil sur rendez-vous',
        en: 'By Appointment',
      },
    },
    about: {
      kicker: { ar: 'عن الطبيب', fr: 'À propos', en: 'About the Doctor' },
      role: {
        ar: 'دكتور في جراحة الأسنان — 12 سنة من الممارسة',
        fr: 'Docteur en chirurgie dentaire — 12 ans de pratique',
        en: 'Doctor of Dental Surgery — 12 years of practice',
      },
      p1: {
        ar: 'يمارس الدكتور محمد زواوي طب وجراحة الأسنان منذ 12 سنة، ويستقبل المرضى في عيادته بحي 5 جويلية لإجراء الفحوصات السريرية، تشخيص أمراض الفم واللثة، وتقديم العلاجات السنية والوقائية المناسبة لكل حالة.',
        fr: 'Le Dr Mohamed Zouaoui exerce la médecine et la chirurgie dentaire depuis 12 ans. Il accueille ses patients à la Cité 5 Juillet pour les examens cliniques, le diagnostic des affections bucco-dentaires et les soins adaptés à chaque situation.',
        en: 'Dr. Mohamed Zouaoui has practiced dental medicine and surgery for 12 years, welcoming patients at his 5 Juillet clinic for clinical exams, oral diagnosis, and tailored restorative and preventive care.',
      },
      p2: {
        ar: 'تركّز العيادة على التواصل الهادئ والواضح مع المريض قبل كل إجراء، وتنظيم مواعيد الزيارات مسبقاً لضمان متابعة منتظمة وتقليل مدة الانتظار.',
        fr: 'Le cabinet privilégie une écoute calme et des explications claires avant chaque acte, ainsi qu’une organisation rigoureuse des rendez-vous afin de réduire le temps d’attente.',
        en: 'The clinic emphasizes calm, clear communication before every procedure and structured scheduling to ensure steady follow-up and minimal waiting time.',
      },
      cred1_label: { ar: 'الشهادة', fr: 'Diplôme', en: 'Qualification' },
      cred1_value: {
        ar: 'دكتور في جراحة الأسنان',
        fr: 'Docteur en chirurgie dentaire',
        en: 'Doctor of Dental Surgery',
      },
      cred2_label: { ar: 'الخبرة المهنية', fr: 'Expérience', en: 'Experience' },
      cred2_value: {
        ar: '12 سنة في جراحة الأسنان',
        fr: '12 ans en chirurgie dentaire',
        en: '12 years in dental surgery',
      },
      approach_heading: {
        ar: 'نهج العمل في العيادة',
        fr: 'Approche du cabinet',
        en: 'Our Clinical Approach',
      },
      approach_items: [
        {
          ar: 'فحص سريري وتشخيص واضح للحالة قبل بدء أي علاج.',
          fr: 'Examen clinique complet et diagnostic clair avant tout traitement.',
          en: 'Thorough clinical examination and clear diagnosis before any treatment.',
        },
        {
          ar: 'شرح خطوات التدخل وخيارات المتابعة بهدوء وبساطة للمريض.',
          fr: 'Explication simple et rassurante des étapes de soin et de suivi.',
          en: 'Calm, straightforward explanation of treatment steps and follow-up options.',
        },
        {
          ar: 'جدولة منظّمة للمواعيد وتأكيد مسبق عبر الهاتف أو واتساب.',
          fr: 'Planification organisée et confirmation préalable par téléphone ou WhatsApp.',
          en: 'Organized scheduling with advance confirmation by phone or WhatsApp.',
        },
      ],
    },
    services_section: {
      kicker: { ar: 'الخدمات', fr: 'Soins & Services', en: 'Services' },
      title: {
        ar: 'مجالات العناية بالأسنان',
        fr: 'Domaines de soins dentaires',
        en: 'Areas of Dental Care',
      },
      desc: {
        ar: 'تُحدَّد خطة العلاج المناسبة لكل مريض بعد الفحص الطبي المباشر في العيادة.',
        fr: 'Le plan de traitement adapté à chaque patient est établi après un examen clinique direct au cabinet.',
        en: 'An appropriate treatment plan is established for each patient following a direct clinical examination.',
      },
    },
    gallery_section: {
      kicker: { ar: 'صور العيادة', fr: 'Galerie', en: 'Clinic Gallery' },
      title: {
        ar: 'فضاءات العلاج والاستقبال',
        fr: 'Espaces de soins et d’accueil',
        en: 'Treatment & Reception Spaces',
      },
      desc: {
        ar: 'انقر على أي صورة لعرضها بحجم أكبر والتنقل بين الصور.',
        fr: 'Cliquez sur une photo pour l’agrandir et parcourir la galerie.',
        en: 'Click any photo to view it larger and browse the gallery.',
      },
    },
    videos_section: {
      kicker: { ar: 'الفيديوهات', fr: 'Vidéos', en: 'Videos' },
      title: {
        ar: 'جولات ونصائح مصوّرة',
        fr: 'Présentation et conseils vidéo',
        en: 'Clinic Tours & Video Tips',
      },
      desc: {
        ar: 'مقاطع تعريفية وتوعوية حول العيادة والعناية بصحة الفم والأسنان.',
        fr: 'Courtes vidéos de présentation du cabinet et de prévention bucco-dentaire.',
        en: 'Short introductory and educational videos on the clinic and oral care.',
      },
    },
    booking_section: {
      kicker: { ar: 'حجز موعد', fr: 'Rendez-vous', en: 'Appointment' },
      title: {
        ar: 'احجز موعدك بسهولة',
        fr: 'Demandez votre rendez-vous',
        en: 'Book Your Appointment',
      },
      confirmation_msg: {
        ar: 'تم استلام طلبك، سنتصل بك لتأكيد الموعد. الموعد غير مؤكد قبل الاتصال',
        fr: 'Votre demande a bien été reçue, nous vous appellerons pour confirmer. Le rendez-vous n’est pas confirmé avant notre appel.',
        en: 'Your request has been received. We will call you to confirm. Your appointment is not confirmed until our call.',
      },
    },
    contact_section: {
      kicker: { ar: 'تواصل معنا', fr: 'Contact', en: 'Contact Us' },
      title: {
        ar: 'موقع العيادة وأوقات العمل',
        fr: 'Localisation et horaires',
        en: 'Clinic Location & Hours',
      },
      desc: {
        ar: 'نرحّب باستفساراتكم عبر الهاتف أو واتساب خلال أوقات العمل الرسمية.',
        fr: 'Nous répondons à vos questions par téléphone ou WhatsApp pendant les horaires d’ouverture.',
        en: 'We welcome your inquiries by phone or WhatsApp during official working hours.',
      },
    },
    footer: {
      desc: {
        ar: 'عيادة مخصصة لفحص وعلاج ومتابعة صحة الفم والأسنان في حي 5 جويلية، فرجيوة، ميلة، وفق مواعيد منظّمة.',
        fr: 'Cabinet consacré à l’examen, aux soins et au suivi de la santé bucco-dentaire à la Cité 5 Juillet, Ferdjioua, Mila.',
        en: 'Clinic dedicated to examination, treatment, and follow-up of oral and dental health in 5 Juillet, Ferdjioua, Mila.',
      },
      copyright: {
        ar: '© 2026 عيادة الدكتور محمد زواوي. جميع الحقوق محفوظة.',
        fr: '© 2026 Cabinet Dr Mohamed Zouaoui. Tous droits réservés.',
        en: '© 2026 Dr. Mohamed Zouaoui Clinic. All rights reserved.',
      },
      disclaimer: {
        ar: 'محتوى إعلامي فقط ولا يغني عن الفحص الطبي.',
        fr: 'Contenu informatif uniquement, ne remplace pas un examen médical.',
        en: 'Informational content only; does not replace a medical examination.',
      },
    },
  };
}

function getDefaultSections() {
  return [
    { key: 'hero', label_ar: 'القسم الرئيسي (الواجهة)', sort_order: 1, is_visible: true },
    { key: 'about', label_ar: 'عن الطبيب والعيادة', sort_order: 2, is_visible: true },
    { key: 'services', label_ar: 'الخدمات الطبية', sort_order: 3, is_visible: true },
    { key: 'gallery', label_ar: 'معرض صور العيادة', sort_order: 4, is_visible: true },
    { key: 'videos', label_ar: 'قسم الفيديوهات', sort_order: 5, is_visible: false },
    { key: 'booking', label_ar: 'نموذج حجز الموعد', sort_order: 6, is_visible: true },
    { key: 'contact', label_ar: 'معلومات التواصل والخريطة', sort_order: 7, is_visible: true },
  ];
}

function getDefaultServices() {
  return [
    {
      slug: 'dental-surgery',
      icon: 'tooth',
      title_ar: 'جراحة الأسنان',
      title_fr: 'Chirurgie dentaire',
      title_en: 'Dental Surgery',
      desc_ar: 'فحص الأسنان، علاج التسوس، تنظيف وإزالة التكلسات، والقلع البسيط أو الجراحي للأسنان المتضررة وفق التشخيص الطبي.',
      desc_fr: 'Examen dentaire, traitement des caries, détartrage et extractions simples ou chirurgicales selon le diagnostic clinique.',
      desc_en: 'Dental checkups, cavity treatment, scaling and cleaning, and simple or surgical extractions based on clinical diagnosis.',
      tags_ar: ['علاج التسوس', 'إزالة التكلسات', 'قلع الأسنان'],
      tags_fr: ['Soins des caries', 'Détartrage', 'Extractions'],
      tags_en: ['Cavity Care', 'Scaling', 'Extractions'],
      image_url: '',
      sort_order: 1,
      is_visible: true,
      status: 'published',
    },
    {
      slug: 'orthodontics',
      icon: 'braces',
      title_ar: 'تقويم الأسنان',
      title_fr: 'Orthodontie',
      title_en: 'Orthodontics',
      desc_ar: 'تقييم انتظام الأسنان وإطباق الفكين، وتحديد خطة تقويمية ملائمة مع متابعة دورية منتظمة طوال فترة العلاج.',
      desc_fr: 'Évaluation de l’alignement dentaire et de l’occlusion, élaboration du plan orthodontique et suivi régulier.',
      desc_en: 'Assessment of tooth alignment and bite, tailored orthodontic planning, and regular periodic follow-up.',
      tags_ar: ['تقييم الإطباق', 'تخطيط تقويمي', 'متابعة دورية'],
      tags_fr: ['Bilan d’occlusion', 'Plan orthodontique', 'Suivi régulier'],
      tags_en: ['Bite Assessment', 'Treatment Plan', 'Regular Follow-up'],
      image_url: '',
      sort_order: 2,
      is_visible: true,
      status: 'published',
    },
    {
      slug: 'oral-medicine',
      icon: 'shield',
      title_ar: 'أمراض الفم',
      title_fr: 'Pathologies buccales',
      title_en: 'Oral Medicine',
      desc_ar: 'تشخيص وعلاج التهابات اللثة ومشكلات الأغشية المخاطية للفم، مع تقديم إرشادات عملية للوقاية والعناية اليومية.',
      desc_fr: 'Diagnostic et prise en charge des inflammations gingivales et des affections de la muqueuse buccale, avec conseils d’hygiène.',
      desc_en: 'Diagnosis and treatment of gum inflammation and oral mucosa conditions, with practical daily prevention guidance.',
      tags_ar: ['التهابات اللثة', 'الأغشية المخاطية', 'وقاية وإرشاد'],
      tags_fr: ['Gencives', 'Muqueuse buccale', 'Prévention'],
      tags_en: ['Gum Care', 'Oral Mucosa', 'Prevention'],
      image_url: '',
      sort_order: 3,
      is_visible: true,
      status: 'published',
    },
    {
      slug: 'pediatric-dentistry',
      icon: 'smile',
      title_ar: 'طب أسنان الأطفال',
      title_fr: 'Pédodontie',
      title_en: 'Pediatric Dentistry',
      desc_ar: 'متابعة نمو الأسنان اللبنية والدائمة لدى الأطفال وعلاجها بأسلوب هادئ وملائم لعمر الطفل، مع مرافقة الأولياء بالإرشادات.',
      desc_fr: 'Suivi de la croissance des dents de lait et permanentes avec une approche douce adaptée à l’enfant et des conseils aux parents.',
      desc_en: 'Monitoring and gentle care of primary and permanent teeth tailored to children, with clear guidance for parents.',
      tags_ar: ['متابعة النمو', 'الأسنان اللبنية', 'توعية وقائية'],
      tags_fr: ['Suivi de croissance', 'Dents de lait', 'Prévention'],
      tags_en: ['Growth Monitoring', 'Primary Teeth', 'Preventive Care'],
      image_url: '',
      sort_order: 4,
      is_visible: true,
      status: 'published',
    },
    {
      slug: 'dental-impressions',
      icon: 'mold',
      title_ar: 'قوالب الأسنان',
      title_fr: 'Empreintes & Prothèses',
      title_en: 'Dental Impressions',
      desc_ar: 'أخذ القياسات السنية وتحضير القوالب والتركيبات السنية المناسبة لكل حالة وفق ما يقرره الفحص الطبي.',
      desc_fr: 'Prise d’empreintes dentaires précises et préparation des modèles et prothèses adaptés selon l’examen clinique.',
      desc_en: 'Taking dental measurements and preparing accurate molds and dental prosthetics suited to each examined case.',
      tags_ar: ['أخذ القياسات', 'تحضير القوالب', 'التركيبات السنية'],
      tags_fr: ['Prise de mesures', 'Empreintes', 'Prothèses'],
      tags_en: ['Measurements', 'Dental Molds', 'Prosthetics'],
      image_url: '',
      sort_order: 5,
      is_visible: true,
      status: 'published',
    },
  ];
}

function getDefaultMedia() {
  return [
    {
      kind: 'image',
      usage: 'doctor',
      title_ar: 'الصورة الرسمية للطبيب',
      title_fr: 'Portrait du Dr Zouaoui',
      title_en: 'Dr. Zouaoui Portrait',
      alt_ar: 'الدكتور محمد زواوي، دكتور في جراحة الأسنان في فرجيوة، ميلة',
      alt_fr: 'Dr Mohamed Zouaoui, chirurgien-dentiste à Ferdjioua, Mila',
      alt_en: 'Dr. Mohamed Zouaoui, Doctor of Dental Surgery in Ferdjioua, Mila',
      url: '/images/doctor-zouaoui.jpg',
      storage_path: '',
      mime_type: 'image/jpeg',
      size_bytes: 34889,
      sort_order: 0,
      is_visible: true,
    },
    {
      kind: 'image',
      usage: 'gallery',
      title_ar: 'قاعة العلاج 1',
      title_fr: 'Salle de soins 1',
      title_en: 'Treatment Room 1',
      alt_ar: 'قاعة العلاج الأولى في عيادة الدكتور محمد زواوي',
      alt_fr: 'Première salle de soins du cabinet Dr Zouaoui',
      alt_en: 'First treatment room at Dr. Zouaoui Dental Clinic',
      url: '/images/clinic-treatment.jpg',
      storage_path: '',
      mime_type: 'image/jpeg',
      size_bytes: 103233,
      sort_order: 1,
      is_visible: true,
    },
    {
      kind: 'image',
      usage: 'gallery',
      title_ar: 'قاعة العلاج 2',
      title_fr: 'Salle de soins 2',
      title_en: 'Treatment Room 2',
      alt_ar: 'قاعة العلاج الثانية في عيادة الدكتور محمد زواوي',
      alt_fr: 'Deuxième salle de soins du cabinet Dr Zouaoui',
      alt_en: 'Second treatment room at Dr. Zouaoui Dental Clinic',
      url: '/images/clinic-treatment-2.jpg',
      storage_path: '',
      mime_type: 'image/jpeg',
      size_bytes: 58274,
      sort_order: 2,
      is_visible: true,
    },
  ];
}

function deepMerge(target, source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return target;
  const out = { ...target };
  for (const key of Object.keys(source)) {
    const sv = source[key];
    const tv = target[key];
    if (sv && typeof sv === 'object' && !Array.isArray(sv) && tv && typeof tv === 'object' && !Array.isArray(tv)) {
      out[key] = deepMerge(tv, sv);
    } else if (sv !== undefined) {
      out[key] = sv;
    }
  }
  return out;
}

function normalizeSiteConfig(raw) {
  return deepMerge(getDefaultSiteConfig(), raw || {});
}

module.exports = {
  getDefaultSiteConfig,
  getDefaultSections,
  getDefaultServices,
  getDefaultMedia,
  normalizeSiteConfig,
  deepMerge,
};
