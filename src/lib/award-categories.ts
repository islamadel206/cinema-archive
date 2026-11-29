export interface OscarCategory {
  key: string;
  name: string;
  english: string;
  description: string;
  latestWinner: { work: string; recipients: string } | null;
}

export interface OscarRecognitionItem {
  id: string;
  organization: string;
  category: string;
  year: number | null;
  status: 'win' | 'award' | 'nomination';
  recipients?: Array<{
    id?: string;
    name: string;
    type?: 'person' | 'work';
    status?: 'win' | 'award' | 'nomination';
  }>;
}

export const OSCAR_CATEGORIES: OscarCategory[] = [
  { key: 'picture', name: 'أفضل فيلم', english: 'Best Picture', description: 'تُكرّم الفيلم كعمل متكامل، وتُمنح الجائزة للمنتجين المعتمدين، لا للمخرج وحده.', latestWinner: { work: 'One Battle after Another', recipients: 'Adam Somner، Sara Murphy، Paul Thomas Anderson — المنتجون' } },
  { key: 'director', name: 'أفضل إخراج', english: 'Directing', description: 'تُكرّم الرؤية الإخراجية وقيادة تنفيذ الفيلم وتوجيه الأداء والعناصر الفنية.', latestWinner: { work: 'One Battle after Another', recipients: 'Paul Thomas Anderson — المخرج' } },
  { key: 'actor-leading', name: 'أفضل ممثل – دور رئيسي', english: 'Actor in a Leading Role', description: 'أفضل أداء تمثيلي لرجل في دور رئيسي.', latestWinner: { work: 'Sinners', recipients: 'Michael B. Jordan — الممثل' } },
  { key: 'actress-leading', name: 'أفضل ممثلة – دور رئيسي', english: 'Actress in a Leading Role', description: 'أفضل أداء تمثيلي لامرأة في دور رئيسي.', latestWinner: { work: 'Hamnet', recipients: 'Jessie Buckley — الممثلة' } },
  { key: 'actor-supporting', name: 'أفضل ممثل مساعد', english: 'Actor in a Supporting Role', description: 'أفضل أداء تمثيلي لرجل في دور مساعد.', latestWinner: { work: 'One Battle after Another', recipients: 'Sean Penn — الممثل المساعد' } },
  { key: 'actress-supporting', name: 'أفضل ممثلة مساعدة', english: 'Actress in a Supporting Role', description: 'أفضل أداء تمثيلي لامرأة في دور مساعد.', latestWinner: { work: 'Weapons', recipients: 'Amy Madigan — الممثلة المساعدة' } },
  { key: 'original-screenplay', name: 'أفضل سيناريو أصلي', english: 'Original Screenplay', description: 'سيناريو كُتب أصلًا للفيلم، وليس اقتباسًا مباشرًا من عمل سابق.', latestWinner: { work: 'Sinners', recipients: 'Ryan Coogler — كاتب السيناريو' } },
  { key: 'adapted-screenplay', name: 'أفضل سيناريو مقتبس', english: 'Adapted Screenplay', description: 'سيناريو مبني على رواية أو مسرحية أو كتاب أو مادة منشورة أو عمل سابق.', latestWinner: { work: 'One Battle after Another', recipients: 'Paul Thomas Anderson — كاتب السيناريو المقتبس' } },
  { key: 'cinematography', name: 'أفضل تصوير سينمائي', english: 'Cinematography', description: 'اختيار الكادرات والعدسات وحركة الكاميرا والإضاءة والتكوين البصري للصورة.', latestWinner: { work: 'Sinners', recipients: 'Autumn Durald Arkapaw — مديرة التصوير' } },
  { key: 'film-editing', name: 'أفضل مونتاج', english: 'Film Editing', description: 'اختيار اللقطات وترتيبها وضبط الإيقاع والانتقالات لبناء السرد السينمائي.', latestWinner: { work: 'One Battle after Another', recipients: 'Andy Jurgensen — المونتير' } },
  { key: 'production-design', name: 'أفضل تصميم إنتاج', english: 'Production Design', description: 'تصميم العالم المرئي للفيلم، بما يشمل الديكورات والأماكن والعناصر الفنية؛ ويشمل التكريم تصميم الديكور.', latestWinner: { work: 'Frankenstein', recipients: 'Tamara Deverell — تصميم الإنتاج؛ Shane Vieau — تصميم الديكور' } },
  { key: 'costume-design', name: 'أفضل تصميم أزياء', english: 'Costume Design', description: 'تصميم الملابس والأزياء بما يخدم الشخصيات والزمن والبيئة الدرامية.', latestWinner: { work: 'Frankenstein', recipients: 'Kate Hawley — مصممة الأزياء' } },
  { key: 'makeup-hairstyling', name: 'أفضل مكياج وتصفيف شعر', english: 'Makeup and Hairstyling', description: 'المكياج والتحولات الشكلية وتصفيف الشعر والمؤثرات التجميلية العملية.', latestWinner: { work: 'Frankenstein', recipients: 'Mike Hill، Jordan Samuel، Cliona Furey — فريق المكياج وتصفيف الشعر' } },
  { key: 'visual-effects', name: 'أفضل مؤثرات بصرية', english: 'Visual Effects', description: 'المؤثرات الرقمية والبصرية التي تنشئ أو تعدّل عناصر الصورة غير الممكنة أو الصعبة عمليًا.', latestWinner: { work: 'Avatar: Fire and Ash', recipients: 'Joe Letteri، Richard Baneham، Eric Saindon، Daniel Barrett — فريق المؤثرات البصرية' } },
  { key: 'sound', name: 'أفضل صوت', english: 'Sound', description: 'تسجيل وتصميم ومونتاج ومزج الصوت والحوار والمؤثرات والأجواء الصوتية.', latestWinner: { work: 'F1', recipients: 'Gareth John، Al Nelson، Gwendolyn Yates Whittle، Gary A. Rizzo، Juan Peralta — فريق الصوت' } },
  { key: 'original-score', name: 'أفضل موسيقى تصويرية أصلية', english: 'Original Score', description: 'الموسيقى الأصلية المؤلفة خصيصًا للفيلم، بخلاف الأغاني المنفردة.', latestWinner: { work: 'Sinners', recipients: 'Ludwig Goransson — المؤلف الموسيقي' } },
  { key: 'original-song', name: 'أفضل أغنية أصلية', english: 'Original Song', description: 'أغنية أصلية كُتبت للفيلم وتستوفي شروط الأكاديمية.', latestWinner: { work: 'Golden — KPop Demon Hunters', recipients: 'EJAE، Mark Sonnenblick، Joong Gyu Kwak، Yu Han Lee، Hee Dong Nam، Jeong Hoon Seo، Teddy Park — الموسيقى والكلمات' } },
  { key: 'original-musical', name: 'أفضل عمل موسيقي أصلي', english: 'Original Musical', description: 'تكريم للعمل السينمائي الموسيقي الأصلي وفق شروط هذه الفئة؛ وقد لا تُمنح الجائزة كل عام.', latestWinner: null },
  { key: 'animated-feature', name: 'أفضل فيلم رسوم متحركة طويل', english: 'Animated Feature Film', description: 'أفضل فيلم طويل يعتمد أساسًا على تقنيات التحريك والرسوم المتحركة.', latestWinner: { work: 'KPop Demon Hunters', recipients: 'Maggie Kang، Chris Appelhans، Michelle L.M. Wong — فريق الفيلم الفائز' } },
  { key: 'animated-short', name: 'أفضل فيلم رسوم متحركة قصير', english: 'Animated Short Film', description: 'أفضل فيلم قصير مُنتج بتقنيات الرسوم المتحركة.', latestWinner: { work: 'The Girl Who Cried Pearls', recipients: 'Chris Lavis، Maciek Szczerbowski — مخرجا الفيلم' } },
  { key: 'documentary-feature', name: 'أفضل فيلم وثائقي طويل', english: 'Documentary Feature Film', description: 'أفضل فيلم وثائقي طويل يعالج موضوعًا واقعيًا وفق قواعد الفئة.', latestWinner: { work: 'Mr. Nobody against Putin', recipients: 'David Borenstein، Pavel Talankin، Helle Faber، Alžběta Karásková — فريق الفيلم' } },
  { key: 'documentary-short', name: 'أفضل فيلم وثائقي قصير', english: 'Documentary Short Film', description: 'أفضل عمل وثائقي قصير.', latestWinner: { work: 'All the Empty Rooms', recipients: 'Joshua Seftel، Conall Jones — فريق الفيلم' } },
  { key: 'international-feature', name: 'أفضل فيلم روائي دولي', english: 'International Feature Film', description: 'فيلم روائي طويل ناطق أساسًا بلغة غير الإنجليزية، يقدّمه بلد أو منطقة وفق قواعد الأكاديمية.', latestWinner: { work: 'Sentimental Value', recipients: 'النرويج — البلد الفائز' } },
  { key: 'live-action-short', name: 'أفضل فيلم قصير حي', english: 'Live Action Short Film', description: 'أفضل فيلم قصير يعتمد على التصوير الحي، وليس فئة الأفلام القصيرة المتحركة أو الوثائقية.', latestWinner: { work: 'The Singers؛ Two People Exchanging Saliva', recipients: 'Sam A. Davis، Jack Piatt؛ Alexandre Singh، Natalie Musteata — فوز مشترك' } },
  { key: 'casting', name: 'أفضل اختيار ممثلين (كاستينغ)', english: 'Casting', description: 'تكريم إنجاز اختيار وتكوين طاقم الممثلين المناسبين لشخصيات الفيلم.', latestWinner: { work: 'One Battle after Another', recipients: 'Cassandra Kulukundis — مسؤولة اختيار الممثلين' } }
];

