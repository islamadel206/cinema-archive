# Game Night — دليل صيانة الترشيحات

## الوضع الحالي (7 ديسمبر 2026)
- هذا القسم اسمه **Game Night**.
- الفيلم المرجعي الوحيد لكل الترشيحات هو **Game Night (2018)** — IMDb `tt2704998` — TMDB `445571`.
- عدد الأعمال الموجودة حاليًا: **357**. هذا العدد هو السقف الحالي؛ وضع العمل هو **تصحيح البيانات فقط**.
- لا تضف أفلامًا أو مسلسلات جديدة، ولا تشغّل مستورد الترشيحات. تم إيقاف التشغيل التلقائي، وأصبح Workflow الاستيراد يدويًا ويتطلب `enable_new_recommendations=true` بعد طلب صريح جديد من المستخدم.
- لم تُحذف أي أعمال من القائمة الحالية، ولم يُغيّر ترتيب الأولويات.

## قواعد التشابه التي يجب الحفاظ عليها
لا يكفي أن يشترك العمل مع Game Night في تصنيف الكوميديا أو الجريمة فقط. ابحث عن تقارب في التجربة والحبكة:
1. مجموعة أصدقاء/عائلة/زوجان أو ثنائي غير متوافق يدخلون موقفًا واحدًا.
2. لعبة أو سهرة أو هوية خاطئة أو خدعة أو سرقة أو جريمة أو لغز/تحقيق.
3. مفاجآت أو سوء فهم أو خطط مرتجلة وفوضى تتصاعد بطريقة كوميدية أو ساخرة.

يجب أن تكون لكل توصية `referenceFilm` بالقيمة نفسها تمامًا، و`similarityNote` أو `curationNote` مخصصة تشرح وجه التشابه. لا تغيّر الفيلم المرجعي إلى فيلم آخر ولا تقسّم القائمة إلى مراجع متنافسة.

## شروط القبول الثابتة
- سنة الإصدار: 1995 أو أحدث.
- تقييم IMDb: 6.0 أو أعلى.
- أصوات IMDb: 50,000 أو أكثر.
- هوية IMDb موثقة: `tt...`، ويجب أن يتطابق المعرّف في بيانات الترشيح وملف التقييمات وملف البوسترات وبيانات الكتالوج.
- لا تكرار بالعنوان/السنة أو معرّف IMDb.
- لا تخمّن التقييم أو الأصوات، ولا تمرّر سجلًا بلا مصدر واضح.

## ترتيب تصحيح البيانات
1. **IMDb والتقييمات:** حافظ على المعرّف الصحيح أولًا. كل صف في `assets/data/ratings.json` يجب أن يحمل `id` مطابقًا و`rating` و`votes` متوافقين مع `data/recommendations-research.json`.
2. **البوسترات:** لا تغيّر الصورة إن كان معرّف IMDb مطابقًا. إذا اختلف، صحّح ربط الهوية قبل الصورة.
3. **القصة:** يجب أن تكون قصة قصيرة واضحة وخالية من الحرق، تصف الحبكة الفعلية لا فريق التمثيل أو تاريخ الإنتاج أو الإيرادات أو الجوائز. افحص تطابق العنوان والسنة قبل الحفظ.
4. **المصادر:** ابدأ بالمصدر الرسمي للاستوديو/المنتج/المنصة. بعده استخدم IMDb أو TMDB أو Cinemeta كمصادر تحقق/احتياط. Wikipedia آخر خيار فقط عند عدم وجود مصدر أفضل، ولا تُنسخ مقدماتها التي تتحدث عن الإنتاج بدل القصة.
5. **مراجعة الجودة:** أي `qualityReviewRequired=true` أو `storyAudit.status=review` يظل بحاجة إلى تصحيح؛ لا تعتبر وجود سجل synopsis وحده دليلًا على أن قصته سليمة.

