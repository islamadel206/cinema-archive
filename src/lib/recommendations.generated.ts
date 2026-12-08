export type RecommendationCategory = 'game-night';

export interface RecommendationReferenceFilm {
  title: string;
  year: number;
  imdbId: string;
  tmdbId: number;
}

export interface CuratedRecommendation {
  uid: string;
  category: RecommendationCategory;
  priority: number;
  referenceFilm: RecommendationReferenceFilm;
  similarityNote: string;
}

export const recommendationBacklogTotal = 407;
export const recommendationBatchSize = 40;

// Generated incrementally from the reviewed, externally researched shortlist.
export const curatedRecommendations: CuratedRecommendation[] = [
  {
    "uid": "ca-archive-movie-2010-date-night",
    "category": "game-night",
    "priority": 1,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "موعد عشاء زوجين يتحول بسبب تشابه الهوية إلى مطاردة وجريمة في ليلة واحدة؛ سهرة اجتماعية تخرج عن السيطرة."
  },
  {
    "uid": "ca-archive-movie-2024-it-s-what-s-inside",
    "category": "game-night",
    "priority": 2,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أصدقاء تجتمع قبل زفاف وتدخل لعبة تبديل هويات تكشف توترات وأسرارًا قديمة؛ تغيّر الأدوار يجعل الثقة بينهم جزءًا من اللغز."
  },
  {
    "uid": "ca-archive-movie-2022-bodies-bodies-bodies",
    "category": "game-night",
    "priority": 3,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "حفلة أصدقاء تتحول إلى لعبة شك بعد وقوع جريمة؛ اتهامات متبادلة وتحالفات سريعة وسوء فهم يحولون التجمع إلى فوضى سوداء."
  },
  {
    "uid": "ca-archive-movie-2005-kiss-kiss-bang-bang",
    "category": "game-night",
    "priority": 4,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "لص صغير يُخلط بينه وبين ممثل ويجد نفسه مع محقق خاص داخل قضية قتل؛ هوية خاطئة وتحقيق ساخر وخدع تتداخل باستمرار."
  },
  {
    "uid": "ca-archive-movie-1999-go",
    "category": "game-night",
    "priority": 5,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "تتقاطع حكايات مجموعة أشخاص خلال ليلة واحدة تبدأ بصفقة صغيرة؛ قرارات متسرعة ومصالح متعارضة تربط الخطوط في مطاردات وفوضى كوميدية."
  },
  {
    "uid": "ca-archive-movie-2022-see-how-they-run",
    "category": "game-night",
    "priority": 6,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "جريمة تقع خلف كواليس عرض مسرحي فتجعل فريق الإنتاج والضيوف دائرة من المشتبهين؛ تحقيق ساخر وأسرار تتكشف بين الشخصيات."
  },
  {
    "uid": "ca-archive-movie-2007-hot-fuzz",
    "category": "game-night",
    "priority": 7,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شرطي شديد الانضباط ينتقل إلى بلدة هادئة ويعمل مع شريك عكسه تمامًا؛ تحقيق في جرائم غريبة ومؤامرة تقلب صورة المكان."
  },
  {
    "uid": "ca-archive-movie-2012-21-jump-street",
    "category": "game-night",
    "priority": 8,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شرطيان شابان يتخفيان كطالبين داخل مدرسة لتعقب شبكة مخدرات؛ اختلاف طباعهما والتنكر يسببان أخطاء ومطاردات كوميدية متتابعة."
  },
  {
    "uid": "ca-archive-movie-2010-the-other-guys",
    "category": "game-night",
    "priority": 9,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثنائي شرطة مهمّش يجد نفسه أمام قضية مالية أكبر من خبرته؛ شراكة غير متوافقة وتحقيق ومطاردات تصنع كوميديا جريمة."
  },
  {
    "uid": "ca-archive-movie-2011-horrible-bosses",
    "category": "game-night",
    "priority": 10,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاثة أصدقاء يضعون خطة للتخلص من ضغط رؤسائهم رغم افتقارهم للخبرة؛ سوء التنسيق والأخطاء يحولان الخطة إلى فوضى متصاعدة."
  },
  {
    "uid": "ca-archive-movie-2014-horrible-bosses-2",
    "category": "game-night",
    "priority": 11,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "الأصدقاء يحاولون إنقاذ مشروعهم بخطة خطف وابتزاز مرتجلة؛ قلة الخبرة وتضارب القرارات يجرّانهم إلى سلسلة من المشكلات."
  },
  {
    "uid": "ca-archive-movie-2009-the-hangover",
    "category": "game-night",
    "priority": 12,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاثة أصدقاء يستيقظون بعد ليلة احتفال بلا ذاكرة ويكتشفون أن رابعهم مفقود؛ يعيدون تتبع خطواتهم وسط سلسلة أخطاء ومفاجآت."
  },
  {
    "uid": "ca-archive-movie-2011-the-hangover-part-ii",
    "category": "game-night",
    "priority": 13,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رحلة أصدقاء إلى بانكوك للاحتفال بالزفاف تنقلب إلى صباح مليء بالأسئلة؛ فقدان الذاكرة والبحث عن صديق يقودان مغامرة فوضوية."
  },
  {
    "uid": "ca-archive-movie-2013-the-heat",
    "category": "game-night",
    "priority": 14,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عميلة FBI صارمة ومحققة شرطة حادة الطباع تضطران للعمل معًا؛ اختلاف أسلوب التحقيق يصنع صدامًا ومطاردات وكوميديا ثنائية."
  },
  {
    "uid": "ca-archive-movie-2000-the-whole-nine-yards",
    "category": "game-night",
    "priority": 15,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "طبيب أسنان هادئ يكتشف أن جاره الجديد مرتبط بعالم القتلة المأجورين؛ حياة الضواحي تدخل في شبكة مصالح وسوء فهم ومطاردات."
  },
  {
    "uid": "ca-archive-movie-2014-let-s-be-cops",
    "category": "game-night",
    "priority": 16,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صديقان يتنكران كشرطيين لحضور مناسبة ثم يواجهان مجرمين حقيقيين؛ الهوية المزيفة تجبرهما على ارتجال أدوار لا يجيدانها."
  },
  {
    "uid": "ca-archive-movie-2011-30-minutes-or-less",
    "category": "game-night",
    "priority": 17,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عامل توصيل يُجبر على تنفيذ سرقة بنك بمساعدة صديقه؛ وقت محدود وخطة مرتجلة ومخاطر متزايدة تجعل المهمة سباقًا فوضويًا."
  },
  {
    "uid": "ca-archive-movie-2001-rat-race",
    "category": "game-night",
    "priority": 18,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "متنافسون عاديون يدخلون سباقًا غير تقليدي للفوز بجائزة مالية؛ قواعد عبثية ومصادفات وتنافس جماعي يحول الطريق إلى فوضى كوميدية."
  },
  {
    "uid": "ca-archive-movie-2001-super-troopers",
    "category": "game-night",
    "priority": 19,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة من رجال شرطة الطرق تملأ عملها بالمقالب والمنافسة قبل التورط في قضية أكبر؛ روح الفريق والمواقف العبثية تربط الكوميديا بالجريمة."
  },
  {
    "uid": "ca-archive-movie-1998-rush-hour",
    "category": "game-night",
    "priority": 20,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شرطي من هونغ كونغ يتعاون مع محقق لوس أنجلوس لإنقاذ فتاة مخطوفة؛ اختلاف الأساليب والطباع يولد مطاردات وكوميديا شراكة."
  },
  {
    "uid": "ca-archive-movie-2001-rush-hour-2",
    "category": "game-night",
    "priority": 21,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "الثنائي يواصل التحقيق في شبكة تزوير نقدي تقودها خيوط دولية؛ تنقل بين المدن وخدع ومشاحنات ومطاردات سريعة."
  },
  {
    "uid": "ca-archive-movie-2007-rush-hour-3",
    "category": "game-night",
    "priority": 22,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "الثنائي يلاحق خيوط جريمة تقودهما إلى شبكة سرية خارج الولايات المتحدة؛ التحقيق الدولي يضاعف التنكر والمطاردات والخلافات الكوميدية."
  },
  {
    "uid": "ca-archive-movie-2000-snatch",
    "category": "game-night",
    "priority": 23,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "سرقة ألماسة ثمينة تجمع ملاكمًا ومحتالين وعصابات متنافسة؛ مصالح متقاطعة وسوء فهم وسرد سريع تتحرك فيه الخطط عكس أصحابها."
  },
  {
    "uid": "ca-archive-movie-1998-lock-stock-and-two-smoking-barrels",
    "category": "game-night",
    "priority": 24,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أربعة أصدقاء يخسرون رهانات بوكر ويجدون أنفسهم أمام دين ضخم؛ محاولات تدبير المال تربطهم بعصابات وصفقات متشابكة."
  },
  {
    "uid": "ca-archive-movie-2017-logan-lucky",
    "category": "game-night",
    "priority": 25,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أشقاء يجمعون فريقًا من الهواة لتنفيذ سرقة أثناء سباق سيارات؛ توزيع أدوار غير تقليدي وخطة دقيقة رغم قلة الخبرة."
  },
  {
    "uid": "ca-archive-movie-2001-ocean-s-eleven",
    "category": "game-night",
    "priority": 26,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محتال سابق يجمع فريقًا من أصحاب المهارات لسرقة كازينو محصّن؛ توزيع الأدوار والخداع وتوقيت التنفيذ يجعل العملية لعبة ذكاء."
  },
  {
    "uid": "ca-archive-movie-2003-the-italian-job",
    "category": "game-night",
    "priority": 27,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق لصوص يعيد ترتيب عملية سرقة ذهب بعد خيانة داخل المجموعة؛ تنسيق أدوار ومركبات وخطة انتقام تعتمد على الحيلة."
  },
  {
    "uid": "ca-archive-movie-2008-the-brothers-bloom",
    "category": "game-night",
    "priority": 28,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شقيقان محترفان في الاحتيال يخططان لعملية جديدة مع وريثة منعزلة؛ تمثيل الأدوار والأكاذيب يخلطان الخدعة بالعلاقات."
  },
  {
    "uid": "ca-archive-movie-2003-matchstick-men",
    "category": "game-night",
    "priority": 29,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محتال محترف يعيش على الخدع المنظمة يجد أن دخول شخص جديد يربك نظامه؛ الثقة وتوزيع الأدوار يحولان الخطة إلى اختبار."
  },
  {
    "uid": "ca-archive-movie-2011-tower-heist",
    "category": "game-night",
    "priority": 30,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "موظفو برج فاخر يكتشفون أن مديرهم خدعهم فيقررون سرقته؛ فريق بلا خبرة يوزع المهام على خطة جريئة ومرتجلة."
  },
  {
    "uid": "ca-archive-movie-2001-bandits",
    "category": "game-night",
    "priority": 31,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "لصا بنوك يهربان من الشرطة ويشتهران بأسلوب غير معتاد في السطو؛ شراكة غير مستقرة ومطاردة ومواقف ساخرة تربط الجريمة بالكوميديا."
  },
  {
    "uid": "ca-archive-movie-2004-the-ladykillers",
    "category": "game-night",
    "priority": 32,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة مجرمين تتظاهر بأنها فرقة موسيقية لاستغلال منزل سيدة مسنة؛ خطة تبدو محكمة لكنها تتعثر أمام تفاصيل غير متوقعة."
  },
  {
    "uid": "ca-archive-movie-2008-in-bruges",
    "category": "game-night",
    "priority": 33,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "قاتلان مأجوران يختبئان في مدينة هادئة بعد مهمة فاشلة؛ حوار عبثي وأسرار مهنية يخلطان الجريمة بالكوميديا السوداء."
  },
  {
    "uid": "ca-archive-movie-2012-seven-psychopaths",
    "category": "game-night",
    "priority": 34,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "كاتب يبحث عن فكرة سيناريو يتورط مع أصدقاء يختطفون الكلاب؛ مصالح غريبة وخطط إجرامية متقاطعة تفقد السيطرة تدريجيًا."
  },
  {
    "uid": "ca-archive-movie-2008-burn-after-reading",
    "category": "game-night",
    "priority": 35,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ملف استخباراتي يضل طريقه إلى موظفين يسيئون فهم محتواه؛ محاولات الاستفادة منه تخلق خداعًا وسوء تقدير وفوضى عبثية."
  },
  {
    "uid": "ca-archive-movie-1998-the-big-lebowski",
    "category": "game-night",
    "priority": 36,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل عادي يُخلط بينه وبين مليونير يحمل الاسم نفسه فيدخل قضية اختطاف وفدية؛ هوية ملتبسة وشخصيات غريبة وخطة لا تسير كما ينبغي."
  },
  {
    "uid": "ca-archive-movie-2011-the-guard",
    "category": "game-night",
    "priority": 37,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شرطي محلي ساخر يضطر للعمل مع عميل FBI في قضية تهريب؛ اختلاف الطباع وأساليب التحقيق يضيف كوميديا إلى شبكة الجريمة."
  },
  {
    "uid": "ca-archive-movie-2008-rocknrolla",
    "category": "game-night",
    "priority": 38,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "تتقاطع خطط عصابات ومحتالين حول صفقة عقارية ومال كثير؛ تحالفات هشة وخيانات وخدع تجعل كل طرف يحاول استباق الآخر."
  },
  {
    "uid": "ca-archive-movie-2013-pain-gain",
    "category": "game-night",
    "priority": 39,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاثة مدربين رياضيين يقررون اختطاف رجل ثري طلبًا للمال؛ ثقة زائدة وخطة هاوية تقود إلى سلسلة أخطاء سوداء."
  },
  {
    "uid": "ca-archive-movie-2009-i-love-you-phillip-morris",
    "category": "game-night",
    "priority": 40,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل بارع في الكذب يغيّر هوياته باستمرار ويستخدم الاحتيال للخروج من أزماته؛ حب وصفقات وهروب تصنع مواقف غير متوقعة."
  },
  {
    "uid": "ca-archive-movie-2009-the-informant",
    "category": "game-night",
    "priority": 41,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "موظف في شركة غذائية يتعاون مع السلطات لكشف تلاعب تجاري بينما يخفي أمورًا كثيرة؛ روايته المتبدلة تحول التحقيق إلى كوميديا خداع."
  },
  {
    "uid": "ca-archive-movie-2002-confessions-of-a-dangerous-mind",
    "category": "game-night",
    "priority": 42,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مقدم برامج مسابقات يروي حياة موازية كعميل استخبارات؛ امتزاج التلفزيون بالتجسس يخلق لعبة بين الحقيقة والادعاء والهوية."
  },
  {
    "uid": "ca-archive-movie-2002-catch-me-if-you-can",
    "category": "game-night",
    "priority": 43,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شاب ينتحل مهنًا وهويات متعددة بينما يطارده محقق FBI؛ مطاردة ذهنية قائمة على الخداع وتبديل الأدوار والمراوغة."
  },
  {
    "uid": "ca-archive-movie-1996-fargo",
    "category": "game-night",
    "priority": 44,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "زوج مرتبك يدبر عملية اختطاف لابتزاز المال فتتعقد الأمور بسبب قراراته؛ تحقيق هادئ يقابل سلسلة أخطاء وكوميديا سوداء."
  },
  {
    "uid": "ca-archive-movie-2025-the-thursday-murder-club",
    "category": "game-night",
    "priority": 45,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أربعة متقاعدين يجتمعون لحل قضايا قديمة للتسلية، ثم يجدون أنفسهم أمام جريمة حقيقية؛ تعاون جماعي وأدلة متفرقة وتحقيق بروح مرحة."
  },
  {
    "uid": "ca-archive-movie-2006-lucky-number-slevin",
    "category": "game-night",
    "priority": 46,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يُخلط بينه وبين شخص آخر فيجد نفسه بين زعماء عصابات متنافسين؛ هوية خاطئة ومخططات متقاطعة ولعبة انتقام وخداع."
  },
  {
    "uid": "ca-archive-movie-1997-grosse-pointe-blank",
    "category": "game-night",
    "priority": 47,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "قاتل مأجور يعود إلى بلدته لحضور لقاء مدرسي فيما تلاحقه مهمة عمل؛ الماضي والحاضر يتداخلان في كوميديا جريمة ومواقف محرجة."
  },
  {
    "uid": "ca-archive-movie-1998-out-of-sight",
    "category": "game-night",
    "priority": 48,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "لص بنك يهرب من السجن ويقع في مواجهة مع محققة اتحادية؛ مطاردة يتداخل فيها الإعجاب والشك والخداع وتبدل المواقف."
  },
  {
    "uid": "ca-archive-movie-2018-andhadhun",
    "category": "game-night",
    "priority": 49,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عازف بيانو يجد نفسه داخل قضية قتل تتشابك فيها الأكاذيب وشهادات غير موثوقة؛ لغز متقلب وكوميديا سوداء وتضليل مستمر."
  },
  {
    "uid": "ca-archive-movie-2000-hera-pheri",
    "category": "game-night",
    "priority": 50,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاثة رجال يائسين يتلقون مكالمة خاطئة تقودهم إلى خطة فدية؛ ارتباك مالي وسوء فهم وتنافس بينهم يصنع فوضى كوميدية."
  },
  {
    "uid": "ca-archive-movie-2008-tropic-thunder",
    "category": "game-night",
    "priority": 51,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ممثلون يصورون فيلم حرب فيجدون أنفسهم داخل خطر حقيقي دون أن يدركوا الموقف أولًا؛ التباس التمثيل بالواقع يصنع فوضى جماعية."
  },
  {
    "uid": "ca-archive-movie-2024-bad-boys-ride-or-die",
    "category": "game-night",
    "priority": 52,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثنائي الشرطة يحاول كشف مؤامرة تحيط بزميلهما وتضعهما موضع اتهام؛ مطاردات وتحقيقات وخلافات معتادة بين الشريكين."
  },
  {
    "uid": "ca-archive-movie-2026-the-wrecking-crew",
    "category": "game-night",
    "priority": 53,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شقيقان غير متفاهمين، أحدهما شرطي موقوف والآخر جندي نخبة، يجتمعان بعد وفاة والدهما الغامضة؛ تحقيق عائلي ومؤامرة ومطاردات تختبر شراكتهما."
  },
  {
    "uid": "ca-archive-movie-2012-stand-up-guys",
    "category": "game-night",
    "priority": 54,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رفيقان قديمان من عالم الجريمة يلتقيان بعد سنوات من الانفصال؛ ليلة واحدة من القرارات والمطاردات والوفاء تختبر علاقتهما."
  },
  {
    "uid": "ca-archive-movie-2021-army-of-thieves",
    "category": "game-night",
    "priority": 55,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صانع خزائن موهوب ينضم إلى فريق لسرقة خزائن أوروبية شديدة التعقيد؛ ألغاز وأدوار محسوبة وروح مغامرة تشبه مراحل لعبة."
  },
  {
    "uid": "ca-archive-movie-2018-the-spy-who-dumped-me",
    "category": "game-night",
    "priority": 56,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صديقتان تتورطان في مؤامرة تجسس بعد اكتشاف أن الحبيب السابق عميل؛ كوميديا هوية خاطئة ومطاردات وفوضى"
  },
  {
    "uid": "ca-archive-movie-2019-stuber",
    "category": "game-night",
    "priority": 57,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "سائق Uber يُجبر على مرافقة شرطي في مطاردة قاتل؛ ثنائي غير متوافق ومواقف متصاعدة وكوميديا جريمة"
  },
  {
    "uid": "ca-archive-movie-2015-spy",
    "category": "game-night",
    "priority": 58,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "موظفة استخبارات تدخل مهمة ميدانية بعد انهيار الخطة؛ تبدلات هوية ومواقف تجسس كوميدية تتصاعد"
  },
  {
    "uid": "ca-archive-movie-2022-the-unbearable-weight-of-massive-talent",
    "category": "game-night",
    "priority": 59,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "زيارة تبدو عادية تتحول إلى تورط في مؤامرة بين معجب خطير وعميل CIA؛ كوميديا جريمة وثنائي غير متوقع"
  },
  {
    "uid": "ca-archive-movie-2019-knives-out",
    "category": "game-night",
    "priority": 60,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محقق خاص يستجوب عائلة كاتب ثري بعد وفاة غامضة في قصره؛ روايات متضاربة وأسرار شخصية ونبرة تجمع الغموض والسخرية."
  },
  {
    "uid": "ca-archive-movie-2016-the-nice-guys",
    "category": "game-night",
    "priority": 61,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محقق خاص ومحقق عنيف الطباع يتعاونان للبحث عن فتاة مفقودة في لوس أنجلوس؛ شراكة متنافرة ومؤامرة ومواقف جريمة ساخرة."
  },
  {
    "uid": "ca-archive-movie-2013-now-you-see-me",
    "category": "game-night",
    "priority": 62,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق من السحرة ينفذ عروضًا تتحول إلى سرقات محيرة فيما يلاحقهم المحققون؛ خدع مسرحية وألغاز ولعبة قط وفأر."
  },
  {
    "uid": "ca-archive-movie-2022-glass-onion-a-knives-out-mystery",
    "category": "game-night",
    "priority": 63,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أصدقاء تُدعى إلى جزيرة خاصة في عطلة غامضة ثم تقع جريمة؛ لعبة جماعية ومشتبهون وأسرار تتكشف في أجواء ساخرة."
  },
  {
    "uid": "ca-archive-movie-2019-ready-or-not",
    "category": "game-night",
    "priority": 64,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "لعبة اجتماعية بين عائلة تتحول إلى مطاردة فوضوية؛ أقرب الأمثلة لفكرة اللعبة التي تنقلب إلى خطر"
  },
  {
    "uid": "ca-archive-movie-2018-a-simple-favor",
    "category": "game-night",
    "priority": 65,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أمّان تتقاربان عبر المدرسة قبل أن يؤدي اختفاء إحداهما إلى بحث مليء بالأسرار؛ صداقة ملتبسة وخداع وكوميديا سوداء."
  },
  {
    "uid": "ca-archive-movie-2018-tag",
    "category": "game-night",
    "priority": 66,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أصدقاء تحول لعبة مطاردة إلى فوضى ومواقف كوميدية متصاعدة؛ تشابه مباشر في روح اللعب الجماعي"
  },
  {
    "uid": "ca-archive-movie-2022-bullet-train",
    "category": "game-night",
    "priority": 67,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة قتلة بأهداف متقاطعة داخل قطار واحد؛ هويات وأسرار وسوء تفاهم وفوضى جريمة كوميدية سريعة"
  },
  {
    "uid": "ca-archive-movie-2016-war-dogs",
    "category": "game-night",
    "priority": 68,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صديقان صغيران يدخلان سوق توريد السلاح بصفقة أكبر من خبرتهما؛ طموح سريع وقرارات مرتجلة ومخاطر تتصاعد مع كل اتفاق."
  },
  {
    "uid": "ca-archive-movie-2014-22-jump-street",
    "category": "game-night",
    "priority": 69,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "الثنائي يعود متخفيًا داخل جامعة لكشف شبكة مخدرات؛ تغيير البيئة يربك أسلوبهما المعتاد ويخلق أخطاء ومطاردات كوميدية."
  },
  {
    "uid": "ca-archive-movie-2019-the-gentlemen",
    "category": "game-night",
    "priority": 70,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مالك إمبراطورية مخدرات يحاول بيع نشاطه فتتحرك أطراف كثيرة حول الصفقة؛ مساومات وخيانات وخطط متقاطعة بنبرة جريمة ساخرة."
  },
  {
    "uid": "ca-archive-movie-2013-we-re-the-millers",
    "category": "game-night",
    "priority": 71,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مهرّب يجمع غرباء ليتظاهروا بأنهم عائلة خلال عملية تهريب؛ أدوار مزيفة ومواقف عائلية محرجة وسوء تفاهم يفسد الخطة."
  },
  {
    "uid": "ca-archive-movie-2021-red-notice",
    "category": "game-night",
    "priority": 72,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محقق من FBI يتعقب لص أعمال فنية ثم تتغير التحالفات مع دخول طرف ثالث؛ لعبة قط وفأر وخداع متبادل وخطط تتبدل باستمرار."
  },
  {
    "uid": "ca-archive-movie-2018-ocean-s-eight",
    "category": "game-night",
    "priority": 73,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "لصة محترفة تجمع فريقًا من النساء لتنفيذ سرقة خلال مناسبة مزدحمة؛ لكل واحدة مهمة محددة وتعتمد الخطة على التنكر والتوقيت."
  },
  {
    "uid": "ca-netflix-movie-2020-spenser-confidential",
    "category": "game-night",
    "priority": 74,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محقق سابق يعود إلى التحقيق في قضية فساد وقتل بمساعدة شريك غير متوقع؛ صدام الطباع ومطاردات وتحالفات مؤقتة تصنع كوميديا جريمة."
  },
  {
    "uid": "ca-netflix-movie-2019-murder-mystery",
    "category": "game-night",
    "priority": 75,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "زوجان في رحلة سياحية يجدان نفسيهما ضمن دائرة مشتبهين بعد جريمة على متن يخت؛ يحاولان كشف الحقيقة وسط روايات وخدع ومواقف ساخرة."
  },
  {
    "uid": "ca-archive-movie-2022-the-menu",
    "category": "game-night",
    "priority": 76,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة ضيوف في تجربة طعام مغلقة تتحول إلى لغز خطير؛ تجمع اجتماعي ومفاجآت سوداء وتصاعد غير متوقع"
  },
  {
    "uid": "ca-archive-movie-2008-pineapple-express",
    "category": "game-night",
    "priority": 77,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صديقان يشهدان جريمة فيتورطان مع عصابة ومطاردات؛ كوميديا جريمة قائمة على أخطاء تتصاعد وفوضى متلاحقة"
  },
  {
    "uid": "ca-archive-movie-2015-the-wedding-ringer",
    "category": "game-night",
    "priority": 78,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "خطة اجتماعية لخداع الجميع بشأن أصدقاء العريس تتحول إلى سلسلة مواقف فوضوية خلال مناسبة واحدة"
  },
  {
    "uid": "ca-archive-movie-2016-nerve",
    "category": "game-night",
    "priority": 79,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "لعبة تحديات جماعية عبر الإنترنت تتصاعد من جرأة بسيطة إلى مخاطر حقيقية وتلاعب بهوية اللاعبين"
  },
  {
    "uid": "ca-archive-movie-2016-the-brothers-grimsby",
    "category": "game-night",
    "priority": 80,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أخوان غير متوافقين يتورطان في مؤامرة تجسس ومطاردات دولية؛ كوميديا جريمة ومواقف عبثية متصاعدة"
  },
  {
    "uid": "ca-archive-movie-2013-american-hustle",
    "category": "game-night",
    "priority": 81,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محتالان يتورطان مع عميل FBI في عملية خداع واسعة؛ تنقلب الخطط والتحالفات مع سلسلة من الخدع والازدواجية"
  },
  {
    "uid": "ca-archive-movie-2017-the-hitman-s-bodyguard",
    "category": "game-night",
    "priority": 82,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "حارس شخصي مضطر لحماية قاتل محترف؛ ثنائي متنافر وسط مطاردة وجريمة ومواقف كوميدية تتصاعد خلال مهمة واحدة"
  },
  {
    "uid": "ca-archive-movie-2017-happy-death-day",
    "category": "game-night",
    "priority": 83,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "طالبة تُقتل في يوم عيد ميلادها وتعيد اليوم نفسه؛ تحاول كشف هوية القاتل وسط لغز متكرر وكوميديا سوداء"
  },
  {
    "uid": "ca-archive-movie-2008-get-smart",
    "category": "game-night",
    "priority": 84,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عميل غير متمرس وشريكة محترفة يحاولان إحباط منظمة تجسس؛ هويات متبدلة وخطط تفشل ومواقف كوميدية متتابعة"
  },
  {
    "uid": "ca-archive-movie-2016-central-intelligence",
    "category": "game-night",
    "priority": 85,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صديقان قديمان يُسحبان إلى عملية استخباراتية بعد عودة أحدهما بهوية جديدة؛ سوء فهم ومطاردات ومؤامرة كوميدية"
  },
  {
    "uid": "ca-archive-movie-2024-ricky-stanicky",
    "category": "game-night",
    "priority": 86,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاثة أصدقاء يخترعون شخصًا وهميًا لتغطية مقلب قديم؛ تستمر الكذبة سنوات ثم تنهار في مناسبة اجتماعية وتتحول إلى فوضى"
  },
  {
    "uid": "ca-archive-movie-2004-starsky-hutch",
    "category": "game-night",
    "priority": 87,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شرطيان متباينا الطباع يعملان معًا متخفيين لكشف شبكة مخدرات؛ شراكة مضطربة ومخبرون وخطط مرتجلة ومواقف كوميدية."
  },
  {
    "uid": "ca-archive-movie-2020-palm-springs",
    "category": "game-night",
    "priority": 88,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "وصيفة شرف وضيف زفاف يعلقان في اليوم نفسه؛ سر مشترك ولعبة متكررة ومواقف اجتماعية تتحول إلى فوضى كوميدية"
  },
  {
    "uid": "ca-archive-movie-2015-the-man-from-u-n-c-l-e",
    "category": "game-night",
    "priority": 89,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عميلان من دولتين متنافستين وشريكة ثالثة يدخلون مهمة سرية؛ خطط وخداع وتبديل ولاءات وكوميديا تجسس"
  },
  {
    "uid": "ca-archive-movie-2007-ocean-s-thirteen",
    "category": "game-night",
    "priority": 90,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق أصدقاء ينفذ خطة سرقة معقدة داخل فندق وكازينو؛ تنكر وتوقيت وأدوار مزدوجة ومفاجآت متتابعة"
  },
  {
    "uid": "ca-archive-movie-2010-the-a-team",
    "category": "game-night",
    "priority": 91,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق سابق يُتهم بجريمة لم يرتكبها ويخطط لإثبات براءته عبر عمليات خداع وتنكر ومهمات تنقلب إلى فوضى"
  },
  {
    "uid": "ca-archive-movie-2015-focus",
    "category": "game-night",
    "priority": 92,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محتال محترف وشريكته يدخلان لعبة خداع وسرقة تقوم على قراءة الناس والتضليل وتبديل الخطط والانقلابات"
  },
  {
    "uid": "ca-archive-movie-2004-ocean-s-twelve",
    "category": "game-night",
    "priority": 93,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق لصوص يعود في عملية سرقة جديدة بعد انكشاف هوياتهم؛ تحديات متبادلة وخدع وخطط متشابكة بين عدة أطراف"
  },
  {
    "uid": "ca-archive-movie-2011-the-change-up",
    "category": "game-night",
    "priority": 94,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صديقان يستيقظان بعد ليلة سكر في جسدي بعضهما؛ هويات متبدلة ومحاولات لإصلاح الأخطاء قبل أن تتفاقم الفوضى"
  },
  {
    "uid": "ca-archive-movie-2009-sherlock-holmes",
    "category": "game-night",
    "priority": 95,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "هولمز وواتسون يجمعان الأدلة لمواجهة خصم يستخدم الخدع والغموض؛ شراكة قائمة على الاستنتاج والمناوشات ومطاردات سريعة."
  },
  {
    "uid": "ca-archive-movie-2025-bugonia",
    "category": "game-night",
    "priority": 96,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجلان يختطفان مديرة شركة بسبب مؤامرة يعتقدان أنها حقيقة؛ تحقيقات متبادلة وسوء فهم وفوضى سوداء"
  },
  {
    "uid": "ca-archive-movie-2026-the-sheep-detectives",
    "category": "game-night",
    "priority": 97,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أغنام تحاول حل جريمة قتل راعيها؛ لغز جماعي كوميدي وتحقيق قائم على clues وتضارب الاستنتاجات"
  },
  {
    "uid": "ca-archive-movie-2020-bad-boys-for-life",
    "category": "game-night",
    "priority": 98,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثنائي شرطة يعود للتحقيق في مؤامرة جريمة؛ أسرار وهوية مخفية ومطاردات وخلافات كوميدية بين شريكين"
  },
  {
    "uid": "ca-archive-movie-2026-ready-or-not-2-here-i-come",
    "category": "game-night",
    "priority": 99,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "لعبة بقاء عائلية تتحول إلى مطاردة وجريمة؛ تكملة مباشرة لفكرة اللعبة القاتلة والفوضى الكوميدية"
  },
  {
    "uid": "ca-archive-movie-2020-i-care-a-lot",
    "category": "game-night",
    "priority": 100,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محتالة تدير خطة استغلال منظمة تصطدم بعائلة خطيرة؛ خداع متبادل وخطط تنقلب ومفاجآت جريمة سوداء"
  },
  {
    "uid": "ca-archive-movie-2019-parasite",
    "category": "game-night",
    "priority": 101,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أسرة محدودة الدخل تتسلل للعمل لدى أسرة ثرية بهويات مختلفة؛ خطط متداخلة وسوء تقدير يحوّلان الموقف إلى كوميديا سوداء متوترة."
  },
  {
    "uid": "ca-archive-movie-2014-the-grand-budapest-hotel",
    "category": "game-night",
    "priority": 102,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "موظف فندق وصديقه يتورطان في قضية لوحة ثمينة وميراث؛ مطاردة عبثية وشخصيات متشابكة وخطط تتغير باستمرار."
  },
  {
    "uid": "ca-archive-movie-2016-zootopia",
    "category": "game-night",
    "priority": 103,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محققة أرنب تتعاون مع ثعلب محتال لكشف قضية اختفاء؛ ثنائي متضاد وتحقيق مليء بالخدع والمواقف الكوميدية."
  },
  {
    "uid": "ca-popularity-movie-2000-nine-queens-community",
    "category": "game-night",
    "priority": 104,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محتالان يتعاونان لبيع طوابع نادرة في صفقة معقدة؛ لعبة خداع متبادلة وخطط تتغير مع كل معلومة."
  },
  {
    "uid": "ca-archive-movie-2004-shaun-of-the-dead",
    "category": "game-night",
    "priority": 105,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أصدقاء يحاولون النجاة من تفشٍّ غامض أثناء لمّ شملهم؛ خطة مرتجلة وفوضى جماعية تمزج الرعب بالكوميديا."
  },
  {
    "uid": "ca-archive-movie-1997-the-game",
    "category": "game-night",
    "priority": 106,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل ثري يدخل تجربة غامضة تختلط فيها قواعد اللعبة بالواقع؛ خدع متلاحقة وشك متصاعد يجعلان كل خطوة موضع تساؤل."
  },
  {
    "uid": "ca-archive-movie-2018-deadpool-2",
    "category": "game-night",
    "priority": 107,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مرتزق يجمع فريقًا غير تقليدي لحماية شاب غامض؛ شخصيات متنافرة وخطة مرتجلة وكوميديا حركة فوضوية."
  },
  {
    "uid": "ca-archive-movie-2006-inside-man",
    "category": "game-night",
    "priority": 108,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محقق يواجه عملية سطو مصرفي محكمة التفاصيل؛ لعبة ذكاء بين الطرفين وأسرار تتكشف دون وضوح النوايا."
  },
  {
    "uid": "ca-archive-movie-2014-what-we-do-in-the-shadows",
    "category": "game-night",
    "priority": 109,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة مصاصي دماء تتشارك السكن وتتعامل مع تفاصيل الحياة اليومية؛ كوميديا جماعية من تصادم الشخصيات والمواقف العبثية."
  },
  {
    "uid": "ca-archive-movie-2018-the-favourite",
    "category": "game-night",
    "priority": 110,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صراع نفوذ داخل القصر بين الملكة ومقربتيها؛ تحالفات متبدلة ومناورات وخداع بنبرة كوميدية سوداء."
  },
  {
    "uid": "ca-archive-movie-2011-sherlock-holmes-a-game-of-shadows",
    "category": "game-night",
    "priority": 111,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "هولمز وواتسون يلاحقان مؤامرة واسعة عبر ألغاز وخدع؛ شراكة متنافرة وتحقيق سريع مليء بالمفاجآت."
  },
  {
    "uid": "ca-archive-movie-1999-galaxy-quest",
    "category": "game-night",
    "priority": 112,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "طاقم مسلسل خيال علمي يجد نفسه في مهمة فضائية حقيقية؛ فريق غير مستعد وقواعد جديدة ومواقف كوميدية متصاعدة."
  },
  {
    "uid": "ca-archive-movie-1997-men-in-black",
    "category": "game-night",
    "priority": 113,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عميل جديد ينضم إلى محقق فضائي لمواجهة تهديدات متخفية بين البشر؛ هويات سرية وشراكة ساخرة ومطاردات."
  },
  {
    "uid": "ca-archive-movie-2003-identity",
    "category": "game-night",
    "priority": 114,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مسافرون يجدون أنفسهم عالقين في فندق مع جرائم غامضة؛ دائرة مشتبهين وأسرار متداخلة ولغز مغلق."
  },
  {
    "uid": "ca-archive-movie-2025-wake-up-dead-man-a-knives-out-mystery",
    "category": "game-night",
    "priority": 115,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محقق شهير يتعاون مع قس شاب لكشف جريمة مستحيلة داخل كنيسة صغيرة؛ مجموعة مشتبهين وتحقيق قائم على الأسرار والتضليل."
  },
  {
    "uid": "ca-archive-movie-2011-the-adventures-of-tintin",
    "category": "game-night",
    "priority": 116,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صحفي شاب يجمع فريقًا لتعقب سر مخفي وراء خريطة قديمة؛ ألغاز ومطاردات وخطة تتعقد في مغامرة مرحة."
  },
  {
    "uid": "ca-archive-movie-2010-the-next-three-days",
    "category": "game-night",
    "priority": 117,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل عادي يخطط لإنقاذ زوجته من السجن رغم افتقاره للخبرة؛ التحضير الدقيق والقرارات تحت الضغط يحولان المهمة إلى سباق متوتر."
  },
  {
    "uid": "ca-archive-movie-2017-the-death-of-stalin",
    "category": "game-night",
    "priority": 118,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "وفاة مفاجئة تشعل صراعًا ساخرًا على السلطة بين قادة متنافسين؛ تحالفات مؤقتة ومناورات وسوء تقدير متكرر."
  },
  {
    "uid": "ca-archive-movie-2023-dungeons-dragons-honor-among-thieves",
    "category": "game-night",
    "priority": 119,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة مغامرين غير متجانسة تنفذ مهمة لاستعادة شيء ثمين؛ فريق مرتجل وخطط تتعثر ومغامرة بروح كوميدية."
  },
  {
    "uid": "ca-archive-movie-2017-american-made",
    "category": "game-night",
    "priority": 120,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "طيار مدني يدخل عالم التهريب والعمليات السرية؛ صفقات متشابكة وقرارات مرتجلة ومخاطر تتصاعد بنبرة ساخرة."
  },
  {
    "uid": "ca-archive-movie-2008-the-bank-job",
    "category": "game-night",
    "priority": 121,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة تنفذ سرقة بنك فتتقاطع خطتها مع أسرار أطراف متعددة؛ توزيع أدوار وخداع ومفاجآت تغيّر مسار العملية."
  },
  {
    "uid": "ca-archive-movie-1999-election",
    "category": "game-night",
    "priority": 122,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مدرس وطالبة يدخلان منافسة انتخابية مدرسية تتحول إلى صراع شخصي؛ حيل صغيرة ومناورات ومواقف كوميدية لاذعة."
  },
  {
    "uid": "ca-archive-movie-2001-gosford-park",
    "category": "game-night",
    "priority": 123,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "جريمة تقع أثناء تجمع داخل قصر يضم ضيوفًا وخدمًا؛ دائرة مشتبهين واسعة وأسرار متقاطعة وتحقيق ساخر."
  },
  {
    "uid": "ca-archive-movie-2010-four-lions",
    "category": "game-night",
    "priority": 124,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أصدقاء تحاول تنفيذ مخطط خطير رغم ارتباكها؛ قرارات سيئة وتنسيق فوضوي وكوميديا سوداء."
  },
  {
    "uid": "ca-archive-movie-2022-the-outfit",
    "category": "game-night",
    "priority": 125,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "خياط هادئ يجد نفسه وسط عصابات متصارعة داخل متجره؛ مكان محدود وأسرار متبادلة ولعبة شك وذكاء."
  },
  {
    "uid": "ca-archive-movie-1995-jumanji",
    "category": "game-night",
    "priority": 126,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أطفال يكتشفون لعبة لوحية تحوّل اللعب إلى مغامرة واقعية؛ قواعد غير متوقعة وتعاون جماعي وفوضى تتزايد."
  },
  {
    "uid": "ca-archive-movie-2013-coherence",
    "category": "game-night",
    "priority": 127,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أصدقاء يجتمعون على العشاء في ليلة تحدث خلالها ظواهر غريبة؛ شكوك متبادلة وأسئلة تتراكم داخل مجموعة واحدة."
  },
  {
    "uid": "ca-archive-movie-2018-bad-times-at-the-el-royale",
    "category": "game-night",
    "priority": 128,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "غرباء يصلون إلى فندق معزول ولكل منهم ما يخفيه؛ أسرار متقاطعة وشخصيات مشبوهة ولغز يتكشف تدريجيًا."
  },
  {
    "uid": "ca-archive-movie-1997-wag-the-dog",
    "category": "game-night",
    "priority": 129,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مستشارون يصنعون أزمة إعلامية لصرف الانتباه عن فضيحة؛ خداع منظم وتمثيل متواصل وكوميديا سياسية ساخرة."
  },
  {
    "uid": "ca-archive-movie-2010-red",
    "category": "game-night",
    "priority": 130,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عميل متقاعد يعيد جمع زملائه بعد استهدافهم؛ فريق غير تقليدي ومؤامرة سرية ومطاردات بروح كوميدية."
  },
  {
    "uid": "ca-archive-movie-2003-bad-santa",
    "category": "game-night",
    "priority": 131,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "لص يتخفى في زي سانتا لتنفيذ سرقة متجر خلال موسم الأعياد؛ هوية مزيفة وخطة تعتمد على الخداع وشخصية فوضوية تقلب الحسابات."
  },
  {
    "uid": "ca-archive-movie-2018-american-animals",
    "category": "game-night",
    "priority": 132,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "طلاب يخططون لسرقة مخطوطات نادرة مستلهمين أفلام الجريمة؛ خطة هاوية تتغير مع الشك والضغط وتعدد وجهات النظر."
  },
  {
    "uid": "ca-archive-movie-2017-jumanji-welcome-to-the-jungle",
    "category": "game-night",
    "priority": 133,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أربعة مراهقين يدخلون لعبة فيديو بأجساد وشخصيات مختلفة؛ تحديات جماعية وقواعد متبدلة وفوضى كوميدية."
  },
  {
    "uid": "ca-archive-movie-2004-national-treasure",
    "category": "game-night",
    "priority": 134,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "باحث عن الكنوز يتبع شفرات تاريخية تقوده إلى سر مخفي؛ ألغاز ومطاردات وفريق يعمل تحت ضغط الوقت."
  },
  {
    "uid": "ca-archive-movie-2013-the-world-s-end",
    "category": "game-night",
    "priority": 135,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أصدقاء قدامى يجتمعون لإكمال جولة حانات توقفت منذ سنوات؛ لقاء عادي يتحول إلى مغامرة غريبة وفوضى جماعية."
  },
  {
    "uid": "ca-archive-movie-1999-the-thomas-crown-affair",
    "category": "game-night",
    "priority": 136,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محقق تأمين يطارد رجل أعمال مشتبهًا بسرقة لوحة فنية؛ لعبة قط وفأر وخداع متبادل وتبدل مستمر للأدوار."
  },
  {
    "uid": "ca-archive-movie-1995-get-shorty",
    "category": "game-night",
    "priority": 137,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل من عالم الجريمة يدخل صناعة السينما ويحاول فرض طريقته؛ مصالح متضاربة وخطط مرتجلة وكوميديا جريمة."
  },
  {
    "uid": "ca-archive-movie-2022-the-bad-guys",
    "category": "game-night",
    "priority": 138,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق لصوص محترفين يحاول تنفيذ عملية كبيرة وسط محاولات لتغيير صورته؛ حيل جماعية وأدوار مزدوجة ومواقف ساخرة."
  },
  {
    "uid": "ca-archive-movie-2017-i-don-t-feel-at-home-in-this-world-anymore",
    "category": "game-night",
    "priority": 139,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "امرأة وجارها يبدآن البحث عن ممتلكات مسروقة فيتورطان مع مجرمين؛ ثنائي غير متمرس وفوضى جريمة سوداء."
  },
  {
    "uid": "ca-archive-movie-2007-the-lookout",
    "category": "game-night",
    "priority": 140,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "موظف بنك ينجذب إلى مجموعة تخطط لسرقة؛ استغلال الثقة وخطة تتطلب دقة وضغط يتصاعد على شخص عادي."
  },
  {
    "uid": "ca-archive-movie-2012-men-in-black-3",
    "category": "game-night",
    "priority": 141,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عميل يسافر عبر الزمن لإنقاذ شريكه ومواجهة تهديد سري؛ مهمة غير مألوفة وشراكة ساخرة وخطط تتبدل."
  },
  {
    "uid": "ca-archive-movie-1995-bad-boys",
    "category": "game-night",
    "priority": 142,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شرطيان مختلفان يحققان في قضية مخدرات معقدة؛ شراكة متنافرة ومطاردات وسوء تفاهم بروح كوميدية."
  },
  {
    "uid": "ca-archive-movie-2024-the-fall-guy",
    "category": "game-night",
    "priority": 143,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "بديل ممثل يبحث عن نجم سينمائي مفقود ويصطدم بمؤامرة؛ تحقيق ومطاردات ومواقف ساخرة خلف كواليس التصوير."
  },
  {
    "uid": "ca-archive-movie-1998-the-mask-of-zorro",
    "category": "game-night",
    "priority": 144,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مقاتل مقنّع يدرّب حليفًا شابًا لمواجهة حاكم فاسد؛ ثنائي غير متوقع وخطة تنكر ومغامرة مليئة بالمناورات."
  },
  {
    "uid": "ca-archive-movie-2001-the-score",
    "category": "game-night",
    "priority": 145,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "لص محترف يوافق على عملية سرقة أخيرة مع فريق متعدد المصالح؛ تخطيط دقيق وثقة متبادلة يصعب ضمانها."
  },
  {
    "uid": "ca-netflix-movie-2022-enola-holmes-2",
    "category": "game-night",
    "priority": 146,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محققة شابة تتولى قضية اختفاء تقودها إلى شبكة أكبر؛ تنكر وتتبع أدلة وشخصيات تخفي أكثر مما تظهر."
  },
  {
    "uid": "ca-archive-movie-1996-the-long-kiss-goodnight",
    "category": "game-night",
    "priority": 147,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "امرأة فاقدة الذاكرة تكتشف ماضيًا سريًا يجرّها إلى مؤامرة؛ هوية خفية وتحالف غير متوقع ومطاردات."
  },
  {
    "uid": "ca-archive-movie-2012-project-x",
    "category": "game-night",
    "priority": 148,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "حفلة منزلية يقيمها مراهقون تخرج سريعًا عن السيطرة؛ مجموعة كبيرة وقرارات متسرعة وفوضى تتصاعد خلال ليلة واحدة."
  },
  {
    "uid": "ca-archive-movie-2020-enola-holmes",
    "category": "game-night",
    "priority": 149,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فتاة ذكية تتبع أدلة اختفاء والدتها وتدخل عالم التحقيقات؛ تنكر وشفرات وشخصيات تخفي نواياها تجعل كل خطوة لغزًا جديدًا."
  },
  {
    "uid": "ca-archive-movie-2013-2-guns",
    "category": "game-night",
    "priority": 150,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجلان يعملان سرًا لجهتين مختلفتين ويكتشفان أنهما خُدعا؛ هويات مزدوجة وشراكة اضطرارية ومطاردات."
  },
  {
    "uid": "ca-archive-movie-1999-analyze-this",
    "category": "game-night",
    "priority": 151,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "زعيم عصابة يلجأ إلى طبيب نفسي للتعامل مع أزماته؛ ثنائي غير متوافق ومواقف محرجة تمزج الجريمة بالكوميديا."
  },
  {
    "uid": "ca-archive-movie-2000-the-replacements",
    "category": "game-night",
    "priority": 152,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "لاعبون احتياطيون يشكلون فريقًا لإنقاذ موسم رياضي؛ شخصيات غير متجانسة وتعاون مرتجل وروح كوميدية جماعية."
  },
  {
    "uid": "ca-archive-movie-2019-the-good-liar",
    "category": "game-night",
    "priority": 153,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محتال محترف يقترب من أرملة ثرية بهدف الخداع؛ لعبة ثقة ومعلومات ناقصة وتبدل مستمر في ميزان السيطرة."
  },
  {
    "uid": "ca-archive-movie-2013-this-is-the-end",
    "category": "game-night",
    "priority": 154,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أصدقاء تواجه نهاية العالم أثناء تجمعهم في منزل؛ خلافات شخصية وتعاون اضطراري وفوضى كوميدية."
  },
  {
    "uid": "ca-archive-movie-2019-jumanji-the-next-level",
    "category": "game-night",
    "priority": 155,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "الأصدقاء يعودون إلى اللعبة لكن الأدوار والقواعد تتغير؛ فريق يحاول التكيف مع مفاجآت ومهام غير متوقعة."
  },
  {
    "uid": "ca-archive-movie-2003-bad-boys-ii",
    "category": "game-night",
    "priority": 156,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثنائي شرطة يلاحق شبكة تهريب مخدرات وسط خلافاتهما المعتادة؛ تحقيق سريع ومطاردات وكوميديا شراكة."
  },
  {
    "uid": "ca-archive-movie-2010-machete",
    "category": "game-night",
    "priority": 157,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عميل سابق يُستدرج إلى مهمة سياسية ثم يكتشف شبكة خداع؛ هويات متخفية وانتقام ومطاردات بطابع ساخر."
  },
  {
    "uid": "ca-archive-movie-2013-red-2",
    "category": "game-night",
    "priority": 158,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق من العملاء المتقاعدين يعود لمهمة دولية معقدة؛ هويات سرية وتحالفات متبدلة ومطاردات كوميدية."
  },
  {
    "uid": "ca-archive-movie-1998-lethal-weapon-4",
    "category": "game-night",
    "priority": 159,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شرطيان مختلفان يواجهان شبكة جريمة جديدة مع شريك ثالث؛ احتكاك مستمر ومطاردات ومواقف كوميدية."
  },
  {
    "uid": "ca-archive-movie-2020-the-hunt",
    "category": "game-night",
    "priority": 160,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "غرباء يجدون أنفسهم داخل لعبة مطاردة لا يعرفون قواعدها؛ لعبة خطرة وتحالفات مؤقتة وسخرية من صراعات المجتمع."
  },
  {
    "uid": "ca-archive-movie-2003-the-rundown",
    "category": "game-night",
    "priority": 161,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صياد جوائز يُرسل لإعادة شاب من منطقة خطرة؛ ثنائي متنافر ومهمة تتحول إلى سلسلة مواجهات ومفارقات."
  },
  {
    "uid": "ca-archive-movie-2000-shanghai-noon",
    "category": "game-night",
    "priority": 162,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "حارس صيني يتعاون مع خارج عن القانون لإنقاذ أميرة؛ شراكة غير متوقعة ومطاردات وكوميديا مغامرات."
  },
  {
    "uid": "ca-archive-movie-2013-last-vegas",
    "category": "game-night",
    "priority": 163,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أصدقاء مسنون يجتمعون للاحتفال بزفاف في لاس فيغاس؛ اختلاف طباعهم يصنع مواقف جماعية وفوضى مرحة."
  },
  {
    "uid": "ca-archive-movie-2017-going-in-style",
    "category": "game-night",
    "priority": 164,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاثة أصدقاء متقاعدون يقررون سرقة بنك بعد ضياع مدخراتهم؛ خطة غير احترافية وتحالف مرتجل ومواقف كوميدية."
  },
  {
    "uid": "ca-archive-movie-2005-mr-mrs-smith",
    "category": "game-night",
    "priority": 165,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "زوجان يكتشفان أن لكل منهما حياة سرية كقاتل محترف؛ هويات مزدوجة وخداع متبادل ومطاردات كوميدية."
  },
  {
    "uid": "ca-archive-movie-2014-the-interview",
    "category": "game-night",
    "priority": 166,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مقدم برنامج ومنتجه يحصلان على مهمة صحفية شديدة الخطورة؛ تنكر وارتباك وخطط لا تسير كما توقعا."
  },
  {
    "uid": "ca-archive-movie-2012-the-dictator",
    "category": "game-night",
    "priority": 167,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "حاكم استبدادي يجد نفسه بعيدًا عن عالمه المعتاد في نيويورك؛ مواقف سياسية عبثية وسوء فهم وكوميديا ساخرة."
  },
  {
    "uid": "ca-archive-movie-2017-murder-on-the-orient-express",
    "category": "game-night",
    "priority": 168,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "جريمة تقع داخل قطار فاخر يحمل مجموعة ركاب؛ دائرة مغلقة من المشتبهين وتحقيق يكشف تضارب الروايات."
  },
  {
    "uid": "ca-archive-movie-2007-national-treasure-book-of-secrets",
    "category": "game-night",
    "priority": 169,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "باحث عن الكنوز يتبع أدلة تاريخية جديدة لإثبات حقيقة غامضة؛ شفرات ومطاردات وفريق في سباق مع الوقت."
  },
  {
    "uid": "ca-archive-movie-2023-a-haunting-in-venice",
    "category": "game-night",
    "priority": 170,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محقق يشارك في جلسة تحضير أرواح تتحول إلى قضية قتل؛ تجمع مغلق وشهادات متضاربة وغموض يتصاعد."
  },
  {
    "uid": "ca-archive-movie-2024-abigail",
    "category": "game-night",
    "priority": 171,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة خاطفين تحتجز فتاة في قصر معزول ولا تسير خطتهم كما توقعوا؛ شك متبادل ورعب ممزوج بفوضى سوداء."
  },
  {
    "uid": "ca-archive-movie-2009-the-international",
    "category": "game-night",
    "priority": 172,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محقق من الإنتربول ومدعية عامة يتتبعان بنكًا متورطًا في شبكة دولية؛ تحقيق متعدد الأطراف وأدلة متفرقة ومطاردات لكشف المؤامرة."
  },
  {
    "uid": "ca-archive-movie-2009-a-perfect-getaway",
    "category": "game-night",
    "priority": 173,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "زوجان في رحلة استجمام يلتقيان بمسافرين تثير تصرفاتهم الشك؛ ثقة متزعزعة ومجموعة صغيرة ولغز مستمر."
  },
  {
    "uid": "ca-archive-movie-2023-totally-killer",
    "category": "game-night",
    "priority": 174,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مراهقة تعود إلى الماضي لمحاولة حل سلسلة جرائم؛ لغز هوية قاتل ومواقف رعب كوميدية وتحديات غير متوقعة."
  },
  {
    "uid": "ca-archive-movie-2015-the-final-girls",
    "category": "game-night",
    "priority": 175,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أصدقاء تجد نفسها داخل عالم فيلم رعب قديم؛ قواعد سينمائية تتحول إلى واقع ومواقف جماعية ساخرة."
  },
  {
    "uid": "ca-archive-movie-2016-now-you-see-me-2",
    "category": "game-night",
    "priority": 176,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق من المخادعين يعود لعملية تعتمد على عروض وخدع معقدة؛ تنكر وأدوار مزدوجة ومفاجآت متلاحقة."
  },
  {
    "uid": "ca-archive-movie-2019-escape-room",
    "category": "game-night",
    "priority": 177,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "غرباء يُدعون إلى غرف ألغاز تبدو كتحدٍّ ترفيهي؛ قواعد لعبة تتحول إلى خطر حقيقي وتفرض تعاونًا وشكًا."
  },
  {
    "uid": "ca-archive-movie-2010-from-paris-with-love",
    "category": "game-night",
    "priority": 178,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "موظف استخبارات يرافق عميلًا ميدانيًا غير تقليدي في مهمة سرية؛ ثنائي متنافر وخطط مرتجلة ومطاردات."
  },
  {
    "uid": "ca-netflix-movie-2017-the-babysitter",
    "category": "game-night",
    "priority": 179,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صبي يكتشف سرًا خطيرًا يحيط بمربيته وأصدقائها خلال ليلة واحدة؛ المنزل يتحول إلى مساحة مطاردة ورعب كوميدي مع قواعد غير متوقعة."
  },
  {
    "uid": "ca-archive-movie-2015-the-night-before",
    "category": "game-night",
    "priority": 180,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاثة أصدقاء يحاولون قضاء ليلة عيد الميلاد الأخيرة بتقاليدهم المعتادة؛ مغامرة ليلية ومواقف اجتماعية فوضوية."
  },
  {
    "uid": "ca-netflix-movie-2024-beverly-hills-cop-axel-f",
    "category": "game-night",
    "priority": 181,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محقق ديترويت يعود إلى بيفرلي هيلز بعد تورط ابنته في قضية خطيرة؛ شراكات جديدة وتحقيق ومطاردات بروح ساخرة."
  },
  {
    "uid": "ca-archive-movie-2020-freaky",
    "category": "game-night",
    "priority": 182,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "طالبة ومجرم خطير يتبادلان الجسد في ظروف غريبة؛ ارتباك الهوية ومواقف مطاردة تجمع الرعب بالكوميديا."
  },
  {
    "uid": "ca-archive-movie-2010-knight-and-day",
    "category": "game-night",
    "priority": 183,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "امرأة عادية تتورط في رحلة مع عميل سري يصعب الوثوق به؛ هويات ملتبسة ومطاردات وشراكة غير متوقعة."
  },
  {
    "uid": "ca-archive-movie-2003-johnny-english",
    "category": "game-night",
    "priority": 184,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "موظف استخبارات غير تقليدي يتولى مهمة لإحباط مؤامرة؛ تنكر وخطط تتعثر وكوميديا قائمة على سوء التقدير."
  },
  {
    "uid": "ca-archive-movie-2016-hail-caesar",
    "category": "game-night",
    "priority": 185,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مسؤول داخل استوديو هوليوود يحاول حل اختفاء نجم أثناء التصوير؛ شخصيات كثيرة وخيوط متداخلة وفوضى خلف الكواليس."
  },
  {
    "uid": "ca-archive-movie-2011-johnny-english-reborn",
    "category": "game-night",
    "priority": 186,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "جاسوس بريطاني يعود للعمل لإحباط مؤامرة تستهدف شخصية سياسية؛ تنكر وأجهزة سرية وأخطاء غير محسوبة تربك المهمة."
  },
  {
    "uid": "ca-archive-movie-2025-the-naked-gun",
    "category": "game-night",
    "priority": 187,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "المحقق فرانك دريبن الابن يتولى قضية لإنقاذ الشرطة والمدينة؛ تحقيق بوليسي مليء بالمفارقات والسخرية والمطاردات."
  },
  {
    "uid": "ca-archive-movie-1999-entrapment",
    "category": "game-night",
    "priority": 188,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محققة تأمين تحاول الإيقاع بلص محترف ثم تدخل معه في خطة سرقة؛ خداع متبادل ولعبة ثقة وتبدل للأدوار."
  },
  {
    "uid": "ca-archive-movie-2013-the-family",
    "category": "game-night",
    "priority": 189,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عائلة من عالم الجريمة تحاول بدء حياة هادئة تحت هوية جديدة؛ أسرار قديمة وسلوكيات تكشفهم ومواقف كوميدية."
  },
  {
    "uid": "ca-archive-movie-2005-zathura-a-space-adventure",
    "category": "game-night",
    "priority": 190,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شقيقان يبدآن لعبة فضائية فتتحول تحدياتها إلى واقع؛ قواعد غير متوقعة وتعاون اضطراري وفوضى مغامرات."
  },
  {
    "uid": "ca-archive-movie-2023-operation-fortune-ruse-de-guerre",
    "category": "game-night",
    "priority": 191,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق استخبارات يجمع عميلًا وممثلًا مشهورًا لتنفيذ عملية سرية ضد وسيط أسلحة؛ تنكر وخداع وتبديل أدوار ضمن خطة غير تقليدية."
  },
  {
    "uid": "ca-archive-movie-2023-the-family-plan",
    "category": "game-night",
    "priority": 192,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أب يبدو عاديًا يضطر إلى حماية أسرته خلال رحلة بعد ظهور ماضيه السري؛ هوية مزدوجة ومطاردات وكوميديا عائلية."
  },
  {
    "uid": "ca-archive-movie-2014-the-voices",
    "category": "game-night",
    "priority": 193,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل هادئ تتداخل لديه الحياة اليومية مع تصورات غير مألوفة؛ كوميديا سوداء وجريمة وسوء تقدير يتصاعد تدريجيًا."
  },
  {
    "uid": "ca-archive-movie-2014-the-loft",
    "category": "game-night",
    "priority": 194,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "خمسة أصدقاء يتشاركون شقة سرية ثم يجدون أنفسهم أمام جريمة؛ دائرة مغلقة وشك متبادل وأسرار شخصية."
  },
  {
    "uid": "ca-archive-movie-2015-scouts-guide-to-the-zombie-apocalypse",
    "category": "game-night",
    "priority": 195,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاثة كشافة يواجهون تفشي زومبي خلال رحلة تخييم؛ فريق غير مستعد وخطة نجاة مليئة بالمواقف العبثية."
  },
  {
    "uid": "ca-archive-movie-1998-very-bad-things",
    "category": "game-night",
    "priority": 196,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "حفلة عزوبية تنقلب إلى أزمة يحاول أصحابها إخفاءها؛ قرار متهور يجر سلسلة أخطاء وكوميديا جريمة سوداء."
  },
  {
    "uid": "ca-archive-movie-2002-men-in-black-ii",
    "category": "game-night",
    "priority": 197,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عميل فضائي يحاول إعادة شريكه لمواجهة تهديد متخفٍ؛ هوية سرية وشراكة ساخرة ومطاردات خيال علمي."
  },
  {
    "uid": "ca-archive-movie-2009-the-men-who-stare-at-goats",
    "category": "game-night",
    "priority": 198,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صحفي يتتبع وحدة عسكرية تدّعي امتلاك قدرات غير مألوفة؛ مهمة سرية وشخصيات غريبة وسخرية من عالم التجسس."
  },
  {
    "uid": "ca-archive-movie-2014-ride-along",
    "category": "game-night",
    "priority": 199,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "حارس أمن يرافق شقيق خطيبته الشرطي في جولة ميدانية؛ ثنائي غير متوافق ومطاردات ومواقف كوميدية."
  },
  {
    "uid": "ca-archive-movie-2001-the-mexican",
    "category": "game-night",
    "priority": 200,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يُكلّف باستعادة مسدس نادر بينما تتشابك حوله مصالح متعددة؛ مهمة مرتجلة وخداع ومطاردات بطابع كوميدي."
  },
  {
    "uid": "ca-archive-movie-2003-shanghai-knights",
    "category": "game-night",
    "priority": 201,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثنائي يسافر إلى لندن لملاحقة جريمة وحماية أثر تاريخي؛ شراكة متنافرة ومغامرة مليئة بالمطاردات والمفارقات."
  },
  {
    "uid": "ca-archive-movie-2010-the-losers",
    "category": "game-night",
    "priority": 202,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق عمليات خاصة يتعرض للخيانة ويحاول كشف من ورّطه؛ خطة انتقام جماعية وتخفٍّ ومؤامرة متعددة الأطراف."
  },
  {
    "uid": "ca-archive-movie-2019-happy-death-day-2u",
    "category": "game-night",
    "priority": 203,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "طالبة تجد نفسها أمام دورة زمنية جديدة وتحاول فهم قواعدها؛ لغز متكرر ومواقف رعب كوميدية وتجارب غير متوقعة."
  },
  {
    "uid": "ca-archive-movie-2018-johnny-english-strikes-again",
    "category": "game-night",
    "priority": 204,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "اختراق رقمي يكشف هويات عملاء بريطانيين فيُستدعى جاسوس غير تقليدي للتحقيق؛ مهمة سرية وتنكر وأخطاء كوميدية متتابعة."
  },
  {
    "uid": "ca-archive-movie-2016-keanu",
    "category": "game-night",
    "priority": 205,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صديقان يتنكران في هيئة أفراد عصابة لاستعادة قط صغير؛ هوية مزيفة ومواقف إجرامية عبثية وخطة تزداد تعقيدًا."
  },
  {
    "uid": "ca-archive-movie-2022-the-lost-city",
    "category": "game-night",
    "priority": 206,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "كاتبة روايات مغامرات تُختطف للبحث عن كنز ويلاحقها عارض أزياء؛ ثنائي غير متوقع ومطاردات وكوميديا مغامرات."
  },
  {
    "uid": "ca-archive-movie-2001-evolution",
    "category": "game-night",
    "priority": 207,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "علماء يواجهون شكلًا غريبًا من الحياة بعد سقوط نيزك؛ تحقيق جماعي وتجارب تخرج عن السيطرة وكوميديا خيال علمي."
  },
  {
    "uid": "ca-archive-movie-2005-sahara",
    "category": "game-night",
    "priority": 208,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مغامران يتبعان أدلة في الصحراء بحثًا عن سر تاريخي؛ فريق متنوع ومطاردات ومهمة تتعقد مع كل اكتشاف."
  },
  {
    "uid": "ca-archive-movie-1999-mystery-men",
    "category": "game-night",
    "priority": 209,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أبطال هواة تتحد لإنقاذ المدينة رغم اختلاف قدراتهم؛ فريق غير متجانس وخطط مرتجلة وكوميديا جماعية."
  },
  {
    "uid": "ca-archive-movie-2010-the-tourist",
    "category": "game-night",
    "priority": 210,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "سائح يجد نفسه متورطًا في مطاردة بعد الخلط بين هويته وهوية رجل مطلوب؛ خداع متبادل ومطاردات وغموض."
  },
  {
    "uid": "ca-archive-movie-2014-the-other-woman",
    "category": "game-night",
    "priority": 211,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاث نساء يكتشفن ارتباطهن بالرجل نفسه ويتحدن لمواجهته؛ تحالف غير متوقع وخطط انتقام ومواقف كوميدية."
  },
  {
    "uid": "ca-archive-movie-2015-get-hard",
    "category": "game-night",
    "priority": 212,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل أعمال يستعين بشخص لا يعرف السجن ليعدّه للحياة خلف القضبان؛ افتراضات خاطئة وثنائي متضاد وكوميديا سوء فهم."
  },
  {
    "uid": "ca-archive-movie-2007-superbad",
    "category": "game-night",
    "priority": 213,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صديقان يحاولان تدبير ليلة أخيرة لا تُنسى قبل التخرج؛ سلسلة قرارات متسرعة ولقاءات محرجة تجعل المهمة البسيطة مغامرة فوضوية."
  },
  {
    "uid": "ca-archive-movie-2005-thank-you-for-smoking",
    "category": "game-night",
    "priority": 214,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "متحدث بارع يدافع عن صناعة التبغ في الإعلام والسياسة؛ لعبة إقناع ومناورات كلامية ومفارقات تكشف كيف تُدار الصورة العامة."
  },
  {
    "uid": "ca-archive-movie-2010-tucker-and-dale-vs-evil",
    "category": "game-night",
    "priority": 215,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صديقان يُساء فهمهما من مجموعة طلاب خلال عطلة؛ سوء تفاهم يتضخم إلى سلسلة حوادث وفوضى كوميدية."
  },
  {
    "uid": "ca-archive-movie-2016-the-accountant",
    "category": "game-night",
    "priority": 216,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محاسب غامض يكشف تلاعبًا ماليًا خطيرًا ويجد نفسه داخل مؤامرة مطاردة؛ أسرار وتحقيق وخطط متداخلة."
  },
  {
    "uid": "ca-archive-movie-2006-running-scared",
    "category": "game-night",
    "priority": 217,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يجد نفسه مضطرًا لاستعادة سلاح مرتبط بجريمة قبل أن تنكشف شبكة كاملة؛ ليلة مطاردة وأخطاء متتالية."
  },
  {
    "uid": "ca-netflix-movie-2005-the-40-year-old-virgin",
    "category": "game-night",
    "priority": 218,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أصدقاء تحاول مساعدة زميلهم على تجاوز قلة خبرته العاطفية؛ نصائح ومواقف محرجة وخطة اجتماعية لا تسير كما توقعوا."
  },
  {
    "uid": "ca-archive-movie-2021-free-guy",
    "category": "game-night",
    "priority": 219,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شخصية عادية داخل لعبة فيديو تكتشف أن عالمها تحكمه قواعد صنعها آخرون؛ وعي جديد باللعبة يقود إلى مفاجآت ومغامرة كوميدية."
  },
  {
    "uid": "ca-archive-movie-2019-booksmart",
    "category": "game-night",
    "priority": 220,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صديقتان مجتهدتان تحاولان تعويض سنوات الانضباط في ليلة واحدة؛ خطة سريعة تتشعب مع الحفلات واللقاءات والمفاجآت."
  },
  {
    "uid": "ca-archive-movie-2005-wedding-crashers",
    "category": "game-night",
    "priority": 221,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صديقان يتسللان إلى حفلات الزفاف للتعرف على أشخاص جدد، لكن إحدى الحفلات تجذبهما إلى عائلة معقدة؛ تنكر ومواقف محرجة."
  },
  {
    "uid": "ca-archive-movie-1997-austin-powers-international-man-of-mystery",
    "category": "game-night",
    "priority": 222,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "جاسوس مرح يعود من الماضي لمواجهة شرير دولي بخطط غريبة؛ تجسس وتنكر ومفارقات تعتمد على تصادم العصور والشخصيات."
  },
  {
    "uid": "ca-archive-movie-2009-i-love-you-man",
    "category": "game-night",
    "priority": 223,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يبحث عن صديق مقرّب قبل زفافه، فتتداخل صداقته الجديدة مع حياته الاجتماعية ومجموعة الأصدقاء."
  },
  {
    "uid": "ca-archive-movie-2018-den-of-thieves",
    "category": "game-night",
    "priority": 224,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق شرطة خاص يلاحق عصابة تخطط لسرقة بنك معقدة؛ كل طرف يحاول قراءة الآخر وتوقع خطوته في لعبة عقول متبادلة."
  },
  {
    "uid": "ca-archive-movie-2007-knocked-up",
    "category": "game-night",
    "priority": 225,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "علاقة عابرة تتحول إلى مسؤولية غير متوقعة وتدخل مجموعة الأصدقاء والعائلة في التفاصيل؛ محاولات تنظيم الحياة تخلق مواقف مرتبكة."
  },
  {
    "uid": "ca-archive-movie-2009-the-proposal",
    "category": "game-night",
    "priority": 226,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مديرة تتظاهر بالخطوبة من مساعدها لتجنب الترحيل وتذهب معه للقاء عائلته؛ كذبة اجتماعية تتطلب تمثيلًا مستمرًا وتسبب مفارقات."
  },
  {
    "uid": "ca-archive-movie-2011-bridesmaids",
    "category": "game-night",
    "priority": 227,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "التحضير لحفل زفاف يحوّل صداقة قريبة إلى منافسة ومواقف متراكمة؛ سوء تفاهم وقرارات متسرعة وكوميديا جماعية."
  },
  {
    "uid": "ca-archive-movie-2008-role-models",
    "category": "game-night",
    "priority": 228,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجلان يُجبران على الإرشاد المجتمعي بعد مشكلة قانونية؛ ارتباطهما بأطفال مختلفين يقلب يومهما إلى سلسلة تحديات ومواقف محرجة."
  },
  {
    "uid": "ca-archive-movie-2019-long-shot",
    "category": "game-night",
    "priority": 229,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صحفي ساخر يعود إلى حياة سياسية قديمة عندما يلتقي بمرشحة رئاسية؛ تناقض العالمين يصنع مواقف اجتماعية ومفارقات متصاعدة."
  },
  {
    "uid": "ca-archive-movie-1999-austin-powers-the-spy-who-shagged-me",
    "category": "game-night",
    "priority": 230,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "جاسوس يطارد خصمه بعد سرقة جزء من قدراته وهويته؛ تنكر وتجسس وخطة عالمية تتعقد في سلسلة مفارقات كوميدية."
  },
  {
    "uid": "ca-archive-movie-2009-exam",
    "category": "game-night",
    "priority": 231,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة متقدمين لوظيفة تدخل غرفة اختبار بقواعد غامضة وسؤال غير واضح؛ التعاون والشك وتبدل التحالفات يحولون الامتحان إلى لعبة نفسية."
  },
  {
    "uid": "ca-archive-movie-1995-four-rooms",
    "category": "game-night",
    "priority": 232,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "موظف استقبال يعمل ليلة رأس السنة في فندق وتواجهه أربع حكايات مع ضيوف غريبي الأطوار؛ أسرار ومواقف متلاحقة وفوضى كوميدية."
  },
  {
    "uid": "ca-archive-movie-2007-hot-rod",
    "category": "game-night",
    "priority": 233,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شاب يصر على إثبات نفسه كبديل محترف رغم فشله المتكرر؛ فريق أصدقاء ومحاولات متعثرة ومواقف عبثية حول هدف واحد."
  },
  {
    "uid": "ca-archive-movie-2019-good-boys",
    "category": "game-night",
    "priority": 234,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاثة أصدقاء صغار يخوضون مغامرة لاستعادة غرض مفقود قبل مناسبة مهمة؛ قرارات بريئة تتطور إلى أخطاء ومطاردات ومواقف عبثية."
  },
  {
    "uid": "ca-archive-movie-1997-nothing-to-lose",
    "category": "game-night",
    "priority": 235,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل أعمال يظن أنه فقد كل شيء فيتورط مع لص صغير؛ ثنائي غير متوافق وسلسلة مواقف جريمة كوميدية."
  },
  {
    "uid": "ca-archive-movie-2000-me-myself-irene",
    "category": "game-night",
    "priority": 236,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شرطي طيب الطباع يفقد السيطرة على شخصيته المتبدلة خلال رحلة مع امرأة هاربة؛ هوية مزدوجة ومطاردات وكوميديا فوضوية."
  },
  {
    "uid": "ca-archive-movie-2006-smokin-aces",
    "category": "game-night",
    "priority": 237,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة قتلة ومجرمين تتجه إلى هدف واحد في ليلة مضطربة؛ مصالح متنافسة وخطط متداخلة ومواجهات تجعل الأحداث متسارعة وفوضوية."
  },
  {
    "uid": "ca-archive-movie-2014-inherent-vice",
    "category": "game-night",
    "priority": 238,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محقق خاص يتتبع اختفاء امرأة وسط شبكة من المشتبه بهم والمؤامرات؛ تحقيق فوضوي ونبرة كوميديا سوداء."
  },
  {
    "uid": "ca-archive-movie-2006-scoop",
    "category": "game-night",
    "priority": 239,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صحفية شابة تتخفى للتحقيق في سلسلة جرائم بعد تلقي معلومة غامضة؛ تنكر وأسئلة مضللة ومواقف كوميدية وسط تحقيق جاد."
  },
  {
    "uid": "ca-archive-movie-2001-zoolander",
    "category": "game-night",
    "priority": 240,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عارض أزياء شهير يُستغل دون علمه داخل مؤامرة أكبر من عالم الموضة؛ تلاعب بالهوية وخطة سرية ومواقف عبثية ناتجة عن سوء الفهم."
  },
  {
    "uid": "ca-netflix-movie-2019-triple-frontier",
    "category": "game-night",
    "priority": 241,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة جنود سابقين تخطط لسرقة زعيم مخدرات في عملية عالية المخاطر؛ الخطة الجماعية تتعرض لاختبار الطمع والضغط والثقة."
  },
  {
    "uid": "ca-archive-movie-2011-just-go-with-it",
    "category": "game-night",
    "priority": 242,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "طبيب يطلب من مساعدته التظاهر بأنها زوجته السابقة لتغطية كذبة أمام امرأة يعجب بها؛ رحلة جماعية وهويات متبدلة ومواقف متراكمة."
  },
  {
    "uid": "ca-archive-movie-2000-miss-congeniality",
    "category": "game-night",
    "priority": 243,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عميلة FBI تتخفى في مسابقة جمال لمنع جريمة؛ هوية مزدوجة وتحقيق داخل تجمع مليء بالمشتبه بهم."
  },
  {
    "uid": "ca-archive-movie-2023-scream-vi",
    "category": "game-night",
    "priority": 244,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة ناجين تحاول بدء حياة جديدة في مدينة مزدحمة بينما يعود تهديد قاتل مقنّع؛ هوية مجهولة وشكوك ومطاردة داخل دائرة الأصدقاء."
  },
  {
    "uid": "ca-archive-movie-1999-blue-streak",
    "category": "game-night",
    "priority": 245,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "لص يتنكر كشرطي ليستعيد ألماسة أخفاها داخل مبنى شرطة؛ هوية زائفة وتحقيقات يومية ومطاردات كوميدية تجعل الخطة صعبة."
  },
  {
    "uid": "ca-archive-movie-2025-heads-of-state",
    "category": "game-night",
    "priority": 246,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رئيس دولة ورئيس وزراء متنافسان يضطران للتعاون بعد مؤامرة ومطاردة؛ ثنائي متضاد وخطط مرتجلة."
  },
  {
    "uid": "ca-archive-movie-2003-anger-management",
    "category": "game-night",
    "priority": 247,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يُجبر على حضور جلسات مع معالج شديد الغرابة؛ سوء تفاهم بينهما يحول محاولات السيطرة على الغضب إلى سلسلة مواقف."
  },
  {
    "uid": "ca-archive-movie-2002-austin-powers-in-goldmember",
    "category": "game-night",
    "priority": 248,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مهمة إنقاذ تقود فريقًا من الجواسيس إلى مواجهة مخطط شرير؛ تنكر ومفاجآت وسخرية من أفلام التجسس."
  },
  {
    "uid": "ca-archive-movie-2023-no-hard-feelings",
    "category": "game-night",
    "priority": 249,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "امرأة تقبل مهمة اجتماعية غير مألوفة لمساعدة شاب خجول قبل الجامعة؛ اتفاق غريب ومواقف محرجة ومحاولات لا تسير حسب الخطة."
  },
  {
    "uid": "ca-archive-movie-2012-this-means-war",
    "category": "game-night",
    "priority": 250,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عميلان سريان يتنافسان على المرأة نفسها بينما تتقاطع مهمتهما؛ هويات مزدوجة ومطاردات وخطط تتعطل."
  },
  {
    "uid": "ca-archive-movie-2005-fun-with-dick-and-jane",
    "category": "game-night",
    "priority": 251,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "زوجان يفقدان مصدر دخلهما فيقرران مواجهة الأزمة بطرق غير قانونية؛ شراكة في الاحتيال ومواقف ساخرة مع تصاعد المخاطر."
  },
  {
    "uid": "ca-archive-movie-2015-vacation",
    "category": "game-night",
    "priority": 252,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عائلة تنطلق في رحلة برية لإعادة إحياء ذكريات قديمة؛ كل توقف يجر مشكلة جديدة وخطة السفر تتحول إلى سلسلة فوضى."
  },
  {
    "uid": "ca-archive-movie-2022-amsterdam",
    "category": "game-night",
    "priority": 253,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاثة أصدقاء يجدون أنفسهم متورطين في جريمة ثم يكتشفون خيوط مؤامرة سياسية؛ تحقيق وعلاقات قديمة وأطراف متعددة تخفي أهدافها."
  },
  {
    "uid": "ca-archive-movie-2012-the-five-year-engagement",
    "category": "game-night",
    "priority": 254,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "خطيبان يؤجلان زواجهما مرارًا بسبب الانتقالات والعمل وتغير الظروف؛ خطط عائلية وعاطفية متعثرة تصنع مواقف متراكمة."
  },
  {
    "uid": "ca-archive-movie-2018-blockers",
    "category": "game-night",
    "priority": 255,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاثة آباء يكتشفون خطة بناتهم في حفلة التخرج ويحاولون إيقافها؛ مطاردات وسوء فهم وفوضى ليلة واحدة."
  },
  {
    "uid": "ca-archive-movie-2010-takers",
    "category": "game-night",
    "priority": 256,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق لصوص محترفين يخطط لعملية سرقة كبيرة بينما يلاحقهم محقق؛ خطة جماعية وانقلابات ومطاردة."
  },
  {
    "uid": "ca-archive-movie-2008-what-happens-in-vegas",
    "category": "game-night",
    "priority": 257,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "غريبان يتزوجان بعد ليلة فوضوية في لاس فيغاس ثم يتنافسان على جائزة مالية؛ خداع ومساومات ومواقف زوجية غير متوقعة."
  },
  {
    "uid": "ca-archive-movie-2012-the-campaign",
    "category": "game-night",
    "priority": 258,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مرشحان متنافسان يدخلان انتخابات محلية ويستخدمان أساليب دعائية متصاعدة؛ تسريبات وحيل ومناورات سياسية ساخرة."
  },
  {
    "uid": "ca-archive-movie-2015-american-ultra",
    "category": "game-night",
    "priority": 259,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شاب عادي يكتشف أنه عميل نائم فتتحول حياته مع صديقته إلى مطاردة ومؤامرة؛ هوية سرية وفوضى كوميدية."
  },
  {
    "uid": "ca-archive-movie-2009-duplicity",
    "category": "game-night",
    "priority": 260,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عميلان سابقان يتحولان إلى شريكين في الاحتيال على شركتين متنافستين؛ خطط مزدوجة وخدع متبادلة تجعل الثقة نفسها جزءًا من اللعبة."
  },
  {
    "uid": "ca-archive-movie-2000-shaft",
    "category": "game-night",
    "priority": 261,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محقق خاص يتعاون مع والده الشرطي وابنه لكشف جريمة تحيط بوفاة صديق؛ ثلاثة أجيال وأساليب متباينة وتحقيق مليء بالمواجهات الساخرة."
  },
  {
    "uid": "ca-archive-movie-2015-circle",
    "category": "game-night",
    "priority": 262,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "غرباء يستيقظون داخل مساحة مغلقة ويُجبرون على التصويت وفق قواعد غامضة؛ تحالفات مؤقتة وقرارات أخلاقية وضغط جماعي."
  },
  {
    "uid": "ca-archive-movie-2017-chips",
    "category": "game-night",
    "priority": 263,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شرطيان مختلفان يتخفيان للتحقيق في شبكة سرقة وفساد داخل دوريات الطرق؛ مطاردات وشراكة متنافرة وخطط ميدانية مرتجلة."
  },
  {
    "uid": "ca-archive-movie-2006-the-prestige",
    "category": "game-night",
    "priority": 264,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "منافسان في عالم الخدع السحرية يدخلان سباقًا لإبهار الجمهور والتفوق على الآخر؛ أسرار وتضليل وحيل متبادلة تتصاعد مع المنافسة."
  },
  {
    "uid": "ca-archive-movie-1995-the-usual-suspects",
    "category": "game-night",
    "priority": 265,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة مجرمين تُستدعى للتحقيق في جريمة واحدة، لكن رواياتهم المتضاربة تخفي لعبة خداع وانقلابًا في الحقيقة."
  },
  {
    "uid": "ca-archive-movie-2013-the-wolf-of-wall-street",
    "category": "game-night",
    "priority": 266,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "وسيط أسهم يبني مع فريقه شركة تعتمد على المبيعات والاحتيال المالي؛ طموح جامح وخدع جماعية وقرارات تخرج عن السيطرة."
  },
  {
    "uid": "ca-archive-movie-1998-the-truman-show",
    "category": "game-night",
    "priority": 267,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يلاحظ تناقضات في حياته اليومية ويبدأ الشك في العالم المحيط به؛ واقع مصمم وتلاعب خفي وأسئلة تغير قواعد اللعبة."
  },
  {
    "uid": "ca-popularity-movie-2014-wild-tales-community",
    "category": "game-night",
    "priority": 268,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شخصيات عادية تدخل مواقف انتقام وخداع تفلت من السيطرة؛ قصص مترابطة مليئة بالانقلابات والفوضى السوداء."
  },
  {
    "uid": "ca-archive-movie-2016-the-invisible-guest",
    "category": "game-night",
    "priority": 269,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل متهم بجريمة يحاول إعادة بناء ليلة مليئة بالتفاصيل المتضاربة؛ ألغاز وخدع وانقلاب في الحقيقة."
  },
  {
    "uid": "ca-archive-movie-2015-the-hateful-eight",
    "category": "game-night",
    "priority": 270,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة غرباء تُحاصر في مكان واحد وتخفي أسرارًا متضاربة؛ شك متبادل وتحالفات وانقلابات في لغز مغلق."
  },
  {
    "uid": "ca-archive-movie-2015-the-big-short",
    "category": "game-night",
    "priority": 271,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة مستثمرين تكتشف خللًا كبيرًا في سوق العقارات وتراهن عكس الاتجاه السائد؛ قراءة خفية للنظام ومناورات مالية ساخرة."
  },
  {
    "uid": "ca-archive-movie-2011-the-girl-with-the-dragon-tattoo",
    "category": "game-night",
    "priority": 272,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صحفي ومحققة متخصصة في الاختراق يتعاونان لكشف اختفاء فتاة من عائلة نافذة؛ وثائق قديمة وأسرار وتحقيق متشعب."
  },
  {
    "uid": "ca-archive-movie-1996-primal-fear",
    "category": "game-night",
    "priority": 273,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محامٍ يتولى قضية قتل ويكتشف أن الشهود والهوية الظاهرة لا يروون القصة كاملة؛ لعبة عقول وتحقيق."
  },
  {
    "uid": "ca-archive-movie-2016-perfect-strangers",
    "category": "game-night",
    "priority": 274,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أصدقاء تجتمع على العشاء وتتفق على كشف رسائل هواتفها؛ لعبة اجتماعية تفضح الأسرار وتقلب العلاقات."
  },
  {
    "uid": "ca-archive-movie-2001-the-others",
    "category": "game-night",
    "priority": 275,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أم تعيش مع طفليها في منزل معزول تحكمه قواعد صارمة بسبب ظروفهما؛ ظهور أمور غريبة يفتح باب الشك في المكان ومن حولهم."
  },
  {
    "uid": "ca-archive-movie-2018-searching",
    "category": "game-night",
    "priority": 276,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أب يستخدم آثارًا رقمية لكشف اختفاء ابنته؛ تحقيق قائم على clues وتفاصيل صغيرة وانقلابات متتالية."
  },
  {
    "uid": "ca-netflix-movie-2021-the-mitchells-vs-the-machines",
    "category": "game-night",
    "priority": 277,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عائلة غير متوافقة تجد نفسها وسط كارثة تكنولوجية خلال رحلة برية؛ تعاون اضطراري وخطة مرتجلة وفوضى جماعية بروح كوميدية."
  },
  {
    "uid": "ca-archive-movie-2009-zombieland",
    "category": "game-night",
    "priority": 278,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة غرباء تتحد للبقاء في رحلة مليئة بالقواعد والمفاجآت؛ شراكة غير متوقعة وفوضى كوميدية."
  },
  {
    "uid": "ca-archive-movie-2011-source-code",
    "category": "game-night",
    "priority": 279,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "جندي يعيد عيش الدقائق نفسها لحل تفجير وكشف الجاني؛ لغز زمني ومحاولات متتابعة لتصحيح الأحداث."
  },
  {
    "uid": "ca-archive-movie-2006-the-illusionist",
    "category": "game-night",
    "priority": 280,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "خدع مسرحية وتحقيق في وفاة غامضة يضعان الجمهور داخل لعبة تضليل؛ كشف الحقيقة يعتمد على قراءة التفاصيل."
  },
  {
    "uid": "ca-popularity-movie-2000-battle-royale-community",
    "category": "game-night",
    "priority": 281,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة طلاب تُجبر على المشاركة في لعبة بقاء بقواعد قاتلة؛ تحالفات مؤقتة وخيانات واختيارات جماعية تحت ضغط مستمر."
  },
  {
    "uid": "ca-archive-movie-1998-a-simple-plan",
    "category": "game-night",
    "priority": 282,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاثة رجال يعثرون على حقيبة مال في منطقة معزولة ويتفقون على إخفائها؛ الشك والخوف من انكشاف الأمر يفسدان العلاقة تدريجيًا."
  },
  {
    "uid": "ca-popularity-movie-2012-the-body-community",
    "category": "game-night",
    "priority": 283,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "اختفاء جثة من مشرحة يقود محققًا إلى استجواب زوج المتوفاة؛ أدلة متضاربة وأسرار تجعل القضية لعبة استنتاج وتضليل."
  },
  {
    "uid": "ca-archive-movie-2011-crazy-stupid-love",
    "category": "game-night",
    "priority": 284,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يطلب مساعدة خبير علاقات بعد انهيار زواجه فتتقاطع حياته مع عدة شخصيات؛ أكاذيب عاطفية ومواقف مترابطة ومفاجآت."
  },
  {
    "uid": "ca-archive-movie-1999-the-talented-mr-ripley",
    "category": "game-night",
    "priority": 285,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شاب يُرسل لمرافقة وريث ثري ثم ينجذب إلى نمط حياته؛ انتحال هوية وتلاعب اجتماعي وأسرار تتصاعد داخل دائرة مغلقة."
  },
  {
    "uid": "ca-archive-movie-2000-the-emperor-s-new-groove",
    "category": "game-night",
    "priority": 286,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "حاكم متغطرس يتحول إلى لاما ويضطر للتعاون مع فلاح لإصلاح وضعه؛ خطط فاشلة وهوية متبدلة ومفارقات كوميدية."
  },
  {
    "uid": "ca-archive-movie-2017-molly-s-game",
    "category": "game-night",
    "priority": 287,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "امرأة تدير لعبة بوكر سرية تجمع شخصيات ثرية ونافذة؛ رهانات وأسرار ومصالح متشابكة ثم تحقيق قانوني يكشف ما وراءها."
  },
  {
    "uid": "ca-archive-movie-2011-the-lincoln-lawyer",
    "category": "game-night",
    "priority": 288,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محامٍ يتولى الدفاع عن عميل ثري في قضية تبدو واضحة ثم تتعقد؛ تحقيق قانوني وثغرات ومعلومات لا يمكن الوثوق بها."
  },
  {
    "uid": "ca-archive-movie-2017-the-lego-batman-movie",
    "category": "game-night",
    "priority": 289,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "باتمان يواجه خطة جوكر ويضطر لقبول مساعدة فريق وعائلة غير معتادة؛ شراكة غير متوقعة ومطاردات بروح كوميدية."
  },
  {
    "uid": "ca-archive-movie-1998-rounders",
    "category": "game-night",
    "priority": 290,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "لاعب بوكر يعود إلى الطاولات لمساعدة صديقه وسداد دين؛ قراءة الخصوم والمخاطرة والخدع داخل منافسة نفسية تعتمد على التوقع."
  },
  {
    "uid": "ca-archive-movie-2017-the-disaster-artist",
    "category": "game-night",
    "priority": 291,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أصدقاء تحاول صناعة فيلم رغم نقص الخبرة والخلافات؛ خطة إنتاج مرتجلة ومواقف عبثية تكشف كيف تتضخم الفوضى خلف الكواليس."
  },
  {
    "uid": "ca-archive-movie-1998-the-negotiator",
    "category": "game-night",
    "priority": 292,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مفاوض يجد نفسه متهمًا باحتجاز رهائن فيدخل لعبة إثبات البراءة؛ خداع ومواجهة بين أطراف متشككة."
  },
  {
    "uid": "ca-archive-movie-2007-death-at-a-funeral",
    "category": "game-night",
    "priority": 293,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "اجتماع عائلي في مناسبة واحدة ينفجر بعد انكشاف أسرار ومفاجآت؛ مجموعة شخصيات وسوء تفاهم وفوضى كوميدية متصاعدة."
  },
  {
    "uid": "ca-archive-movie-1996-the-birdcage",
    "category": "game-night",
    "priority": 294,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عائلة تحاول إخفاء حقيقتها خلال زيارة رسمية؛ أدوار مزيفة وتوتر اجتماعي ومواقف كوميدية متصاعدة."
  },
  {
    "uid": "ca-archive-movie-2021-the-suicide-squad",
    "category": "game-night",
    "priority": 295,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق من المجرمين يُرسل في مهمة سرية وخطيرة إلى جزيرة معادية؛ شخصيات متضادة وخطط مرتجلة وفوضى سوداء خلال عملية واحدة."
  },
  {
    "uid": "ca-archive-movie-2007-fracture",
    "category": "game-night",
    "priority": 296,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محقق يواجه رجلًا متهمًا بجريمة يظن أنه وجد ثغرة قانونية للإفلات؛ مواجهة ذهنية واستنتاجات وتضليل متبادل."
  },
  {
    "uid": "ca-archive-movie-2016-the-founder",
    "category": "game-night",
    "priority": 297,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل مبيعات يدخل شراكة مع مطعم عائلي ثم يسعى لتوسيع المشروع؛ مصالح تتعارض وصفقات تفاوض ومنافسة على السيطرة."
  },
  {
    "uid": "ca-archive-movie-2010-the-ghost-writer",
    "category": "game-night",
    "priority": 298,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "كاتب يتولى إعداد مذكرات رئيس وزراء سابق ويكتشف أن المهمة تخفي أسرارًا سياسية؛ أدلة متفرقة وتحقيق في هوية مجهولة."
  },
  {
    "uid": "ca-archive-movie-2020-the-courier",
    "category": "game-night",
    "priority": 299,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل أعمال عادي يُستدعى لنقل رسائل سرية خلال الحرب الباردة؛ مهمة تبدو بسيطة تتحول إلى لعبة ثقة بين أجهزة متنافسة."
  },
  {
    "uid": "ca-netflix-movie-2019-dolemite-is-my-name",
    "category": "game-night",
    "priority": 300,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فنان يجمع أصدقاء ومواهب غير تقليدية لصناعة فيلمه الخاص؛ تمويل مرتجل وعراقيل إنتاج ومواقف جماعية تتحول إلى مغامرة."
  },
  {
    "uid": "ca-archive-movie-1999-the-mummy",
    "category": "game-night",
    "priority": 301,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "تنقيب أثري يوقظ خطرًا غير متوقع ويجمع مغامرين وباحثين في مهمة واحدة؛ ألغاز ومطاردات وتعاون وسط فوضى مرحة."
  },
  {
    "uid": "ca-archive-movie-1998-there-s-something-about-mary",
    "category": "game-night",
    "priority": 302,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يحاول إعادة التواصل مع حبيبته القديمة بينما يظهر عدة منافسين؛ أكاذيب ومواقف محرجة ومنافسة كوميدية متصاعدة."
  },
  {
    "uid": "ca-archive-movie-2006-deja-vu",
    "category": "game-night",
    "priority": 303,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محقق اتحادي يستخدم تقنية مراقبة غير مألوفة لفك جريمة ومنع كارثة؛ تحقيق وسباق مع الزمن وتفاصيل تعيد تشكيل فهمه للقضية."
  },
  {
    "uid": "ca-archive-movie-2011-carnage",
    "category": "game-night",
    "priority": 304,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "اجتماع بين والدين بسبب شجار طفلين يتحول إلى ليلة من الاتهامات وسوء الفهم والانفلات الكوميدي."
  },
  {
    "uid": "ca-archive-movie-2005-brick",
    "category": "game-night",
    "priority": 305,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "طالب يبدأ التحقيق في اختفاء حبيبته داخل شبكة مدرسية غامضة؛ رسائل مشفرة ومشتبهون وخداع بأسلوب تحقيق نواري."
  },
  {
    "uid": "ca-archive-movie-2023-missing",
    "category": "game-night",
    "priority": 306,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "اختفاء أم يدفع ابنتها إلى تحقيق رقمي باستخدام الأجهزة والحسابات؛ كل معلومة تكشف رواية مختلفة وتعيد ترتيب الشكوك."
  },
  {
    "uid": "ca-archive-movie-2011-the-cabin-in-the-woods",
    "category": "game-night",
    "priority": 307,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أصدقاء تقضي عطلة في كوخ وتكتشف أن الأحداث جزء من لعبة أكبر؛ قواعد خفية ومفاجآت وانقلابات."
  },
  {
    "uid": "ca-archive-movie-2000-meet-the-parents",
    "category": "game-night",
    "priority": 308,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يزور عائلة خطيبته للمرة الأولى ويحاول ترك انطباع جيد؛ اختبارات اجتماعية وأسرار صغيرة وأكاذيب تزيد المواقف إحراجًا."
  },
  {
    "uid": "ca-archive-movie-2019-the-platform",
    "category": "game-night",
    "priority": 309,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يستيقظ داخل سجن عمودي بآلية توزيع طعام غريبة؛ قواعد قاسية وتحالفات متغيرة وتجربة اجتماعية بطابع لعبة بقاء."
  },
  {
    "uid": "ca-archive-movie-2011-the-adjustment-bureau",
    "category": "game-night",
    "priority": 310,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يكتشف أن جهة سرية تعدّل مسارات حياة البشر؛ مطاردات وتلاعب بالقرارات وصراع مع قواعد لا يعرفها."
  },
  {
    "uid": "ca-archive-movie-2015-the-gift",
    "category": "game-night",
    "priority": 311,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "زوجان يستقبلان معرفة قديمة تعود للظهور بهدايا ورسائل مقلقة؛ شكوك تتنامى وأسرار من الماضي تقلب الثقة."
  },
  {
    "uid": "ca-archive-movie-2000-boiler-room",
    "category": "game-night",
    "priority": 312,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شاب يحصل على وظيفة في شركة وساطة مالية تعتمد على البيع العدواني؛ وعود وأكاذيب ومنافسة تكشف شبكة احتيال."
  },
  {
    "uid": "ca-archive-movie-2012-ted",
    "category": "game-night",
    "priority": 313,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يحاول التوفيق بين علاقته العاطفية وصديق طفولته الدب المتكلم؛ تدخلات ومواقف محرجة وخطط يومية تنهار."
  },
  {
    "uid": "ca-archive-movie-1997-liar-liar",
    "category": "game-night",
    "priority": 314,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محامٍ يفقد القدرة على الكذب فيتورط في سلسلة مواقف وأسرار مهنية وشخصية؛ كوميديا أخطاء متصاعدة."
  },
  {
    "uid": "ca-archive-movie-2008-step-brothers",
    "category": "game-night",
    "priority": 315,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجلان بالغان يضطران للعيش معًا بعد زواج والديهما؛ تنافس طفولي يتحول إلى تحالف غير متوقع وفوضى منزلية كوميدية."
  },
  {
    "uid": "ca-archive-movie-2014-non-stop",
    "category": "game-night",
    "priority": 316,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ضابط أمن جوي يتلقى رسائل تهديد غامضة على متن رحلة؛ ركاب كثيرون ومشتبهون محتملون وسباق لكشف هوية المرسل."
  },
  {
    "uid": "ca-archive-movie-2014-the-maze-runner",
    "category": "game-night",
    "priority": 317,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شاب يستيقظ فاقد الذاكرة وسط مجموعة محاصرة داخل متاهة متغيرة؛ عليهم فهم قواعد المكان والتعاون لاكتشاف الجهة التي تتحكم بهم."
  },
  {
    "uid": "ca-archive-movie-2008-21",
    "category": "game-night",
    "priority": 318,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق من طلاب الرياضيات يتعلم عدّ الأوراق لاستغلال احتمالات ألعاب الكازينو؛ أدوار محددة وخداع وتوقيت دقيق ومخاطر متزايدة."
  },
  {
    "uid": "ca-archive-movie-2011-unknown",
    "category": "game-night",
    "priority": 319,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يستيقظ في مدينة أجنبية ليجد أن شخصًا آخر يحمل اسمه وحياته؛ مطاردة وكشف هوية وتحالفات لا يمكن الوثوق بها."
  },
  {
    "uid": "ca-archive-movie-2016-ghostbusters",
    "category": "game-night",
    "priority": 320,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق من الباحثين يكوّن شركة لمواجهة ظواهر خارقة في المدينة؛ تعاون جماعي وتجارب غير مألوفة وخطط مرتجلة بروح كوميدية."
  },
  {
    "uid": "ca-archive-movie-2024-the-ministry-of-ungentlemanly-warfare",
    "category": "game-night",
    "priority": 321,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق غير تقليدي يُكلّف بمهمة سرية ضد شبكة نازية خلال الحرب؛ أدوار مزيفة وخطة جريئة ومفاجآت بطابع كوميدي."
  },
  {
    "uid": "ca-archive-movie-2004-dodgeball-a-true-underdog-story",
    "category": "game-night",
    "priority": 322,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق من الهواة يدخل بطولة كرة المراوغة لإنقاذ صالة رياضية؛ قواعد اللعبة والمنافسة والتكتيكات المرتجلة تصنع كوميديا جماعية."
  },
  {
    "uid": "ca-archive-movie-2022-the-adam-project",
    "category": "game-night",
    "priority": 323,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "طيار يعود للماضي ويتعاون مع نسخة أصغر منه في مهمة سرية؛ هوية مزدوجة ومطاردات ومواقف ساخرة."
  },
  {
    "uid": "ca-archive-movie-1999-the-bone-collector",
    "category": "game-night",
    "priority": 324,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محقق مقعد يتعاون مع شرطية ميدانية لقراءة أدلة جرائم معقدة؛ شراكة غير معتادة وتحقيق قائم على التفاصيل والتضليل."
  },
  {
    "uid": "ca-archive-movie-2013-the-call",
    "category": "game-night",
    "priority": 325,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "موظفة طوارئ تتلقى مكالمة من فتاة مختطفة وتحاول تحديد موقعها؛ سباق مع الوقت ومعلومات تتكشف عبر اتصال محدود."
  },
  {
    "uid": "ca-archive-movie-2014-the-guest",
    "category": "game-night",
    "priority": 326,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "جندي سابق يظهر في حياة عائلة مدعيًا أنه صديق ابنهم الراحل؛ تصرفاته تثير الشك وتكشف أسرارًا ومطاردات."
  },
  {
    "uid": "ca-archive-movie-2018-the-old-man-the-gun",
    "category": "game-night",
    "priority": 327,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "لص مسن ينفذ سرقات بنوك هادئة ويستمتع بمطاردة محقق يلاحقه؛ لعبة مراوغة بين اللص والشرطة بروح مرحة."
  },
  {
    "uid": "ca-archive-movie-2005-hitch",
    "category": "game-night",
    "priority": 328,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "خبير علاقات يساعد الآخرين على الظهور بثقة لكنه يواجه صعوبة عندما يدخل علاقة تخصه؛ تمثيل اجتماعي وخطط ومواقف محرجة."
  },
  {
    "uid": "ca-archive-movie-2004-the-village",
    "category": "game-night",
    "priority": 329,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "قرية معزولة تحكمها قواعد صارمة وتحذيرات من العالم الخارجي؛ أسرار جماعية وخوف متبادل يزرع الشك في كل ما يبدو مألوفًا."
  },
  {
    "uid": "ca-archive-movie-2019-zombieland-double-tap",
    "category": "game-night",
    "priority": 330,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أصدقاء تواصل النجاة في عالم الزومبي مع ظهور جماعات وشخصيات جديدة؛ قواعد بقاء وتحالفات ومواقف عبثية متكررة."
  },
  {
    "uid": "ca-archive-movie-2020-borat-subsequent-moviefilm",
    "category": "game-night",
    "priority": 331,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مراسل يتنقل بهوية مستترة بين مواقف اجتماعية حقيقية ويختبر ردود الناس؛ خداع وارتجال ومفاجآت محرجة بروح ساخرة."
  },
  {
    "uid": "ca-archive-movie-2008-vantage-point",
    "category": "game-night",
    "priority": 332,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محاولة اغتيال تُروى من وجهات نظر شهود مختلفين؛ كل رواية تضيف تفصيلة جديدة وتعيد تشكيل التحقيق والصورة الكاملة."
  },
  {
    "uid": "ca-archive-movie-1998-the-faculty",
    "category": "game-night",
    "priority": 333,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة طلاب تلاحظ تغيرًا مريبًا في سلوك العاملين بالمدرسة؛ شكوك وتحقيق جماعي ومحاولات كشف سر يهدد الجميع."
  },
  {
    "uid": "ca-archive-movie-2004-the-manchurian-candidate",
    "category": "game-night",
    "priority": 334,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "جندي سابق يكتشف أن ذكرياته قد تكون خضعت للتلاعب ضمن مؤامرة سياسية؛ هوية مشوشة وشك في الحلفاء."
  },
  {
    "uid": "ca-archive-movie-2021-jungle-cruise",
    "category": "game-night",
    "priority": 335,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عالمة وملاح ينطلقان في رحلة نهرية بحثًا عن نبات أسطوري؛ ألغاز ومطاردات وتنافس بين أطراف تريد الوصول إليه."
  },
  {
    "uid": "ca-archive-movie-2004-secret-window",
    "category": "game-night",
    "priority": 336,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "كاتب منعزل يواجه رجلًا يتهمه بسرقة قصة؛ شكوك حول الهوية والحقيقة وتصاعد نفسي داخل مواجهة محدودة."
  },
  {
    "uid": "ca-archive-movie-2016-the-girl-on-the-train",
    "category": "game-night",
    "priority": 337,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "امرأة تتابع حياة غرباء من القطار ثم تجد نفسها مرتبطة بتحقيق اختفاء؛ ذاكرة غير موثوقة وروايات متضاربة وأسرار تتكشف."
  },
  {
    "uid": "ca-archive-movie-2019-the-lego-movie-2-the-second-part",
    "category": "game-night",
    "priority": 338,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أصدقاء تواجه تهديدًا جديدًا يغيّر قواعد عالمهم؛ تحالفات غريبة ومهام جماعية ومفاجآت كوميدية أثناء محاولة إنقاذه."
  },
  {
    "uid": "ca-archive-movie-1999-bowfinger",
    "category": "game-night",
    "priority": 339,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "منتج سينمائي محتال يضع خطة لتصوير فيلم بنجم لا يعرف أنه يشارك فيه؛ تنكر وخداع وتنسيق جماعي وأخطاء متتابعة."
  },
  {
    "uid": "ca-archive-movie-2001-the-mummy-returns",
    "category": "game-night",
    "priority": 340,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "عائلة ومغامرون يعودون لمواجهة تهديد قديم مرتبط بأثر فرعوني؛ فريق متعدد الأدوار وألغاز ومطاردات مغامرات."
  },
  {
    "uid": "ca-archive-movie-2004-meet-the-fockers",
    "category": "game-night",
    "priority": 341,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "زيارة عائلية للتعارف قبل الزواج تتحول إلى اختبار بين عائلتين مختلفتين؛ أسرار صغيرة ومنافسة وسوء فهم كوميدي."
  },
  {
    "uid": "ca-archive-movie-2005-the-longest-yard",
    "category": "game-night",
    "priority": 342,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "سجين سابق يجمع فريقًا من السجناء لمواجهة فريق الحراس في مباراة؛ تدريب مرتجل وتنافس جماعي وخطط تكتيكية ومواقف ساخرة."
  },
  {
    "uid": "ca-archive-movie-2010-hot-tub-time-machine",
    "category": "game-night",
    "priority": 343,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أصدقاء تعود إلى ليلة قديمة وتجد نفسها داخل سلسلة مواقف متشابكة؛ سر مشترك وتغييرات غير متوقعة وفوضى."
  },
  {
    "uid": "ca-netflix-movie-2014-neighbors",
    "category": "game-night",
    "priority": 344,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "زوجان يواجهان انتقال أخوية طلابية صاخبة إلى المنزل المجاور؛ كل طرف يخطط لإزعاج الآخر فتتحول المنافسة إلى فوضى جماعية."
  },
  {
    "uid": "ca-archive-movie-2015-maze-runner-the-scorch-trials",
    "category": "game-night",
    "priority": 345,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "الفريق يهرب من منشأة غامضة ويواجه عالمًا خارجيًا تحكمه قوى متنافسة؛ مطاردات وأسرار وتحالفات متبدلة."
  },
  {
    "uid": "ca-archive-movie-2013-the-internship",
    "category": "game-night",
    "priority": 346,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "زميلان أكبر سنًا يدخلان تدريبًا تنافسيًا داخل شركة تقنية ويُقسّمان إلى فرق؛ تحديات وقواعد وتعاون وسط مواقف كوميدية."
  },
  {
    "uid": "ca-archive-movie-2022-death-on-the-nile",
    "category": "game-night",
    "priority": 347,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "جريمة تقع خلال رحلة بحرية بين مجموعة من الركاب ذوي العلاقات المتشابكة؛ دائرة مشتبهين ودوافع متعارضة وتحقيق دقيق."
  },
  {
    "uid": "ca-archive-movie-2013-anchorman-2-the-legend-continues",
    "category": "game-night",
    "priority": 348,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فريق أخبار ينتقل إلى عالم القنوات الإخبارية المتواصلة ويواجه منافسة جديدة؛ تحالفات ومناورات مهنية وفوضى جماعية ساخرة."
  },
  {
    "uid": "ca-archive-movie-2018-maze-runner-the-death-cure",
    "category": "game-night",
    "priority": 349,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "الفريق ينفذ مهمة أخيرة لمواجهة منظمة تحتجز أصدقاءه؛ خطة إنقاذ جماعية ومطاردات وصدام مع أسرار المنظمة."
  },
  {
    "uid": "ca-archive-movie-2015-the-visit",
    "category": "game-night",
    "priority": 350,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "طفلان يقضيان أسبوعًا لدى جديهما في منزل معزول وتبدأ تصرفات غير مألوفة بالظهور؛ قواعد غريبة وشك يتصاعد."
  },
  {
    "uid": "ca-archive-movie-2018-the-commuter",
    "category": "game-night",
    "priority": 351,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "راكب قطار يُعرض عليه البحث عن شخص مجهول مقابل المال؛ لغز داخل رحلة واحدة وأطراف تخفي أهدافها."
  },
  {
    "uid": "ca-archive-movie-2009-the-uninvited",
    "category": "game-night",
    "priority": 352,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شقيقتان تعودان إلى منزل العائلة بعد فترة علاج وتبدآن الشك في رواية من حولهما؛ ذكريات وأسرار وهوية ملتبسة."
  },
  {
    "uid": "ca-archive-movie-2019-the-laundromat",
    "category": "game-night",
    "priority": 353,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "امرأة تتتبع شبكة شركات وهمية بعد خسارة مالية وتكتشف آليات الاحتيال؛ شخصيات متعددة وصفقات معقدة وسخرية من عالم المال."
  },
  {
    "uid": "ca-archive-movie-1996-the-cable-guy",
    "category": "game-night",
    "priority": 354,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل وحيد يتقرب من شخص جديد ثم تتحول الصداقة إلى محاولة سيطرة؛ تلاعب اجتماعي ومفاجآت ومواقف كوميدية داكنة."
  },
  {
    "uid": "ca-archive-movie-2016-why-him",
    "category": "game-night",
    "priority": 355,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أب يلتقي خطيب ابنته غير المتوقع ويحاول اختبار نواياه؛ منافسة اجتماعية وأسرار ومواقف جماعية محرجة تتصاعد."
  },
  {
    "uid": "ca-archive-movie-2011-the-big-year",
    "category": "game-night",
    "priority": 356,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاثة متنافسين يدخلون سباقًا طويلًا لتحقيق رقم قياسي؛ منافسة وخطط شخصية ومواقف غير متوقعة."
  },
  {
    "uid": "ca-archive-movie-2020-birds-of-prey",
    "category": "game-night",
    "priority": 357,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "بعد انفصالها عن حليف خطير، تتقاطع طرق عدة نساء مع فتاة مطلوبة؛ تحالف اضطراري ومطاردات وخطط تتغير بسرعة."
  },
  {
    "uid": "ca-archive-movie-1999-office-space",
    "category": "game-night",
    "priority": 358,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة موظفين ساخطين تخطط للاحتيال على شركتهم عبر خلل مالي صغير؛ تنفيذ الخطة وإخفاء آثارها يوقعهم في مفارقات كوميدية متصاعدة."
  },
  {
    "uid": "ca-archive-movie-1997-the-full-monty",
    "category": "game-night",
    "priority": 359,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة رجال عاطلين يبتكرون عرضًا غير مألوف لجمع المال؛ توزيع الأدوار والتدريب وإخفاء الخطة عن المحيطين يصنع فوضى كوميدية جماعية."
  },
  {
    "uid": "ca-archive-movie-2012-pitch-perfect",
    "category": "game-night",
    "priority": 360,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "طالبة تنضم إلى مجموعة غناء جامعية متنافرة تستعد لمسابقة؛ المنافسة والخلافات ومحاولات تغيير القواعد تصنع مواقف جماعية وخططًا مرتجلة."
  },
  {
    "uid": "ca-archive-movie-1999-american-pie",
    "category": "game-night",
    "priority": 361,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أصدقاء في المدرسة الثانوية يضعون اتفاقًا لإثبات نضجهم قبل التخرج؛ الحفلات والأكاذيب والمقالب تجعل خطتهم الجماعية تتعثر في مواقف محرجة."
  },
  {
    "uid": "ca-archive-movie-2003-old-school",
    "category": "game-night",
    "priority": 362,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاثة أصدقاء يحاولون استعادة أيام الجامعة بتأسيس أخوية قرب الحرم؛ المنافسة والحفلات والقرارات الطائشة تحول مشروعهم إلى فوضى اجتماعية."
  },
  {
    "uid": "ca-archive-movie-2004-harold-kumar-go-to-white-castle",
    "category": "game-night",
    "priority": 363,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صديقان يخرجان ليلًا في مهمة بسيطة للحصول على الطعام، لكن سلسلة مصادفات ومطاردات وسوء فهم تحوّل المشوار إلى مغامرة طويلة."
  },
  {
    "uid": "ca-archive-movie-2015-man-up",
    "category": "game-night",
    "priority": 364,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "امرأة تُخطأ بهويتها في موعد أعمى فتقرر مواصلة التمثيل؛ خلال ليلة واحدة تتراكم الأكاذيب وسوء الفهم والمواقف التي يصعب الخروج منها."
  },
  {
    "uid": "ca-archive-movie-2012-american-reunion",
    "category": "game-night",
    "priority": 365,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أصدقاء المدرسة يعودون إلى لمّة تخرج بعد سنوات؛ المقارنات والذكريات والأسرار القديمة تعيد إشعال المنافسة والمواقف المحرجة بينهم."
  },
  {
    "uid": "ca-archive-movie-2011-the-inbetweeners-movie",
    "category": "game-night",
    "priority": 366,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أربعة أصدقاء يسافرون إلى اليونان بعد التخرج بحثًا عن عطلة مثالية؛ اختلاف الطباع والقرارات السيئة يحول الرحلة إلى مواقف جماعية متلاحقة."
  },
  {
    "uid": "ca-archive-movie-2004-eurotrip",
    "category": "game-night",
    "priority": 367,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أصدقاء تنطلق عبر أوروبا بعد سوء فهم في علاقة عبر الإنترنت؛ اللغة والهوية والقرارات المرتجلة تصنع سلسلة من المواقف غير المتوقعة."
  },
  {
    "uid": "ca-archive-movie-2020-happiest-season",
    "category": "game-night",
    "priority": 368,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "امرأة ترافق حبيبتها إلى تجمع عائلي في العطلة دون أن تكشف حقيقة علاقتهما؛ إخفاء الهوية وتوقعات الأسرة يصنعان توترًا ومفارقات اجتماعية."
  },
  {
    "uid": "ca-archive-movie-2010-due-date",
    "category": "game-night",
    "priority": 369,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل مضطر للسفر مع غريب لا يشبهه في شيء للوصول إلى موعد مهم؛ كل قرار مرتجل يفسد الرحلة ويورطهما في مواقف ومطاردات متصاعدة."
  },
  {
    "uid": "ca-archive-movie-2001-american-pie-2",
    "category": "game-night",
    "priority": 370,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة الأصدقاء تعود في عطلة صيفية واحدة وتستأجر منزلًا للاجتماع؛ محاولات تنظيم الحفلات والعلاقات الجديدة تنقلب إلى سلسلة من المواقف الفوضوية."
  },
  {
    "uid": "ca-archive-movie-1999-big-daddy",
    "category": "game-night",
    "priority": 371,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يتبنى طفلًا على نحو مرتجل ليبدو مسؤولًا أمام حبيبته؛ كذبة بسيطة تستدعي تدخل الأصدقاء والعائلة وتكبر آثارها يومًا بعد يوم."
  },
  {
    "uid": "ca-archive-movie-2000-road-trip",
    "category": "game-night",
    "priority": 372,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أربعة أصدقاء ينطلقون في رحلة طويلة لاستعادة شريط أُرسل بالخطأ؛ محاولات إصلاح الخطأ تتوالى معها المغامرات وسوء التقدير والمواقف المحرجة."
  },
  {
    "uid": "ca-archive-movie-2008-harold-kumar-escape-from-guantanamo-bay",
    "category": "game-night",
    "priority": 373,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "بعد سوء فهم في المطار، يجد الصديقان نفسيهما مطاردين عبر البلاد؛ الهوية والاتهامات الخاطئة والقرارات المرتجلة تصنع كوميديا مطاردة."
  },
  {
    "uid": "ca-archive-movie-2024-wolfs",
    "category": "game-night",
    "priority": 374,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "خبيران لإخفاء آثار الجرائم يُستدعيان إلى الواقعة نفسها؛ ليلة عمل واحدة تتحول إلى سلسلة من الأخطاء والخدع، ويضطر المتنافسان للتعاون رغم اختلاف أساليبهما."
  },
  {
    "uid": "ca-archive-movie-2008-sex-drive",
    "category": "game-night",
    "priority": 375,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شاب ينطلق مع صديقيه في رحلة لمقابلة فتاة تعرف إليها عبر الإنترنت؛ كذبة صغيرة وقرارات مرتجلة تحوّل الطريق إلى سلسلة مغامرات فوضوية."
  },
  {
    "uid": "ca-archive-movie-2009-fanboys",
    "category": "game-night",
    "priority": 376,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أصدقاء تنطلق في رحلة لاقتحام مزرعة سينمائية والحصول على نسخة مبكرة من فيلم؛ خطة مجنونة تتعقد مع كل محطة ومواجهة."
  },
  {
    "uid": "ca-archive-movie-2015-pitch-perfect-2",
    "category": "game-night",
    "priority": 377,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "بعد أزمة علنية، تحاول مجموعة الغناء استعادة مكانتها عبر مسابقة دولية؛ ضغط الوقت وتضارب الشخصيات يضعان الفريق في مواقف متتابعة."
  },
  {
    "uid": "ca-archive-movie-2006-accepted",
    "category": "game-night",
    "priority": 378,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "بعد رفضه من الجامعات، ينشئ شاب مؤسسة تعليمية مزيفة ويجمع حولها أصدقاء وطلابًا؛ تتضخم الكذبة ويتحول المشروع المرتجل إلى ورطة جماعية."
  },
  {
    "uid": "ca-archive-movie-2003-american-wedding",
    "category": "game-night",
    "priority": 379,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "الزفاف يجمع الأصدقاء والعائلة في سلسلة استعدادات ومفاجآت؛ الأكاذيب الصغيرة والتدخلات غير المحسوبة تهدد بإفساد المناسبة قبل اكتمالها."
  },
  {
    "uid": "ca-archive-movie-2005-the-family-stone",
    "category": "game-night",
    "priority": 380,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "زيارة خطيب إلى عائلة خطيبته خلال عطلة تجمع الجميع تحت سقف واحد؛ أسرار ومواقف محرجة واختلافات قديمة تجعل اللقاء العائلي متوترًا."
  },
  {
    "uid": "ca-archive-movie-2011-take-me-home-tonight",
    "category": "game-night",
    "priority": 381,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شاب يعود إلى حفل خريجين ويحاول استغلال ليلة واحدة لتغيير صورته أمام أصدقائه؛ الخطط العاطفية والحفلات تقوده إلى مواقف متشابكة."
  },
  {
    "uid": "ca-archive-movie-2016-bad-moms",
    "category": "game-night",
    "priority": 382,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاث أمهات يقررن التمرد على التوقعات الاجتماعية وتنظيم حياتهن بطريقتهن؛ التحالفات والحفلات والمواقف المحرجة تحوّل الخطة إلى فوضى مرحة."
  },
  {
    "uid": "ca-archive-movie-2015-daddy-s-home",
    "category": "game-night",
    "priority": 383,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يحاول أن يكون الأب المثالي لطفلي زوجته، لكن عودة الأب البيولوجي تشعل منافسة؛ التحديات والخطط الصغيرة تتحول إلى صراع كوميدي."
  },
  {
    "uid": "ca-archive-movie-2000-bring-it-on",
    "category": "game-night",
    "priority": 384,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "قائدة فريق تشجيع تكتشف أن روتين فريقها سُرق من مدرسة منافسة؛ تبدأ منافسة تعتمد على كشف الخدعة وإعداد خطة جديدة قبل البطولة."
  },
  {
    "uid": "ca-archive-movie-2017-daddy-s-home-2",
    "category": "game-night",
    "priority": 385,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "يحاول أبوان تنظيم عطلة عائلية مشتركة، لكن وصول والديهما يضاعف الاختلافات؛ كل محاولة للسيطرة على المناسبة تزيد الفوضى والمواقف المحرجة."
  },
  {
    "uid": "ca-archive-movie-2015-sisters",
    "category": "game-night",
    "priority": 386,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "أختان تقرران إقامة حفلة أخيرة في منزل طفولتهما قبل بيعه؛ يعود الأصدقاء وتختلط الخلافات القديمة بالمفاجآت فتخرج السهرة عن السيطرة."
  },
  {
    "uid": "ca-archive-movie-1998-buffalo-66",
    "category": "game-night",
    "priority": 387,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يختطف شابة ويطلب منها تمثيل دور زوجته خلال زيارة عائلية، فتدخل معه في كذبة تتطلب الحفاظ على تفاصيلها أمام الجميع؛ هوية مزيفة وموقف اجتماعي مربك بنبرة كوميديا سوداء."
  },
  {
    "uid": "ca-archive-movie-1995-friday",
    "category": "game-night",
    "priority": 388,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صديقان يقضيان يومًا عاديًا في الحي لكنهما يتورطان في خلافات ومطالبات ومشكلات مع أشخاص من حولهما؛ سلسلة قرارات سريعة وسوء تقدير تحول اليوم إلى فوضى جريمة كوميدية."
  },
  {
    "uid": "ca-archive-movie-1996-swingers",
    "category": "game-night",
    "priority": 389,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أصدقاء تتنقل بين السهرات واللقاءات لمساعدة أحدهم على تجاوز انفصال؛ الأدوار الاجتماعية ومحاولات الظهور بثقة والمواقف المرتجلة تصنع كوميديا جماعية عن سوء التقدير."
  },
  {
    "uid": "ca-archive-movie-1996-the-frighteners",
    "category": "game-night",
    "priority": 390,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يستغل ادعاء التواصل مع الأشباح في خدع لجيرانه، ثم يجد نفسه أمام وفيات حقيقية وغموض يتطلب كشفه؛ انتقال الخدعة إلى تحقيق فعلي يجمع الكوميديا السوداء والتضليل."
  },
  {
    "uid": "ca-archive-movie-2011-paul",
    "category": "game-night",
    "priority": 391,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صديقان يلتقيان بكائن فضائي هارب خلال رحلة، فيتورطان في مطاردة مع جهات سرية؛ إخفاء هويته والتنسيق بين شخصيتين غير متشابهتين يحولان الطريق إلى سلسلة أخطاء ومفاجآت كوميدية."
  },
  {
    "uid": "ca-archive-movie-1996-kingpin",
    "category": "game-night",
    "priority": 392,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "لاعب بولينغ سابق يرى في موهبة شاب فرصة للعودة إلى المنافسة والمال؛ يدخله في خطة تدريب واستغلال ومنافسة، فتتداخل اللعبة والمصالح والخدع بين الشريكين."
  },
  {
    "uid": "ca-archive-movie-1996-bottle-rocket",
    "category": "game-night",
    "priority": 393,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاثة أصدقاء يضعون خطة سرقة بسيطة ثم يحاولون تنفيذها والهروب بعدها؛ افتقارهم للخبرة وتضارب الأدوار يجعل العملية تتحول إلى سلسلة أخطاء ومواقف جريمة كوميدية."
  },
  {
    "uid": "ca-archive-movie-2019-spies-in-disguise",
    "category": "game-night",
    "priority": 394,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "جاسوس محترف يضطر للتعاون مع مخترع غير تقليدي بعد أن تتعقد مهمة سرية؛ التنكر وتبديل الأدوار والخطط التي لا تسير كما رُسمت تمنح القصة روح شراكة كوميدية ومطاردة."
  },
  {
    "uid": "ca-archive-movie-1995-to-die-for",
    "category": "game-night",
    "priority": 395,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "امرأة تطمح للشهرة تستغل مجموعة مراهقين وتدفعهم إلى خطة خطيرة ضد زوجها؛ التلاعب بالروايات وتوجيه الآخرين وإخفاء الدوافع يصنع جريمة ذات طابع ساخر."
  },
  {
    "uid": "ca-archive-movie-1998-the-parent-trap",
    "category": "game-night",
    "priority": 396,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "توأمتان تكتشفان أنهما انفصلتا عند الولادة فتتبادلان الهوية وتضعان خطة لجمع والديهما؛ التنكر وتنسيق الأدوار وإخفاء الحقيقة عن الكبار يصنع لعبة اجتماعية مليئة بالمفارقات."
  },
  {
    "uid": "ca-archive-movie-1996-the-first-wives-club",
    "category": "game-night",
    "priority": 397,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "ثلاث صديقات قديمات يجتمعن بعد أزمة شخصية ويضعن خطة مشتركة للرد على أزواج سابقين؛ التحالف والأدوار المتفق عليها والخدع الاجتماعية تجعل الخطة سلسلة من المفاجآت الكوميدية."
  },
  {
    "uid": "ca-archive-movie-2006-she-s-the-man",
    "category": "game-night",
    "priority": 398,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "فتاة تتنكر في هيئة شقيقها لتدخل فريق كرة قدم وتثبت نفسها؛ إخفاء الهوية أمام زملائها وبناء علاقات على معلومة مزيفة يحول الحياة اليومية إلى لعبة أدوار ومواقف محرجة."
  },
  {
    "uid": "ca-archive-movie-2009-the-invention-of-lying",
    "category": "game-night",
    "priority": 399,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "رجل يكتشف أنه يستطيع اختراع الأكاذيب في عالم لا يعرف الخداع، فيستغل الميزة لبناء روايات تغير علاقاته ومكانته؛ كل كذبة تفرض أخرى وتكشف لعبة اجتماعية متصاعدة."
  },
  {
    "uid": "ca-archive-movie-1997-romy-and-michele-s-high-school-reunion",
    "category": "game-night",
    "priority": 400,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صديقتان تستعدان للقاء خريجي المدرسة وتخترعان قصة نجاح لإبهار زملائهما؛ الحفاظ على الرواية المزيفة وسط تجمع مليء بالذكريات والأسئلة يصنع خدعًا ومواقف محرجة متصاعدة."
  },
  {
    "uid": "ca-archive-movie-2000-scary-movie",
    "category": "game-night",
    "priority": 401,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مجموعة أصدقاء تجد نفسها وسط سلسلة جرائم يطاردها قاتل مجهول؛ محاولاتهم فهم ما يحدث وإخفاء أخطائهم تخلق لغزًا جماعيًا وفوضى ساخرة من أفلام المطاردة والتحقيق."
  },
  {
    "uid": "ca-archive-movie-2003-intolerable-cruelty",
    "category": "game-night",
    "priority": 402,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "محامٍ متخصص في الطلاق يواجه امرأة تستخدم الزواج والمال ضمن خطط متبادلة؛ الطرفان يحاولان توقع خطوة الآخر وإخفاء نواياهما، فتتحول العلاقة إلى لعبة خداع ومناورة كوميدية."
  },
  {
    "uid": "ca-archive-movie-1995-mallrats",
    "category": "game-night",
    "priority": 403,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "صديقان يهربان إلى مركز تجاري بعد فشل علاقاتهما، ويلتقيان بمجموعة من الشخصيات في يوم مليء بالمواجهات والمقالب؛ تتعقد خططهما الاجتماعية مع كل لقاء وموقف غير متوقع."
  },
  {
    "uid": "ca-archive-movie-1998-the-wedding-singer",
    "category": "game-night",
    "priority": 404,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مغنٍ يعمل في حفلات الزفاف يدخل في علاقة مع امرأة مخطوبة، وتتشابك المناسبات والتحضيرات مع محاولاته إخفاء مشاعره؛ أجواء الحفلات وسوء التوقيت تصنع مفارقات اجتماعية."
  },
  {
    "uid": "ca-archive-movie-2004-the-girl-next-door",
    "category": "game-night",
    "priority": 405,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "مراهق يكتشف سرًا غير متوقع عن جارته الجديدة، ثم يحاول مساعدتها بينما تتشابك خططه مع أصدقائه وعالم المدرسة؛ إخفاء الحقيقة والمواقف الاجتماعية يجرّ المجموعة إلى مغامرة كوميدية."
  },
  {
    "uid": "ca-archive-movie-2005-waiting",
    "category": "game-night",
    "priority": 406,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "طاقم مطعم يقضي نوبة عمل طويلة في مقالب وألعاب داخلية بين الزملاء والزبائن؛ التنافس والخدع الصغيرة وتداخل الشخصيات يحول المكان إلى سلسلة مواقف جماعية فوضوية."
  },
  {
    "uid": "ca-archive-movie-1997-mousehunt",
    "category": "game-night",
    "priority": 407,
    "referenceFilm": {
      "title": "Game Night",
      "year": 2018,
      "imdbId": "tt2704998",
      "tmdbId": 445571
    },
    "similarityNote": "شقيقان يرثان منزلًا ويحاولان التخلص من فأر يفسد خططهما؛ كل حيلة جديدة تفشل بطريقة أكبر من السابقة، فتتحول مهمة بسيطة إلى سلسلة من الخطط المرتجلة والفوضى."
  }
];