export const OSCAR_LATEST_CEREMONY = {
  number: 98,
  year: 2026,
  sourceUrl: 'https://www.oscars.org/oscars/ceremonies/2026'
};

const RULES: Array<{ test: RegExp; key: string }> = [
  { test: /actor.*support|support.*actor|best supporting actor/, key: 'actor-supporting' },
  { test: /actress.*support|support.*actress|best supporting actress/, key: 'actress-supporting' },
  { test: /actor.*lead|lead.*actor|best actor/, key: 'actor-leading' },
  { test: /actress.*lead|lead.*actress|best actress/, key: 'actress-leading' },
  { test: /best picture|motion picture of the year/, key: 'picture' },
  { test: /directing|best director/, key: 'director' },
  { test: /cinematograph|best photography/, key: 'cinematography' },
  { test: /film edit|editing/, key: 'film-editing' },
  { test: /production design|art direction/, key: 'production-design' },
  { test: /costume design/, key: 'costume-design' },
  { test: /makeup|hair styling|hairstyling/, key: 'makeup-hairstyling' },
  { test: /visual effects|special visual effects/, key: 'visual-effects' },
  { test: /sound/, key: 'sound' },
  { test: /original score|music.*score|scoring/, key: 'original-score' },
  { test: /original song|music.*song/, key: 'original-song' },
  { test: /original musical/, key: 'original-musical' },
  { test: /adapted screenplay|writing.*adapted/, key: 'adapted-screenplay' },
  { test: /original screenplay|writing.*original/, key: 'original-screenplay' },
  { test: /animated feature/, key: 'animated-feature' },
  { test: /animated short/, key: 'animated-short' },
  { test: /documentary.*feature/, key: 'documentary-feature' },
  { test: /documentary.*short/, key: 'documentary-short' },
  { test: /international feature/, key: 'international-feature' },
  { test: /live action short/, key: 'live-action-short' },
  { test: /casting/, key: 'casting' }
];