## الملفات الأساسية
- `data/recommendations-research.json`: القائمة المرتبة، هوية IMDb، التقييم/الأصوات، الفيلم المرجعي، وملاحظة التشابه.
- `src/lib/recommendations.generated.ts`: القائمة التي يقرأها القسم، ويجب أن تطابق ترتيب وUIDs ملف البحث.
- `assets/data/ratings.json`: كاش التقييمات والأصوات.
- `assets/data/posters.json`: ربط البوسترات ومعرّفات IMDb.
- `assets/data/synopsis-catalog.json`: القصص والتفاصيل ومصادرها.
- `assets/js/data.js` و`data/catalog.json`: سجلات الأرشيف الأساسية.
- `src/components/RecommendationsSection.svelte` و`src/App.svelte`: اسم القسم وعرضه.
- `.github/workflows/add-recommendations.yml`: مستورد الإضافات؛ لا تفعّله في وضع التصحيح فقط.

## قائمة القصص التي كانت تحتاج تعبئة أو مراجعة وقت حفظ هذا الدليل
أُرسلت هذه الـ48 هوية إلى مسار تحديث قصص موجّه فقط، دون إضافة أعمال جديدة:
`ca-archive-movie-1999-go, ca-archive-movie-2022-see-how-they-run, ca-archive-movie-2001-ocean-s-eleven, ca-archive-movie-2008-the-brothers-bloom, ca-archive-movie-2004-the-ladykillers, ca-archive-movie-2008-in-bruges, ca-archive-movie-2009-the-informant, ca-archive-movie-2026-the-wrecking-crew, ca-archive-movie-2012-stand-up-guys, ca-archive-movie-2018-ocean-s-eight, ca-archive-movie-2015-the-wedding-ringer, ca-archive-movie-2025-bugonia, ca-archive-movie-2008-the-bank-job, ca-archive-movie-2022-the-outfit, ca-archive-movie-1999-analyze-this, ca-archive-movie-2000-the-replacements, ca-archive-movie-2013-last-vegas, ca-archive-movie-2014-the-interview, ca-archive-movie-2010-from-paris-with-love, ca-archive-movie-2003-johnny-english, ca-archive-movie-2023-operation-fortune-ruse-de-guerre, ca-archive-movie-2005-thank-you-for-smoking, ca-archive-movie-2010-tucker-and-dale-vs-evil, ca-archive-movie-2008-role-models, ca-archive-movie-1995-four-rooms, ca-archive-movie-2014-inherent-vice, ca-archive-movie-2000-miss-congeniality, ca-archive-movie-2015-vacation, ca-archive-movie-2012-the-five-year-engagement, ca-archive-movie-2008-what-happens-in-vegas, ca-archive-movie-2006-the-prestige, ca-archive-movie-1995-the-usual-suspects, ca-archive-movie-2016-perfect-strangers, ca-archive-movie-2001-the-others, ca-archive-movie-2006-the-illusionist, ca-archive-movie-1998-a-simple-plan, ca-archive-movie-2011-the-lincoln-lawyer, ca-archive-movie-1998-the-negotiator, ca-archive-movie-1996-the-birdcage, ca-archive-movie-2016-the-founder, ca-archive-movie-2005-brick, ca-archive-movie-2011-the-cabin-in-the-woods, ca-archive-movie-2000-boiler-room, ca-archive-movie-1999-the-bone-collector, ca-archive-movie-2004-the-village, ca-archive-movie-1999-bowfinger, ca-archive-movie-2004-meet-the-fockers, ca-archive-movie-2009-the-uninvited`

بعد انتهاء Workflow القصص:
- أعد تشغيل `node scripts/audit-synopsis-quality.mjs`.
- أعد تدقيق `assets/data/synopsis-catalog.json`، خصوصًا النصوص الفارغة أو القصيرة ومصادر القصص وعلامات المراجعة.
- افحص أن عدد الترشيحات ما زال 357، وأن جميع `referenceFilm` ما زالت Game Night.
- شغّل `node scripts/build-ratings.mjs --check` و`node scripts/build-poster-manifest.mjs --check`، ثم `npm run check` و`npx vite build` و`node scripts/verify-recommendations-build.mjs`.
- انشر إصلاحات البيانات فقط بعد نجاح التدقيق والبناء.

## تنبيه الاستكمال
عند عودة المستخدم وطلب "كمل"، ابدأ بقراءة هذا الدليل ومراجعة أحدث GitHub Actions وملفات البيانات. لا تبدأ بحثًا عن ترشيحات جديدة، ولا ترفع الهدف فوق 357، ولا تغيّر فيلم الأساس. المطلوب متابعة تصحيح القصص والمصادر والهوية فقط إلى أن تختفي الفجوات.
