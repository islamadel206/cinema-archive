<script lang="ts">
  import PosterCard from './PosterCard.svelte';
  import type { CatalogRecord } from '../lib/types';

  type RecommendationCategory = 'game-night' | 'crime-action' | 'mystery-dark';
  type Recommendation = {
    title: string;
    year: number;
    category: RecommendationCategory;
    batch: number;
    genres: string[];
    plot: string;
  };
  type RecommendationView = 'watchlist' | 'watched' | 'favorites';

  const WATCHED_KEY = 'cinema-archive-recommendations-watched-v1';
  const FAVORITES_KEY = 'cinema-archive-recommendations-favorites-v1';

  function readIds(key: string): string[] {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(value)
        ? [...new Set(value.filter((item): item is string =>
            typeof item === 'string' && /^rec-[a-z0-9-]{4,180}$/.test(item)
          ))]
        : [];
    } catch {
      return [];
    }
  }

  function saveIds(key: string, values: string[]): void {
    try { localStorage.setItem(key, JSON.stringify([...new Set(values)])); } catch {}
  }

  function slug(value: string): string {
    return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  const recommendations: Recommendation[] = [
    // الدفعة الأساسية — الأقرب إلى روح Game Night
    { title: 'The Nice Guys', year: 2016, category: 'game-night', batch: 0, genres: ['جريمة', 'كوميديا', 'غموض'], plot: 'محقق خاص ومُنفّذ مهام يتعاونان لكشف اختفاء غامض في لوس أنجلوس، وسط فوضى ومواقف كوميدية.' },
    { title: 'Kiss Kiss Bang Bang', year: 2005, category: 'game-night', batch: 0, genres: ['جريمة', 'كوميديا سوداء', 'غموض'], plot: 'لص صغير يجد نفسه داخل تحقيق جنائي معقّد في هوليوود، وتتشابك الأحداث بسخرية وذكاء.' },
    { title: 'Date Night', year: 2010, category: 'game-night', batch: 0, genres: ['أكشن', 'كوميديا', 'جريمة'], plot: 'سهرة زوجية عادية تتحول إلى مطاردة خطيرة بعد خطأ في الهوية.' },
    { title: 'Clue', year: 1985, category: 'game-night', batch: 0, genres: ['كوميديا', 'غموض', 'جريمة'], plot: 'ضيوف غرباء يجتمعون في قصر، ثم تتحول الأمسية إلى لغز قتل مليء بالأسرار.' },
    { title: 'Hot Fuzz', year: 2007, category: 'game-night', batch: 0, genres: ['أكشن', 'كوميديا', 'غموض'], plot: 'شرطي شديد الالتزام ينتقل إلى قرية هادئة ظاهريًا، لكن سلسلة أحداث غريبة تكشف وجهًا آخر للمكان.' },
    { title: 'Flypaper', year: 2011, category: 'game-night', batch: 0, genres: ['جريمة', 'كوميديا', 'غموض'], plot: 'عمليتا سطو متزامنتان داخل بنك واحد، وعميل يحاول فهم ما يحدث قبل أن تتعقد الأمور أكثر.' },
    { title: 'See How They Run', year: 2022, category: 'game-night', batch: 0, genres: ['كوميديا', 'غموض', 'جريمة'], plot: 'جريمة قتل توقف إنتاج مسرحية، ويبدأ محققان محاولة كشف القاتل وسط عالم المسرح.' },
    { title: "It's What's Inside", year: 2024, category: 'game-night', batch: 0, genres: ['غموض', 'خيال علمي', 'إثارة'], plot: 'لقاء أصدقاء قبل حفل زفاف يتحول إلى لعبة نفسية تقلب العلاقات وتكشف أسرارًا غير متوقعة.' },
    { title: 'Tag', year: 2018, category: 'game-night', batch: 0, genres: ['كوميديا', 'مغامرة'], plot: 'مجموعة أصدقاء بالغين يواصلون لعبة مطاردة بدأت في طفولتهم، مهما كانت الظروف.' },

    // الدفعة الأساسية — جريمة وأكشن وكوميديا
    { title: 'The Other Guys', year: 2010, category: 'crime-action', batch: 0, genres: ['أكشن', 'كوميديا', 'جريمة'], plot: 'شرطيان غير متوقعين يحصلان على فرصة للتحقيق في قضية أكبر بكثير من قدراتهما الظاهرة.' },
    { title: 'Logan Lucky', year: 2017, category: 'crime-action', batch: 0, genres: ['جريمة', 'كوميديا'], plot: 'شقيقان يخططان لسرقة جريئة خلال سباق سيارات، ويجمعان فريقًا غير تقليدي لتنفيذ الخطة.' },
    { title: '21 Jump Street', year: 2012, category: 'crime-action', batch: 0, genres: ['أكشن', 'كوميديا', 'جريمة'], plot: 'شرطيان شابان يعودان إلى المدرسة في مهمة سرية لكشف شبكة مخدرات.' },
    { title: '22 Jump Street', year: 2014, category: 'crime-action', batch: 0, genres: ['أكشن', 'كوميديا', 'جريمة'], plot: 'الثنائي يعود في مهمة سرية جديدة، هذه المرة داخل أجواء الجامعة.' },
    { title: 'Spy', year: 2015, category: 'crime-action', batch: 0, genres: ['أكشن', 'كوميديا', 'تجسس'], plot: 'موظفة مكتبية في وكالة استخبارات تدخل الميدان لأول مرة في مهمة دولية خطيرة.' },
    { title: 'The Unbearable Weight of Massive Talent', year: 2022, category: 'crime-action', batch: 0, genres: ['أكشن', 'كوميديا', 'جريمة'], plot: 'ممثل يوافق على حضور مناسبة خاصة، ثم يجد نفسه داخل مؤامرة تجسس غير متوقعة.' },
    { title: 'Bullet Train', year: 2022, category: 'crime-action', batch: 0, genres: ['أكشن', 'كوميديا سوداء', 'جريمة'], plot: 'مجموعة قتلة محترفين يجدون أنفسهم على متن قطار واحد، وتتشابك مهامهم بطريقة فوضوية.' },
    { title: 'The Gentlemen', year: 2019, category: 'crime-action', batch: 0, genres: ['جريمة', 'كوميديا سوداء'], plot: 'شبكة صفقات ومساومات في عالم تجارة المخدرات تتحول إلى لعبة خداع بين شخصيات خطيرة.' },
    { title: 'Horrible Bosses', year: 2011, category: 'crime-action', batch: 0, genres: ['كوميديا سوداء', 'جريمة'], plot: 'ثلاثة أصدقاء يضعون خطة يائسة للتخلص من رؤسائهم المستبدين.' },
    { title: 'The Hangover', year: 2009, category: 'crime-action', batch: 0, genres: ['كوميديا', 'غموض'], plot: 'ثلاثة أصدقاء يستيقظون بعد ليلة صاخبة ليحاولوا إعادة بناء ما حدث والعثور على صديقهم المفقود.' },

    // الدفعة الأساسية — غموض وتويستات وكوميديا سوداء
    { title: 'Knives Out', year: 2019, category: 'mystery-dark', batch: 0, genres: ['غموض', 'جريمة', 'كوميديا سوداء'], plot: 'وفاة كاتب ثري تجمع عائلته حول تحقيق يكشف أن لكل شخص رواية مختلفة وأسرارًا يخفيها.' },
    { title: 'Glass Onion: A Knives Out Mystery', year: 2022, category: 'mystery-dark', batch: 0, genres: ['غموض', 'جريمة', 'كوميديا'], plot: 'دعوة إلى جزيرة خاصة تتحول إلى لغز جديد، حيث لا تبدو الأمور كما خطط لها أصحاب الدعوة.' },
    { title: 'A Simple Favor', year: 2018, category: 'mystery-dark', batch: 0, genres: ['غموض', 'إثارة', 'كوميديا سوداء'], plot: 'اختفاء مفاجئ لصديقة يقود أمًا شابة إلى سلسلة من الأسرار والعلاقات الملتبسة.' },
    { title: 'Ready or Not', year: 2019, category: 'mystery-dark', batch: 0, genres: ['رعب', 'كوميديا سوداء', 'إثارة'], plot: 'عروس تدخل تقليدًا عائليًا غريبًا في ليلة زفافها، لتتحول اللعبة إلى صراع من أجل البقاء.' },
    { title: 'The Menu', year: 2022, category: 'mystery-dark', batch: 0, genres: ['رعب نفسي', 'كوميديا سوداء', 'غموض'], plot: 'ضيوف يصلون إلى مطعم فاخر على جزيرة نائية، لكن التجربة تتخذ منحنى مقلقًا.' },
    { title: 'Bodies Bodies Bodies', year: 2022, category: 'mystery-dark', batch: 0, genres: ['غموض', 'كوميديا سوداء', 'رعب'], plot: 'عاصفة تعزل مجموعة أصدقاء في منزل، وتتحول لعبة جماعية إلى ليلة من الشكوك والاتهامات.' },
    { title: 'Murder Mystery', year: 2019, category: 'mystery-dark', batch: 0, genres: ['غموض', 'كوميديا', 'جريمة'], plot: 'زوجان في رحلة أوروبية يجدان نفسيهما متورطين في جريمة قتل على متن يخت.' },
    { title: 'Murder Mystery 2', year: 2023, category: 'mystery-dark', batch: 0, genres: ['غموض', 'كوميديا', 'أكشن'], plot: 'الزوجان يعودان في مغامرة جديدة بعد اختطاف صديق لهما خلال احتفال فاخر.' },
    { title: 'Palm Springs', year: 2020, category: 'mystery-dark', batch: 0, genres: ['كوميديا', 'خيال علمي', 'رومانسية'], plot: 'ضيفان في حفل زفاف يعيشان يومًا يتكرر بصورة غريبة، ويحاولان فهم قواعد المأزق.' },

    // الدفعة الثانية — إضافات موزعة على الفئات الثلاث
    { title: 'Confess, Fletch', year: 2022, category: 'game-night', batch: 1, genres: ['كوميديا', 'جريمة', 'غموض'], plot: 'صحفي ساخر يصبح المشتبه به الرئيسي في جريمة قتل، ويحاول حل القضية لتبرئة نفسه.' },
    { title: 'The Kid Detective', year: 2020, category: 'game-night', batch: 1, genres: ['كوميديا سوداء', 'غموض', 'جريمة'], plot: 'محقق سابق اشتهر بحل ألغاز الأطفال يحاول التعامل مع أول قضية قتل حقيقية في مسيرته.' },
    { title: 'The Art of Self-Defense', year: 2019, category: 'mystery-dark', batch: 1, genres: ['كوميديا سوداء', 'إثارة'], plot: 'رجل خجول ينضم إلى نادٍ للدفاع عن النفس، ويكتشف تدريجيًا قواعده الغريبة.' },
    { title: 'The Brothers Grimsby', year: 2016, category: 'crime-action', batch: 1, genres: ['أكشن', 'كوميديا', 'تجسس'], plot: 'عميل استخبارات محترف يضطر للعمل مع شقيقه الفوضوي في مهمة دولية.' },
    { title: 'Keeping Up with the Joneses', year: 2016, category: 'crime-action', batch: 1, genres: ['أكشن', 'كوميديا', 'تجسس'], plot: 'زوجان يكتشفان أن جيرانهما الجدد ليسوا مجرد زوجين مثاليين كما يبدوان.' },
    { title: 'American Ultra', year: 2015, category: 'crime-action', batch: 1, genres: ['أكشن', 'كوميديا', 'إثارة'], plot: 'شاب يعيش حياة هادئة يكتشف أن ماضيه يخفي برنامجًا سريًا وقدرات غير عادية.' },
    { title: "The Hitman's Bodyguard", year: 2017, category: 'crime-action', batch: 1, genres: ['أكشن', 'كوميديا', 'جريمة'], plot: 'حارس محترف يُكلّف بحماية قاتل مأجور مطلوب للإدلاء بشهادته أمام المحكمة.' },
    { title: "Hitman's Wife's Bodyguard", year: 2021, category: 'crime-action', batch: 1, genres: ['أكشن', 'كوميديا', 'جريمة'], plot: 'مهمة حماية جديدة تجر الحارس إلى فوضى دولية مع شخصيات لا يمكن السيطرة عليها.' },
    { title: 'Get Smart', year: 2008, category: 'crime-action', batch: 1, genres: ['أكشن', 'كوميديا', 'تجسس'], plot: 'محلل في وكالة تجسس يحصل أخيرًا على فرصة للعمل الميداني وإحباط مخطط خطير.' },
    { title: 'Central Intelligence', year: 2016, category: 'crime-action', batch: 1, genres: ['أكشن', 'كوميديا', 'تجسس'], plot: 'محاسب عادي يجد نفسه داخل مهمة استخباراتية بعد عودة زميل قديم من أيام المدرسة.' },
    { title: 'The Invisible Guest', year: 2016, category: 'mystery-dark', batch: 1, genres: ['غموض', 'إثارة', 'جريمة'], plot: 'رجل أعمال متهم بجريمة قتل يستعين بمحامية بارعة لإعادة بناء الأحداث قبل جلسة حاسمة.' },
    { title: 'Seven Psychopaths', year: 2012, category: 'mystery-dark', batch: 1, genres: ['كوميديا سوداء', 'جريمة'], plot: 'كاتب يبحث عن فكرة لفيلمه يجد نفسه متورطًا في قصة حقيقية مع عصابة وشخصيات غريبة.' },

    // الدفعة الثالثة — ترشيحات أوسع وأقوى في الخداع والفوضى
    { title: 'Snatch', year: 2000, category: 'crime-action', batch: 2, genres: ['جريمة', 'كوميديا سوداء'], plot: 'رهان على ملاكمة غير قانونية وسرقة ألماس يجمعان مجموعة شخصيات في شبكة من المصادفات.' },
    { title: 'Lock, Stock and Two Smoking Barrels', year: 1998, category: 'crime-action', batch: 2, genres: ['جريمة', 'كوميديا سوداء'], plot: 'أربعة أصدقاء يحاولون الخروج من دين ضخم، فتتشابك خططهم مع عصابات وصفقات فاشلة.' },
    { title: "We're the Millers", year: 2013, category: 'crime-action', batch: 2, genres: ['كوميديا', 'جريمة'], plot: 'تاجر صغير يجمع عائلة مزيفة لتنفيذ عملية تهريب عبر الحدود.' },
    { title: 'The Spy Who Dumped Me', year: 2018, category: 'crime-action', batch: 2, genres: ['أكشن', 'كوميديا', 'تجسس'], plot: 'صديقتان تكتشفان أن حبيب إحداهما كان عميلًا سريًا، فتجدان نفسيهما وسط مطاردة دولية.' },
    { title: 'The Man Who Knew Too Little', year: 1997, category: 'game-night', batch: 2, genres: ['كوميديا', 'تجسس'], plot: 'رجل يظن أنه يشارك في لعبة تمثيل، بينما يتعامل الآخرون مع المواقف باعتبارها عملية تجسس حقيقية.' },
    { title: 'Free Guy', year: 2021, category: 'crime-action', batch: 2, genres: ['أكشن', 'كوميديا', 'خيال علمي'], plot: 'شخصية داخل لعبة فيديو تكتشف أن عالمها ليس كما تظن وتحاول تغيير مصيرها.' },
    { title: 'The Guard', year: 2011, category: 'mystery-dark', batch: 2, genres: ['جريمة', 'كوميديا سوداء'], plot: 'شرطي محلي غير تقليدي يتعاون مع عميل FBI للتحقيق في قضية تهريب دولية.' },
    { title: 'Burn After Reading', year: 2008, category: 'mystery-dark', batch: 2, genres: ['كوميديا سوداء', 'جريمة'], plot: 'قرص يحتوي على معلومات سرية يقع في أيدي موظفين يسيئون فهم أهميته، فتبدأ سلسلة من القرارات الكارثية.' },
    { title: 'Fargo', year: 1996, category: 'mystery-dark', batch: 2, genres: ['جريمة', 'كوميديا سوداء', 'غموض'], plot: 'خطة اختطاف فاشلة في بلدة باردة تكشف سلسلة من الأخطاء والعنف والتحقيق الدقيق.' },
    { title: 'The Wolf of Snow Hollow', year: 2020, category: 'mystery-dark', batch: 2, genres: ['رعب', 'غموض', 'كوميديا سوداء'], plot: 'شرطي في بلدة جبلية يحاول حل جرائم غامضة تتزامن مع شائعات عن كائن مفترس.' },
    { title: 'Wild Tales', year: 2014, category: 'mystery-dark', batch: 2, genres: ['كوميديا سوداء', 'إثارة'], plot: 'ست حكايات مستقلة عن الغضب والانتقام، تتصاعد فيها المواقف اليومية إلى نتائج غير متوقعة.' },
    { title: 'Bad Boys for Life', year: 2020, category: 'crime-action', batch: 2, genres: ['أكشن', 'كوميديا', 'جريمة'], plot: 'ثنائي شرطة يعود إلى العمل في قضية تستهدف ماضي أحدهما وتضع صداقتهما تحت الاختبار.' }
  ];

  const categoryLabels: Record<RecommendationCategory, string> = {
    'game-night': 'الأقرب إلى Game Night',
    'crime-action': 'جريمة وأكشن وكوميديا',
    'mystery-dark': 'غموض وتويستات وكوميديا سوداء'
  };

  function toRecord(item: Recommendation): CatalogRecord {
    const uid = 'rec-' + slug(item.title) + '-' + item.year;
    return {
      uid,
      workIdentity: uid,
      kind: 'movie',
      year: item.year,
      title: item.title,
      imdb_rating: null,
      imdb_votes: '—',
      genres: item.genres.join('، '),
      genreTags: item.genres,
      searchText: item.title + ' ' + item.year + ' ' + item.genres.join(' ')
    };
  }

  const items = recommendations.map(item => ({ ...item, record: toRecord(item) }));
  const maxBatch = Math.max(...recommendations.map(item => item.batch));

  let loadedBatch = $state(0);
  let activeCategory = $state<'all' | RecommendationCategory>('all');
  let activeView = $state<RecommendationView>('watchlist');
  let search = $state('');
  let watched = $state<string[]>(readIds(WATCHED_KEY));
  let favorites = $state<string[]>(readIds(FAVORITES_KEY));
  let storyItem = $state<(typeof items)[number] | null>(null);

  const loadedCount = $derived(items.filter(item => item.batch <= loadedBatch).length);
  const visibleItems = $derived.by(() => {
    const term = search.trim().toLowerCase();
    return items.filter(item => {
      if (item.batch > loadedBatch) return false;
      if (activeCategory !== 'all' && item.category !== activeCategory) return false;
      if (term && !(item.title + ' ' + item.year + ' ' + item.genres.join(' ')).toLowerCase().includes(term)) return false;
      const id = item.record.uid;
      if (activeView === 'watchlist') return !watched.includes(id);
      if (activeView === 'watched') return watched.includes(id);
      return favorites.includes(id);
    }).sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
  });

  const watchlistCount = $derived(items.filter(item => item.batch <= loadedBatch && !watched.includes(item.record.uid)).length);
  const watchedCount = $derived(items.filter(item => item.batch <= loadedBatch && watched.includes(item.record.uid)).length);
  const favoriteCount = $derived(items.filter(item => item.batch <= loadedBatch && favorites.includes(item.record.uid)).length);

  function toggleWatched(item: (typeof items)[number]): void {
    const id = item.record.uid;
    watched = watched.includes(id) ? watched.filter(value => value !== id) : [...watched, id];
    saveIds(WATCHED_KEY, watched);
  }

  function toggleFavorite(item: (typeof items)[number]): void {
    const id = item.record.uid;
    favorites = favorites.includes(id) ? favorites.filter(value => value !== id) : [...favorites, id];
    saveIds(FAVORITES_KEY, favorites);
  }

  function addMore(): void {
    if (loadedBatch < maxBatch) loadedBatch += 1;
  }
</script>

<section class="recommendations-shell" dir="rtl" aria-labelledby="recommendations-heading">
  <header class="recommendations-hero">
    <div>
      <span class="recommendations-eyebrow">CINÉMA ARCHIVE · PERSONAL PICKS</span>
      <h1 id="recommendations-heading">ترشيحات على ذوقك</h1>
      <p>كوميديا ذكية، جريمة وأكشن، ألغاز ومفاجآت — في ثلاث مجموعات ثابتة.</p>
    </div>
    <div class="recommendations-stats" aria-label="إحصائيات قائمة الترشيحات">
      <span><b>{loadedCount}</b><small>فيلم بالقائمة</small></span>
      <span><b>{watchedCount}</b><small>شاهدته</small></span>
      <span><b>{favoriteCount}</b><small>مفضلة</small></span>
    </div>
  </header>

  <div class="recommendations-controls">
    <div class="recommendations-categories" role="group" aria-label="فئات الترشيحات">
      <button type="button" class:active={activeCategory === 'all'} aria-pressed={activeCategory === 'all'}
        onclick={() => activeCategory = 'all'}>كل الفئات</button>
      <button type="button" class:active={activeCategory === 'game-night'} aria-pressed={activeCategory === 'game-night'}
        onclick={() => activeCategory = 'game-night'}>الأقرب إلى Game Night</button>
      <button type="button" class:active={activeCategory === 'crime-action'} aria-pressed={activeCategory === 'crime-action'}
        onclick={() => activeCategory = 'crime-action'}>جريمة وأكشن وكوميديا</button>
      <button type="button" class:active={activeCategory === 'mystery-dark'} aria-pressed={activeCategory === 'mystery-dark'}
        onclick={() => activeCategory = 'mystery-dark'}>غموض وتويستات وكوميديا سوداء</button>
    </div>

    <div class="recommendations-tools">
      <label class="recommendations-search">
        <span aria-hidden="true">⌕</span>
        <input type="search" bind:value={search} placeholder="ابحث عن فيلم في الترشيحات…" aria-label="البحث في الترشيحات" />
      </label>
      <div class="recommendations-status-tabs" role="group" aria-label="حالة المشاهدة">
        <button type="button" class:active={activeView === 'watchlist'} aria-pressed={activeView === 'watchlist'}
          onclick={() => activeView = 'watchlist'}>قائمة المشاهدة <b>{watchlistCount}</b></button>
        <button type="button" class:active={activeView === 'watched'} aria-pressed={activeView === 'watched'}
          onclick={() => activeView = 'watched'}>شاهدتها <b>{watchedCount}</b></button>
        <button type="button" class:active={activeView === 'favorites'} aria-pressed={activeView === 'favorites'}
          onclick={() => activeView = 'favorites'}>المفضلة <b>{favoriteCount}</b></button>
      </div>
    </div>
  </div>

  <div class="recommendations-section-heading">
    <div>
      <span>YOUR NEXT MOVIE NIGHT</span>
      <h2>{activeCategory === 'all' ? 'كل الترشيحات' : categoryLabels[activeCategory]}</h2>
      <p>{activeView === 'watchlist' ? 'الأفلام التي لم تشاهدها بعد' : activeView === 'watched' ? 'الأفلام التي علّمت عليها كمشاهَدة — ويمكنك إرجاع أي فيلم' : 'الأفلام التي أضفتها إلى المفضلة'}</p>
    </div>
    <b>{visibleItems.length} فيلم</b>
  </div>

  {#if visibleItems.length}
    <div class="results-grid recommendations-grid">
      {#each visibleItems as item, index (item.record.uid)}
        <PosterCard
          record={item.record}
          index={index}
          position={index + 1}
          favorite={favorites.includes(item.record.uid)}
          watched={watched.includes(item.record.uid)}
          sectionActive={true}
          externalHref={`https://www.imdb.com/find/?q=${encodeURIComponent(item.title + ' ' + item.year)}`}
          storyLabel="التفاصيل"
          onFavorite={() => toggleFavorite(item)}
          onWatched={() => toggleWatched(item)}
          onStory={() => storyItem = item}
        />
      {/each}
    </div>
  {:else}
    <div class="recommendations-empty">
      <b>{activeView === 'watchlist' ? 'القائمة خلصت!' : activeView === 'watched' ? 'لسه مفيش أفلام متعلّمة كمشاهَدة' : 'لسه مفيش أفلام في المفضلة'}</b>
      <p>{activeView === 'watchlist' ? 'علّمت على كل الأفلام في الاختيار الحالي. افتح «شاهدتها» لاسترجاع أي فيلم، أو أضف ترشيحات جديدة.' : 'جرّب فئة أخرى أو ارجع إلى قائمة المشاهدة.'}</p>
      {#if activeView !== 'watchlist'}
        <button type="button" onclick={() => activeView = 'watchlist'}>العودة لقائمة المشاهدة</button>
      {/if}
    </div>
  {/if}

  <footer class="recommendations-footer">
    <div>
      <b>المزيد من الأفلام؟</b>
      <span>{loadedBatch < maxBatch ? 'تُضاف دفعة جديدة إلى فئاتها الأصلية من غير تكرار.' : 'وصلت إلى نهاية الدفعات الموجودة حاليًا.'}</span>
    </div>
    <button type="button" disabled={loadedBatch >= maxBatch} onclick={addMore}>
      {loadedBatch < maxBatch ? '＋ ترشيحات جديدة' : 'اكتملت الترشيحات'}
    </button>
  </footer>

  {#if storyItem}
    <div class="recommendation-story-backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) storyItem = null; }}>
      <section class="recommendation-story-dialog" role="dialog" aria-modal="true" aria-labelledby="recommendation-story-title">
        <button class="recommendation-story-close" type="button" aria-label="إغلاق التفاصيل" onclick={() => storyItem = null}>×</button>
        <span class="recommendations-eyebrow">{categoryLabels[storyItem.category]}</span>
        <h2 id="recommendation-story-title">{storyItem.title} <small>({storyItem.year})</small></h2>
        <p>{storyItem.plot}</p>
        <a href={`https://www.imdb.com/find/?q=${encodeURIComponent(storyItem.title + ' ' + storyItem.year)}`}
          target="_blank" rel="noopener noreferrer">فتح صفحة الفيلم على IMDb ↗</a>
      </section>
    </div>
  {/if}
</section>

<style>
  .recommendations-shell {
    width: min(var(--content), 100%);
    margin: 0 auto;
    padding: 22px var(--gutter) 50px;
    color: #e8e9ed;
  }
  .recommendations-hero {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 20px;
    margin-bottom: 17px;
    padding: 18px 20px;
    border: 1px solid #332b36;
    border-radius: 13px;
    background: radial-gradient(ellipse at 10% 0%, rgba(124,38,60,.25), transparent 55%), linear-gradient(135deg,#181b25,#11141c);
  }
  .recommendations-eyebrow,.recommendations-section-heading > div > span {
    color: #bd9b6e;
    font: 800 9px/1.4 Arial,sans-serif;
    letter-spacing: 1.1px;
  }
  .recommendations-hero h1 { margin: 6px 0 4px; color: #f5f2ef; font-size: clamp(22px,3vw,31px); line-height: 1.25; }
  .recommendations-hero p { margin: 0; color: #939aa6; font-size: 11px; }
  .recommendations-stats { display: flex; gap: 8px; flex: 0 0 auto; }
  .recommendations-stats span { min-width: 76px; display: grid; justify-items: center; gap: 3px; padding: 9px 10px; border: 1px solid #34303a; border-radius: 9px; background: rgba(8,11,17,.45); }
  .recommendations-stats b { color: #e6c58f; font: 800 19px/1 Arial,sans-serif; }
  .recommendations-stats small { color: #9299a5; font-size: 9px; }
  .recommendations-controls { display: grid; gap: 10px; margin-bottom: 19px; }
  .recommendations-categories,.recommendations-status-tabs { display: flex; flex-wrap: wrap; gap: 6px; }
  .recommendations-categories button,.recommendations-status-tabs button {
    min-height: 34px; padding: 0 12px; border: 1px solid #303642; border-radius: 8px; background: #151922; color: #aeb4be; font-size: 10px; font-weight: 700;
  }
  .recommendations-categories button.active,.recommendations-status-tabs button.active { border-color: #8c354b; background: #43202d; color: #fff0f1; }
  .recommendations-tools { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .recommendations-search { min-width: 190px; max-width: 310px; flex: 1; display: flex; align-items: center; gap: 8px; padding: 0 10px; border: 1px solid #303642; border-radius: 8px; background: #11151d; color: #c8a66d; }
  .recommendations-search input { width: 100%; min-width: 0; height: 35px; border: 0; outline: 0; background: transparent; color: #eef0f4; font: inherit; font-size: 11px; }
  .recommendations-status-tabs { justify-content: flex-end; }
  .recommendations-status-tabs b { margin-inline-start: 4px; color: #e3c18b; font: 800 10px Arial,sans-serif; }
  .recommendations-section-heading { display: flex; align-items: end; justify-content: space-between; gap: 12px; margin: 7px 0 14px; }
  .recommendations-section-heading h2 { margin: 3px 0; color: #f1edf0; font-size: 18px; }
  .recommendations-section-heading p { margin: 0; color: #818a98; font-size: 10px; }
  .recommendations-section-heading > b { padding: 6px 9px; border: 1px solid #3a3033; border-radius: 7px; color: #d2b17b; background: #17171d; font-size: 10px; white-space: nowrap; }
  .recommendations-grid { gap: 21px 16px; }
  .recommendations-empty { min-height: 220px; display: grid; align-content: center; justify-items: center; gap: 8px; padding: 22px; border: 1px dashed #3a3e49; border-radius: 12px; background: #11151d; text-align: center; }
  .recommendations-empty b { color: #f1d7b0; font-size: 17px; }
  .recommendations-empty p { max-width: 540px; margin: 0; color: #949ba6; font-size: 11px; line-height: 1.8; }
  .recommendations-empty button { min-height: 32px; padding: 0 12px; border: 1px solid #7b3549; border-radius: 7px; background: #45212e; color: #f5dce0; font-size: 10px; }
  .recommendations-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 28px; padding: 13px 15px; border: 1px solid #2e333e; border-radius: 10px; background: #12161e; }
  .recommendations-footer div { display: grid; gap: 3px; }
  .recommendations-footer b { color: #e9d5b8; font-size: 11px; }
  .recommendations-footer span { color: #818997; font-size: 10px; }
  .recommendations-footer button { min-height: 35px; padding: 0 14px; border: 1px solid #8c354b; border-radius: 8px; background: linear-gradient(120deg,#852139,#511b2b); color: white; font-size: 10px; font-weight: 800; }
  .recommendations-footer button:disabled { border-color: #41434c; background: #20232b; color: #888e98; }
  .recommendation-story-backdrop { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; padding: 18px; background: rgba(3,5,9,.82); backdrop-filter: blur(7px); }
  .recommendation-story-dialog { position: relative; width: min(460px,100%); padding: 25px; border: 1px solid #51404a; border-radius: 14px; background: linear-gradient(145deg,#1b1f29,#10131a); box-shadow: 0 22px 65px rgba(0,0,0,.55); }
  .recommendation-story-close { position: absolute; inset-block-start: 8px; inset-inline-end: 10px; width: 29px; height: 29px; border: 1px solid #424653; border-radius: 7px; background: #171b24; color: #d8dbe2; font-size: 19px; }
  .recommendation-story-dialog h2 { margin: 12px 0 10px; padding-inline-end: 25px; color: #f6f0ed; font-size: 20px; }
  .recommendation-story-dialog h2 small { color: #bfaa8a; font-size: 13px; }
  .recommendation-story-dialog p { margin: 0 0 18px; color: #b0b6c0; font-size: 12px; line-height: 1.9; }
  .recommendation-story-dialog a { color: #e6bf80; font-size: 11px; font-weight: 800; text-decoration: none; }
  @media(max-width:700px) {
    .recommendations-hero { display: grid; align-items: start; padding: 15px; }
    .recommendations-stats { width: 100%; }
    .recommendations-stats span { flex: 1; min-width: 0; }
    .recommendations-tools { align-items: stretch; flex-direction: column; }
    .recommendations-search { max-width: none; }
    .recommendations-status-tabs { justify-content: stretch; }
    .recommendations-status-tabs button { flex: 1; padding-inline: 7px; }
    .recommendations-footer { align-items: stretch; flex-direction: column; }
  }
</style>