export function localizeOscarCategory(raw: string): OscarCategory | null {
  const value = String(raw || '').toLowerCase().replace(/[_–—-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const match = RULES.find(rule => rule.test.test(value));
  return match ? OSCAR_CATEGORIES.find(category => category.key === match.key) || null : null;
}

export function awardStatusArabic(status: string): string {
  return status === 'win' || status === 'award' ? 'فوز' : 'ترشيح';
}

export function awardRecipientRole(raw: string, type: 'person' | 'work' | undefined): string {
  const category = localizeOscarCategory(raw);
  if (type === 'work') {
    const workRoles: Record<string, string> = {
      'original-song': 'الأغنية',
      'original-musical': 'العمل الموسيقي',
      'animated-short': 'الفيلم القصير',
      'documentary-short': 'الفيلم الوثائقي القصير',
      'live-action-short': 'الفيلم القصير',
      'documentary-feature': 'الفيلم الوثائقي',
      'animated-feature': 'فيلم الرسوم المتحركة',
      'international-feature': 'الفيلم الدولي'
    };
    return category ? (workRoles[category.key] || 'الفيلم') : 'العمل';
  }
  const roles: Record<string, string> = {
    'actor-leading': 'الممثل', 'actress-leading': 'الممثلة',
    'actor-supporting': 'الممثل المساعد', 'actress-supporting': 'الممثلة المساعدة',
    director: 'المخرج', 'original-screenplay': 'كاتب السيناريو',
    'adapted-screenplay': 'كاتب السيناريو المقتبس', cinematography: 'مدير التصوير',
    'film-editing': 'المونتير', 'production-design': 'مصمم الإنتاج',
    'costume-design': 'مصمم الأزياء', 'makeup-hairstyling': 'فنان المكياج وتصفيف الشعر',
    'visual-effects': 'مسؤول المؤثرات البصرية', sound: 'مسؤول الصوت',
    'original-score': 'المؤلف الموسيقي', 'original-song': 'صاحب الأغنية',
    'original-musical': 'صاحب العمل الموسيقي', picture: 'المنتج', casting: 'مسؤول اختيار الممثلين'
  };
  return category ? (roles[category.key] || 'الفائز أو المرشح') : 'الفائز أو المرشح';
}
