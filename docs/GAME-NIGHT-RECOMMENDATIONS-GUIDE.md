# Game Night — دليل صيانة الترشيحات

## الوضع الحالي (7 ديسمبر 2026)
- هذا القسم اسمه **Game Night**.
- الفيلم المرجعي الوحيد لكل الترشيحات هو **Game Night (2018)** — IMDb `tt2704998` — TMDB `445571`.
- عدد الأعمال الموجودة حاليًا: **357**. هذا العدد هو السقف الحالي؛ وضع العمل هو **تصحيح البيانات فقط**.
- لا تضف أفلامًا أو مسلسلات جديدة، ولا تشغّل مستورد الترشيحات. تم إيقاف التشغيل التلقائي، وأصبح Workflow الاستيراد يدويًا ويتطلب `enable_new_recommendations=true` بعد طلب صريح جديد من المستخدم.
- لم تُحذف أي أعمال من القائمة الحالية، ولم يُغيّر ترتيب الأولويات.

## تأكيد فصل الإرشادات عن واجهة الموقع
- هذا الدليل للاستخدام داخل المستودع فقط عند استكمال العمل في محادثة لاحقة.
- لا تعرض أي نص إرشادي أو عداد تقدم أو بطاقة تعليمات أسفل شبكة Game Night.
- ينتهي قسم الموقع بعد شبكة الأعمال مباشرة. تفاصيل المنهج والصيانة تبقى في هذا الملف فقط.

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

## نتيجة التصحيح القصصي (7 ديسمبر 2026)
- تم تمرير **48** معرّفًا إلى التحديث القصصي الأول دون تغيير قائمة الأعمال.
- فحص ما بعد التحديث وجد **31** سجلًا ما زال يحتاج نص قصة صالحًا أو مراجعة مصدر (29 قصة مفقودة وسجلين flagged).
- تمت إضافة 31 تصحيحًا تحريريًا موثقًا إلى `assets/data/synopsis-curated-overrides.json` اعتمادًا على صفحات الاستوديو/المنصة أو مصادر أرشيف سينمائي موثوقة. شغّل Workflow القصص بوضع `story-only` لهذه الـ31 UID فقط.
- بعد التشغيل، أعد فحص `plot.text` و`plot.source` و`plot.sourceUrl` و`storyAudit.status`. لا تعتبر العملية مكتملة حتى يصبح عدد القصص المفقودة أو التي تتطلب مراجعة صفرًا.
- يجب أن يبقى العدد **357**، ويجب أن يظل المرجع الوحيد في كل السجلات **Game Night (2018)**. لا تُعد تشغيل مستورد الترشيحات.

### UIDs التي تم إعداد تصحيح قصصي لها
`ca-archive-movie-1999-go, ca-archive-movie-2022-see-how-they-run, ca-archive-movie-2001-ocean-s-eleven, ca-archive-movie-2008-the-brothers-bloom, ca-archive-movie-2004-the-ladykillers, ca-archive-movie-2008-in-bruges, ca-archive-movie-2009-the-informant, ca-archive-movie-2026-the-wrecking-crew, ca-archive-movie-2012-stand-up-guys, ca-archive-movie-2018-ocean-s-eight, ca-archive-movie-2015-the-wedding-ringer, ca-archive-movie-2025-bugonia, ca-archive-movie-2022-the-outfit, ca-archive-movie-2000-the-replacements, ca-archive-movie-2013-last-vegas, ca-archive-movie-2014-the-interview, ca-archive-movie-2010-from-paris-with-love, ca-archive-movie-2003-johnny-english, ca-archive-movie-2023-operation-fortune-ruse-de-guerre, ca-archive-movie-1995-four-rooms, ca-archive-movie-2015-vacation, ca-archive-movie-2012-the-five-year-engagement, ca-archive-movie-2008-what-happens-in-vegas, ca-archive-movie-2016-perfect-strangers, ca-archive-movie-1996-the-birdcage, ca-archive-movie-2016-the-founder, ca-archive-movie-2011-the-cabin-in-the-woods, ca-archive-movie-2000-boiler-room, ca-archive-movie-1999-bowfinger, ca-archive-movie-2004-meet-the-fockers, ca-archive-movie-2009-the-uninvited`

## تنبيه الاستكمال
عند عودة المستخدم وطلب "كمل"، ابدأ بقراءة هذا الدليل ومراجعة أحدث GitHub Actions وملفات البيانات. لا تبدأ بحثًا عن ترشيحات جديدة، ولا ترفع الهدف فوق 357، ولا تغيّر فيلم الأساس. المطلوب متابعة تصحيح القصص والمصادر والهوية فقط إلى أن تختفي الفجوات.
