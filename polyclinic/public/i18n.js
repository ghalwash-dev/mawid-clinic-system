/* Mawid bilingual engine: AR (default) / EN. Switch persists and reloads, like Vezeeta's عربي/EN toggle. */
window.I18N = (() => {
  const dict = {
    'حجزي':'My booking','الخصوصية':'Privacy','احجز موعدك':'Book now','احجز الآن':'Book now',
    'عيادات الأندلس الطبية':'Al-Andalus Medical Clinics','عيادات الابتسامة لطب الأسنان':'Al-Ibtisama Dental Clinics','عيادات إشراقة للجلدية والتجميل':'Ishraqa Dermatology & Aesthetics Clinics',
    'الرياض — حجز مواعيد أونلاين':'Riyadh — online booking','جدة — حجز مواعيد أونلاين':'Jeddah — online booking','الرياض':'Riyadh','جدة':'Jeddah',
    'مواعيد اليوم':"Today's appointments",'جاري تحميل المواعيد…':'Loading appointments…','لحظات':'one moment',
    'الحجز':'Booking','أربع خطوات ويصير عندك موعد':'Four steps and your appointment is set','أربع خطوات وتحجز موعد أسنانك':'Four steps to your dental appointment',
    'ما نطلب حساب ولا كلمة سر. بياناتك الأساسية فقط، وتبقى عند العيادة — مو عندنا.':'No account, no password. Just your basic details, kept at the clinic — not with us.',
    'التخصص':'Specialty','الطبيب':'Doctor','الموعد':'Time','بياناتك':'Your details',
    'وش تحتاج؟':'What do you need?','وش تحتاجين؟':'What do you need?','اختار التخصص الطبي الأقرب لحالتك.':'Pick the specialty closest to your case.','اختار خدمة الأسنان المطلوبة.':'Pick the dental service you need.','اختاري خدمة الجلدية أو التجميل المطلوبة.':'Pick the skin or aesthetics service you need.',
    'اختار طبيبك':'Choose your doctor','اختار اليوم والوقت':'Pick the day and time','→ رجوع':'Back →',
    'كشف جديد':'New visit','متابعة':'Follow-up','الاسم الكامل *':'Full name *','الاسم الثلاثي':'Full name',
    'رقم الجوال (سعودي) *':'Mobile number (Saudi) *','نرسل عليه التأكيد والتذكير فقط — لا إعلانات أبدا.':'Used only for confirmation and reminders. Never ads.',
    'سنة الميلاد':'Birth year','(اختياري)':'(optional)','الجنس':'Gender','ذكر':'Male','أنثى':'Female',
    'ملاحظة للاستقبال':'Note for reception','(اختياري، ٢٠٠ حرف)':'(optional, 200 chars)','مثال: أول زيارة، أحتاج موعدا هادئا':'e.g. first visit, I prefer a quiet slot','لا تكتب تفاصيل طبية هنا — اتركها للطبيب داخل العيادة.':'No medical details here — save them for the doctor.',
    'تأكيد الحجز':'Confirm booking','جاري التأكيد…':'Confirming…',
    'تم حجز موعدك بنجاح':'Your appointment is booked','رقم الحجز — احتفظ فيه للمتابعة أو الإلغاء':'Booking reference — keep it to manage or cancel',
    'أضفه لتقويم جوالك':'Add to your calendar','أرسل الحجز واتساب للعيادة':'Send the booking to the clinic on WhatsApp','إدارة الحجز':'Manage booking',
    'ليش نظامنا مريح':'Why our system is easy','مصمم على طريقة العيادات السعودية':'Designed the way Saudi clinics work',
    'مواعيد حقيقية المتاح منها فقط':'Real availability only','النظام يحترم دوام كل طبيب واستراحاته وإجازاته، فما تشوف إلا الأوقات الفاضية فعلا.':'The system respects each doctor\u2019s shifts, breaks and leave, so you only see truly open times.',
    'تذكير قبل الموعد':'Reminders before the visit','رسالة قبل يوم وقبل ٣ ساعات تذكّر المريض، فتقل الغيابات ويعوَّض مكانها من قائمة الانتظار.':'A message a day before and 3 hours before cuts no-shows, and the waitlist backfills the slot.',
    'قائمة انتظار ذكية':'Smart waitlist','اليوم كامل؟ سجّل في الانتظار، وأول ما ينلغي موعد نوصلك برسالة فورا.':'Day full? Join the waitlist and we message you the moment a slot opens.',
    'إلغاء بنفسك':'Self-service cancellation','برقم الحجز وجوالك تلغي أو تتابع موعدك بدون ما تتصل بالاستقبال.':'Cancel or track with your booking ref and mobile — no call to reception.',
    'بياناتك الصحية ليست بضاعة':'Your health data is not a product',
    'روابط':'Links','متابعة أو إلغاء حجز':'Manage or cancel a booking','سياسة الخصوصية':'Privacy policy','دخول الموظفين':'Staff login',
    'الدوام':'Working hours','السبت — الخميس: ٩ ص — ٩ م':'Sat–Thu: 9 AM – 9 PM','الجمعة: مغلق':'Friday: closed',
    'نظام موعد — نسخة عرض. الأسعار والمواعيد المعروضة تجريبية، والتأكيد النهائي دائما من العيادة.':'Mawid system — demo build. Prices and appointments shown are demo data; the clinic always confirms finally.',
    'الأحد':'Sunday','الاثنين':'Monday','الثلاثاء':'Tuesday','الأربعاء':'Wednesday','الخميس':'Thursday','الجمعة':'Friday','السبت':'Saturday','مدة الموعد':'Duration','تخصص':'Specialty','كل الأسعار بالريال السعودي وتشمل الكشف.':'All prices are in Saudi Riyal and include the consultation.','تشمل الكشف':'including the consultation','انسخ رقم الحجز':'Copy booking ref','تم النسخ ✓':'Copied ✓','أقرب موعد':'Nearest','اليوم':'Today','غداً':'Tomorrow','اختار اليوم من الأعلى لعرض الأوقات.':'Pick a day above to see times.',
    'مغلق':'Closed','مكتمل':'Full','ر.س':'SAR','دقيقة':'min','كشف':'Consultation','جديد':'new',
    'نوع الزيارة':'Visit type','التاريخ':'Date','الوقت':'Time','السعر':'Price','الجوال':'Mobile','محجوز':'Booked','ملغي':'Canceled','مكتمل':'Done','حاضر':'Arrived','لم يحضر':'No-show',
    'حجزي — متابعة أو إلغاء موعد':'My booking — manage or cancel','حجزي':'My booking','رقم الحجز':'Booking reference','رقم الحجز *':'Booking reference *',
    'أدخل رقم الحجز اللي وصلك عند التأكيد (مثل MD-1234).':'Enter the reference you got at confirmation (e.g. MD-1234).','عرض الحجز':'Show booking','تفاصيل الحجز':'Booking details',
    'أكد رقم جوالك للإلغاء':'Confirm your mobile to cancel','إلغاء الحجز':'Cancel booking','تحميل للتقويم':'Download calendar file','هذا الحجز ملغي.':'This booking is canceled.',
    'تم إلغاء الحجز. لو كان فيه منتظرين على قائمة الانتظار، وصلهم تنبيه (محاكاة).':'Booking canceled. If anyone was on the waitlist, they were notified (simulated).',
    'ما عندك رقم الحجز؟ تواصل مع الاستقبال في العيادة.':'No reference? Contact the clinic reception.','نظام موعد — نسخة عرض تجريبية':'Mawid system — demo build',
    'اختار التخصص والطبيب والوقت اللي يناسبك، وسجل بياناتك مرة واحدة. يوصلك تأكيد فوري برقم حجز، وتذكير قبل موعدك — وإلغاؤك مجاني حسب سياسة العيادة.':'Pick the specialty, doctor and time that suit you and enter your details once. You get instant confirmation with a booking ref, a reminder before your visit, and free cancellation per clinic policy.',
    'اختار الخدمة والطبيب والوقت اللي يناسبك، وسجل بياناتك مرة واحدة. يوصلك تأكيد فوري برقم حجز، وتذكير قبل موعدك — وإلغاؤك مجاني حسب سياسة العيادة.':'Pick the service, doctor and time that suit you and enter your details once. You get instant confirmation with a booking ref, a reminder before your visit, and free cancellation per clinic policy.',
    'اختار الخدمة والأخصائية والوقت اللي يناسبك، وسجلي بياناتك مرة واحدة. يوصلك تأكيد فوري برقم حجز، وتذكير قبل موعدك — وإلغاؤك مجاني حسب سياسة العيادة.':'Pick the service, specialist and time that suit you and enter your details once. You get instant confirmation with a booking ref, a reminder before your visit, and free cancellation per clinic policy.',
    // Mawid polyclinic catalog
    'باطنة':'Internal Medicine','أسنان':'Dental','جلدية':'Dermatology','أطفال':'Pediatrics','عظام':'Orthopedics','نساء وولادة':'Obstetrics & Gynecology',
    'استشاري الباطنة والغدد الصماء':'Consultant, Internal Medicine & Endocrinology','استشاري باطنة: متابعة السكري والضغط واضطرابات الغدة الدرقية، وقراءة التحاليل ووصف الخطة العلاجية.':'Internal medicine consultant: diabetes, blood pressure and thyroid care, lab review and treatment plans.',
    'أخصائية الجلدية والتجميل غير الجراحي':'Specialist, Dermatology & Non-Surgical Aesthetics','جلدية وتجميل غير جراحي: كشف جلدية، ليزر، تنظيف بشرة، ومتابعة خطة علاجية حسب الحالة.':'Dermatology and non-surgical aesthetics: consults, laser, facials and case-based treatment plans.',
    'استشاري طب وتجميل الأسنان':'Consultant, Dental Medicine & Cosmetics','أسنان: كشف وتنظيف، حشوات، تبييض، وتركيبات، مع خطة علاج واضحة قبل البدء.':'Dental: exams and cleaning, fillings, whitening and prosthetics, with a clear plan before starting.',
    'أخصائية طب الأطفال وحديثي الولادة':'Specialist, Pediatrics & Neonatology','أطفال: متابعة النمو والتطعيمات، وعلاج أمراض الأطفال الشائعة وحديثي الولادة.':'Pediatrics: growth and vaccination follow-up, common childhood illnesses and newborn care.',
    'استشاري جراحة العظام والمفاصل':'Consultant, Orthopedic & Joint Surgery','عظام: آلام المفاصل والظهر، الإصابات الرياضية، ومتابعة ما بعد الكسور.':'Orthopedics: joint and back pain, sports injuries and post-fracture follow-up.',
    'استشارية النساء والولادة':'Consultant, Obstetrics & Gynecology','نساء وولادة: متابعة الحمل، فحوصات دورية، وعلاج تأخر الإنجاب.':'OB/GYN: pregnancy follow-up, routine screening and fertility care.',
    // Dental variant catalog
    'كشف وتشخيص':'Exam & Diagnosis','تنظيف وتلميع':'Cleaning & Polishing','حشوات وترميم':'Fillings & Restoration','تبييض الأسنان':'Teeth Whitening','زراعة الأسنان':'Dental Implants','تقويم الأسنان':'Orthodontics',
    'استشاري طب الأسنان — كشف وتشخيص':'Dental Consultant — Exam & Diagnosis','كشف شامل وتشخيص دقيق مع خطة علاج مكتوبة قبل أي إجراء.':'Full exam and accurate diagnosis with a written plan before any procedure.',
    'أخصائي تنظيف وتلميع الأسنان':'Dental Cleaning & Polishing Specialist','إزالة الجير وتلميع الأسنان مع كشف دوري ونصائح عناية.':'Tartar removal and polishing with a periodic check and care tips.',
    'استشاري حشوات وترميم الأسنان':'Consultant, Fillings & Restoration','حشوات تجميلية بلون السن وترميم الكسور بأحدث المواد.':'Tooth-colored cosmetic fillings and fracture restoration with modern materials.',
    'استشاري تبييض الأسنان':'Consultant, Teeth Whitening','تبييض آمن بالعيادة مع حماية اللثة ونتيجة من أول جلسة.':'Safe in-office whitening with gum protection and results from the first session.',
    'استشاري زراعة الأسنان':'Consultant, Dental Implants','زراعة بالتخطيط الرقمي ثلاثي الأبعاد ومتابعة ما بعد الزراعة.':'Implants with 3D digital planning and post-implant follow-up.',
    'أخصائي تقويم الأسنان — استشارة':'Orthodontics Specialist — Consultation','استشارة تقويم: تقييم الحالة واختيار الخطة المناسبة (شفاف أو معدني).':'Orthodontic consultation: case assessment and the right plan (clear or metal).',
    // Derm variant catalog
    'كشف جلدية':'Dermatology Consult','تنظيف بشرة':'Facial Cleansing','ليزر إزالة الشعر':'Laser Hair Removal','تنسيق القوام':'Body Sculpting','فيلر وبوتوكس':'Fillers & Botox','تقشير وتفتيح':'Peeling & Brightening',
    'أخصائية الجلدية — كشف وتشخيص':'Dermatology Specialist — Exam & Diagnosis','كشف جلدية دقيق مع خطة علاجية حسب الحالة ومتابعة.':'Accurate dermatology consult with a case-based plan and follow-up.',
    'أخصائية تنظيف وعناية بالبشرة':'Facial & Skincare Specialist','تنظيف بشرة عميق وإزالة الرؤوس وترطيب، مناسب لكل أنواع البشرة.':'Deep facial cleansing, blackhead removal and hydration for all skin types.',
    'أخصائية ليزر إزالة الشعر':'Laser Hair Removal Specialist','ليزر إزالة شعر بأحدث الأجهزة وبتبريد مريح لكل مناطق الجسم.':'Laser hair removal with the latest devices and comfortable cooling for all body areas.',
    'استشارية تنسيق القوام':'Consultant, Body Sculpting','جلسات تنسيق قوام وتذويب دهون موضعية بتقنيات غير جراحية.':'Non-surgical body sculpting and localized fat-dissolving sessions.',
    'استشارية التجميل غير الجراحي':'Consultant, Non-Surgical Aesthetics','فيلر وبوتوكس بأيدي خبيرة ونتيجة طبيعية غير مبالغ فيها.':'Fillers and botox by expert hands with a natural, never overdone result.',
    'أخصائية تقشير وتفتيح البشرة':'Peeling & Brightening Specialist','تقشير كيميائي وتفتيح تصبغات بجلسات مدروسة حسب البشرة.':'Chemical peels and pigmentation brightening in sessions tailored to your skin.',
    'تخصصات طبية':'medical specialties','خدمات أسنان':'dental services','خدمات جلدية وتجميل':'skin & aesthetics services','مواعيد متاحة مقدما':'days of advance booking','بدون تسجيل':'No sign-up','رقم جوالك يكفي':'your number is enough','١٤ يوم':'14 days',
    'تابع أو ألغِ حجزك':'Manage or cancel your booking',
    'موعدك عند الطبيب':'Your doctor appointment','ابتسامتك تبدأ بموعد':'Your smile starts with an appointment','بشرتك تستاهل موعد':'Your skin deserves an appointment'
  };
  const htmlDict = {
    'موعدك عند الطبيب<br><span class="hl">خلال دقيقة</span>، بدون اتصال ولا انتظار':'Your doctor appointment<br><span class="hl">in one minute</span>, no calls, no waiting',
    'ابتسامتك تبدأ بموعد<br><span class="hl">خلال دقيقة</span>، بدون اتصال ولا انتظار':'Your smile starts with an appointment<br><span class="hl">in one minute</span>, no calls, no waiting',
    'بشرتك تستاهل موعد<br><span class="hl">خلال دقيقة</span>، بدون اتصال ولا انتظار':'Your skin deserves an appointment<br><span class="hl">in one minute</span>, no calls, no waiting',
    '<span class="dot"></span> الحجز متاح الآن — تأكيد فوري':'<span class="dot"></span> Booking open now — instant confirmation',
    'هذه <b>نسخة تجريبية ببيانات وهمية</b> لعرض النظام — الأطباء والمواعيد ليست حقيقية، والتذكيرات محاكاة بلا إرسال فعلي.':'This is a <b>demo build with sample data</b> — doctors and appointments are not real, and reminders are simulated, nothing is actually sent.',
    'التذكيرات في هذه النسخة <b>محاكاة</b> — لا تُرسل رسائل حقيقية.':'Reminders in this build are <b>simulated</b> — no real messages are sent.'
  };
  const rules = [
    [/([0-9٠-٩]+)\s*موعد/g, '$1 slots'],
    [/([0-9٠-٩]+)\s*متاح/g, '$1 left'],
    [/([0-9٠-٩]+)\s*طبيب/g, '$1 doctor'],
    [/([0-9٠-٩]+)\s*أطباء/g, '$1 doctors'],
    [/مدة الموعد ([0-9٠-٩]+) دقيقة/g, '$1 min'],
    [/([0-9٠-٩]+)\s*دقيقة/g, '$1 min'],
    [/([0-9٠-٩]+)\s*ر\.س/g, 'SAR $1'],
    [/([٠-٩])/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)]
  ];
  const keys = Object.keys(dict).sort((a, b) => b.length - a.length);
  let lang = localStorage.getItem('mawid-lang') || 'ar';
  const seen = new WeakSet();
  function tr(s){
    if (lang === 'ar' || !s) return s;
    const t = dict[s.trim()];
    if (t) return s.replace(s.trim(), t);
    let out = s;
    for (const k of keys) if (k.length >= 3 && out.includes(k)) out = out.split(k).join(dict[k]);
    for (const [re, rep] of rules) out = out.replace(re, rep);
    return out;
  }
  function walk(root){
    if (lang === 'ar') return;
    (root.querySelectorAll ? root.querySelectorAll('*') : []).forEach(el => {
      if (seen.has(el)) return;
      seen.add(el);
      const ih = el.innerHTML;
      if (el.children.length && htmlDict[ih]) { el.innerHTML = htmlDict[ih]; return; }
      if (el.children.length === 0) {
        const t = tr(el.textContent);
        if (t !== el.textContent) el.textContent = t;
      } else {
        el.childNodes.forEach(n => { if (n.nodeType === 3 && n.nodeValue.trim()) { const t = tr(n.nodeValue); if (t !== n.nodeValue) n.nodeValue = t; } });
      }
      if (el.placeholder) { const p = tr(el.placeholder); if (p !== el.placeholder) el.placeholder = p; }
      if (el.title) { const p = tr(el.title); if (p !== el.title) el.title = p; }
    });
  }
  function apply(){
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.body && document.body.classList.toggle('en', lang === 'en');
    const sw = document.getElementById('langSw');
    if (sw) sw.textContent = lang === 'ar' ? 'EN' : 'عربي';
    walk(document.body);
    document.documentElement.classList.remove('i18n-boot');
    document.body && (document.body.style.visibility = '');
  }
  const mo = new MutationObserver(muts => {
    if (lang === 'ar') return;
    for (const m of muts) m.addedNodes.forEach(n => {
      if (n.nodeType === 1) walk(n);
      else if (n.nodeType === 3 && n.parentElement && n.nodeValue.trim()) { const t = tr(n.nodeValue); if (t !== n.nodeValue) n.nodeValue = t; }
    });
  });
  function boot(){
    apply();
    mo.observe(document.body, { childList: true, subtree: true });
    const sw = document.getElementById('langSw');
    if (sw) sw.onclick = () => { localStorage.setItem('mawid-lang', lang === 'ar' ? 'en' : 'ar'); location.reload(); };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  return { tr, get lang(){ return lang; } };
})();
