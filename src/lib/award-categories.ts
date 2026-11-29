export interface OscarCategory {
  key: string;
  name: string;
  english: string;
  description: string;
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
  { key: 'picture', name: 'أفضل فيلم', english: 'Best Picture', description: 'تُكرّم الفيلم كعمل متكامل، وتُمنح الجائزة للمنتجين المعتمدين، لا للمخرج وحده.' },
  { key: 'director', name: 'أفضل إخراج', english: 'Directing', description: 'تُكرّم الرؤية الإخراجية وقيادة تنفيذ الفيلم وتوجيه الأداء والعناصر الفنية.' },
  { key: 'actor-leading', name: 'أفضل ممثل – دور رئيسي', english: 'Actor in a Leading Role', description: 'أفضل أداء تمثيلي لرجل في دور رئيسي.' },
  { key: 'actress-leading', name: 'أفضل ممثلة – دور رئيسي', english: 'Actress in a Leading Role', description: 'أفضل أداء تمثيلي لامرأة في دور رئيسي.' },
  { key: 'actor-supporting', name: 'أفضل ممثل مساعد', english: 'Actor in a Supporting Role', description: 'أفضل أداء تمثيلي لرجل في دور مساعد.' },
  { key: 'actress-supporting', name: 'أفضل ممثلة مساعدة', english: 'Actress in a Supporting Role', description: 'أفضل أداء تمثيلي لامرأة في دور مساعد.' },
  { key: 'original-screenplay', name: 'أفضل سيناريو أصلي', english: 'Original Screenplay', description: 'سيناريو كُتب أصلًا للفيلم، وليس اقتباسًا مباشرًا من عمل سابق.' },
  { key: 'adapted-screenplay', name: 'أفضل سيناريو مقتبس', english: 'Adapted Screenplay', description: 'سيناريو مبني على رواية أو مسرحية أو كتاب أو مادة منشورة أو عمل سابق.' },
  { key: 'cinematography', name: 'أفضل تصوير سينمائي', english: 'Cinematography', description: 'اختيار الكادرات والعدسات وحركة الكاميرا والإضاءة والتكوين البصري للصورة.' },
  { key: 'film-editing', name: 'أفضل مونتاج', english: 'Film Editing', description: 'اختيار اللقطات وترتيبها وضبط الإيقاع والانتقالات لبناء السرد السينمائي.' },
  { key: 'production-design', name: 'أفضل تصميم إنتاج', english: 'Production Design', description: 'تصميم العالم المرئي للفيلم، بما يشمل الديكورات والأماكن والعناصر الفنية؛ ويشمل التكريم تصميم الديكور.' },
  { key: 'costume-design', name: 'أفضل تصميم أزياء', english: 'Costume Design', description: 'تصميم الملابس والأزياء بما يخدم الشخصيات والزمن والبيئة الدرامية.' },
  { key: 'makeup-hairstyling', name: 'أفضل مكياج وتصفيف شعر', english: 'Makeup and Hairstyling', description: 'المكياج والتحولات الشكلية وتصفيف الشعر والمؤثرات التجميلية العملية.' },
  { key: 'visual-effects', name: 'أفضل مؤثرات بصرية', english: 'Visual Effects', description: 'المؤثرات الرقمية والبصرية التي تنشئ أو تعدّل عناصر الصورة غير الممكنة أو الصعبة عمليًا.' },
  { key: 'sound', name: 'أفضل صوت', english: 'Sound', description: 'تسجيل وتصميم ومونتاج ومزج الصوت والحوار والمؤثرات والأجواء الصوتية.' },
  { key: 'original-score', name: 'أفضل موسيقى تصويرية أصلية', english: 'Original Score', description: 'الموسيقى الأصلية المؤلفة خصيصًا للفيلم، بخلاف الأغاني المنفردة.' },
  { key: 'original-song', name: 'أفضل أغنية أصلية', english: 'Original Song', description: 'أغنية أصلية كُتبت للفيلم وتستوفي شروط الأكاديمية.' },
  { key: 'original-musical', name: 'أفضل عمل موسيقي أصلي', english: 'Original Musical', description: 'تكريم للعمل السينمائي الموسيقي الأصلي وفق شروط هذه الفئة؛ وقد لا تُمنح الجائزة كل عام.' },
  { key: 'animated-feature', name: 'أفضل فيلم رسوم متحركة طويل', english: 'Animated Feature Film', description: 'أفضل فيلم طويل يعتمد أساسًا على تقنيات التحريك والرسوم المتحركة.' },
  { key: 'animated-short', name: 'أفضل فيلم رسوم متحركة قصير', english: 'Animated Short Film', description: 'أفضل فيلم قصير مُنتج بتقنيات الرسوم المتحركة.' },
  { key: 'documentary-feature', name: 'أفضل فيلم وثائقي طويل', english: 'Documentary Feature Film', description: 'أفضل فيلم وثائقي طويل يعالج موضوعًا واقعيًا وفق قواعد الفئة.' },
  { key: 'documentary-short', name: 'أفضل فيلم وثائقي قصير', english: 'Documentary Short Film', description: 'أفضل عمل وثائقي قصير.' },
  { key: 'international-feature', name: 'أفضل فيلم روائي دولي', english: 'International Feature Film', description: 'فيلم روائي طويل ناطق أساسًا بلغة غير الإنجليزية، يقدّمه بلد أو منطقة وفق قواعد الأكاديمية.' },
  { key: 'live-action-short', name: 'أفضل فيلم قصير حي', english: 'Live Action Short Film', description: 'أفضل فيلم قصير يعتمد على التصوير الحي، وليس فئة الأفلام القصيرة المتحركة أو الوثائقية.' },
  { key: 'casting', name: 'أفضل اختيار ممثلين (كاستينغ)', english: 'Casting', description: 'تكريم إنجاز اختيار وتكوين طاقم الممثلين المناسبين لشخصيات الفيلم.' }
];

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
