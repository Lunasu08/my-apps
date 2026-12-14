import { getLevelThreshold, MAX_LEVEL } from '@/src/domain';
import type {
  AvatarItem,
  BadgeDefinition,
  CashPurposeOption,
  LevelDefinition,
  NonCashRewardOption,
  SubscriptionPlan,
  TaskLibraryTemplate,
} from '@/src/types/domain';

/**
 * §13. Анхдагч даалгаврын сан (тогтмол мөнгөн үнэ агуулахгүй).
 */
export const DEFAULT_TASK_LIBRARY: readonly TaskLibraryTemplate[] = [
  {
    code: 'make_bed',
    title: 'Ор засах',
    description: 'Өглөө боссоны дараа ор дэрээ цэвэрхэн хурааж засах',
    icon: 'bed',
    category: 'chore',
    suggestedRecurrence: 'daily',
    requiresPhoto: true,
    minAge: 6,
  },
  {
    code: 'brush_teeth',
    title: 'Шүдээ угаах',
    description: 'Өглөө ба орой шүдээ тогтмол угаах',
    icon: 'sparkles',
    category: 'self_care',
    suggestedRecurrence: 'daily',
    requiresPhoto: false,
    minAge: 6,
  },
  {
    code: 'eat_breakfast',
    title: 'Өглөөний цайгаа уух',
    description: 'Хичээлдээ гарахын өмнө өглөөний цайгаа бүрэн уух',
    icon: 'coffee',
    category: 'self_care',
    suggestedRecurrence: 'daily',
    requiresPhoto: false,
    minAge: 6,
  },
  {
    code: 'eat_dinner',
    title: 'Оройн хоолоо идэх',
    description: 'Оройн хоолоо гэр бүлтэйгээ хамт амтархан идэх',
    icon: 'utensils',
    category: 'self_care',
    suggestedRecurrence: 'daily',
    requiresPhoto: false,
    minAge: 6,
  },
  {
    code: 'clear_dishes',
    title: 'Аяга таваг хураах',
    description: 'Хоол идсэний дараа аяга, тавгаа угаалтуур руу хураах',
    icon: 'plates',
    category: 'chore',
    suggestedRecurrence: 'daily',
    requiresPhoto: true,
    minAge: 6,
  },
  {
    code: 'fold_clothes',
    title: 'Хувцсаа эвхэх',
    description: 'Цэвэр болон тайлсан хувцсаа нямбай эвхэж шүүгээнд хийх',
    icon: 'shirt',
    category: 'chore',
    suggestedRecurrence: 'daily',
    requiresPhoto: true,
    minAge: 7,
  },
  {
    code: 'tidy_room',
    title: 'Өрөөгөө цэгцлэх',
    description: 'Тоглоом, ном, бичгийн ширээгээ цэвэр цэгцтэй байлгах',
    icon: 'home',
    category: 'chore',
    suggestedRecurrence: 'daily',
    requiresPhoto: true,
    minAge: 6,
  },
  {
    code: 'do_homework',
    title: 'Гэрийн даалгавраа хийх',
    description: 'Өдрийн хичээлийн гэрийн даалгавраа анхааралтай хийж дуусгах',
    icon: 'book_open',
    category: 'study',
    suggestedRecurrence: 'weekdays',
    requiresPhoto: true,
    minAge: 6,
  },
  {
    code: 'read_20_min',
    title: '20 минут ном унших',
    description: 'Сонирхолтой номоо 20 минут тасралтгүй унших',
    icon: 'book',
    category: 'study',
    suggestedRecurrence: 'daily',
    requiresPhoto: false,
    minAge: 6,
  },
  {
    code: 'take_out_trash',
    title: 'Хогоо гаргах',
    description: 'Гэрийн жижиг хогийн уутыг аюулгүйгээр гаргаж хаях',
    icon: 'trash',
    category: 'chore',
    suggestedRecurrence: 'selected_days',
    requiresPhoto: false,
    minAge: 8,
  },
  {
    code: 'feed_pet',
    title: 'Тэжээвэр амьтнаа хооллох',
    description: 'Гэрийн тэжээвэр амьтандаа цагт нь хоол, цэвэр ус өгөх',
    icon: 'paw',
    category: 'help',
    suggestedRecurrence: 'daily',
    requiresPhoto: true,
    minAge: 7,
  },
  {
    code: 'help_family',
    title: 'Гэр бүлийн хүндээ туслах',
    description: 'Ээж, аав, эмээ, өвөө болон дүүдээ сайхан сэтгэлээр туслах',
    icon: 'heart',
    category: 'help',
    suggestedRecurrence: 'daily',
    requiresPhoto: false,
    minAge: 6,
  },
];

/**
 * Мөнгө авах хүсэлтийн зориулалтын анхдагч сонголтууд.
 */
export const DEFAULT_CASH_PURPOSES: readonly CashPurposeOption[] = [
  { code: 'pocket_money', label: 'Халаасны мөнгө', icon: 'wallet' },
  { code: 'snacks_treat', label: 'Амттан болон уух зүйл авах', icon: 'cookie' },
  { code: 'school_supplies', label: 'Ном, бичгийн хэрэгсэл авах', icon: 'pencil' },
  { code: 'toy_game', label: 'Тоглоом, эд зүйл авах', icon: 'gamepad' },
  { code: 'gift', label: 'Хүнд бэлэг авах', icon: 'gift' },
  { code: 'savings_box', label: 'Гахайн хуримтлалдаа хийх', icon: 'piggy_bank' },
  { code: 'other', label: 'Бусад зориулалт', icon: 'more' },
];

/**
 * §4.4. Мөнгөн бус (эрхийн) урамшууллын анхдагч төрлүүд.
 */
export const DEFAULT_NON_CASH_REWARDS: readonly NonCashRewardOption[] = [
  {
    code: 'screen_time',
    label: 'Утас/тоглоомын нэмэлт цаг',
    description: 'Дэлгэцийн нэмэлт цагаар тоглох эсвэл хүүхэлдэйн кино үзэх эрх',
    icon: 'clock',
  },
  {
    code: 'cinema',
    label: 'Кино үзэх',
    description: 'Гэр бүлээрээ эсвэл дуртай киногоо театрт үзэх',
    icon: 'film',
  },
  {
    code: 'zoo',
    label: 'Амьтны хүрээлэн үзэх',
    description: 'Амралтын өдрөөр амьтны хүрээлэнд зугаалах',
    icon: 'trees',
  },
  {
    code: 'arcade',
    label: 'Тоглоомын газар орох',
    description: 'Хүүхдийн тоглоомын төвд тоглох эрх',
    icon: 'sparkles',
  },
  {
    code: 'shopping',
    label: 'Дэлгүүр хэсэх',
    description: 'Хүссэн зүйлээ хамтдаа очиж сонгох',
    icon: 'shopping_bag',
  },
  {
    code: 'dining_out',
    label: 'Гадуур хооллох',
    description: 'Дуртай газартаа гэр бүлээрээ хооллох',
    icon: 'utensils',
  },
  {
    code: 'new_place',
    label: 'Шинэ газар үзэх',
    description: 'Музей, үзэсгэлэн эсвэл шинэ газар руу аялах',
    icon: 'compass',
  },
];

/**
 * §8. Анхны тэмдгүүд (15-аас дээш — 17 тэмдэг).
 */
export const DEFAULT_BADGES: readonly BadgeDefinition[] = [
  {
    id: 'badge_first_task',
    code: 'first_task',
    title: 'Анхны баатар',
    description: 'Анхны даалгавраа амжилттай батлуулсан',
    icon: 'shield',
  },
  {
    id: 'badge_five_tasks',
    code: 'five_tasks',
    title: '5 даалгавар',
    description: 'Нийт 5 даалгавар амжилттай батлуулсан',
    icon: 'check_circle',
  },
  {
    id: 'badge_ten_tasks',
    code: 'ten_tasks',
    title: '10 даалгаврын эзэн',
    description: 'Нийт 10 даалгавар амжилттай батлуулсан',
    icon: 'medal',
  },
  {
    id: 'badge_twentyfive_tasks',
    code: 'twentyfive_tasks',
    title: '25 даалгаврын тууштай',
    description: 'Нийт 25 даалгавар амжилттай батлуулсан',
    icon: 'award',
  },
  {
    id: 'badge_fifty_tasks',
    code: 'fifty_tasks',
    title: '50 даалгаврын аварга',
    description: 'Нийт 50 даалгавар амжилттай батлуулсан',
    icon: 'trophy',
  },
  {
    id: 'badge_hundred_tasks',
    code: 'hundred_tasks',
    title: '100 даалгаврын домог',
    description: 'Нийт 100 даалгавар амжилттай батлуулсан',
    icon: 'crown',
  },
  {
    id: 'badge_three_days_streak',
    code: 'three_days_streak',
    title: '3 хоногийн цуврал',
    description: '3 өдөр дараалан даалгаварт идэвхтэй оролцсон',
    icon: 'flame',
  },
  {
    id: 'badge_seven_days_active',
    code: 'seven_days_active',
    title: '7 хоногийн хичээнгүй',
    description: '7 өдөр даалгаварт идэвхтэй оролцсон',
    icon: 'calendar',
  },
  {
    id: 'badge_fourteen_days_streak',
    code: 'fourteen_days_streak',
    title: '14 хоногийн тууштай',
    description: '14 өдөр тасралтгүй хичээнгүй оролцсон',
    icon: 'compass',
  },
  {
    id: 'badge_thirty_days_streak',
    code: 'thirty_days_streak',
    title: '30 хоногийн гавьяа',
    description: '30 өдөр даалгавар тогтмол хийсэн',
    icon: 'sun',
  },
  {
    id: 'badge_first_record',
    code: 'first_record',
    title: 'Анхны рекорд',
    description: 'Өдрийн орлогын шинэ рекорд тогтоосон',
    icon: 'flame',
  },
  {
    id: 'badge_three_records',
    code: 'three_records',
    title: '3 удаагийн рекорд',
    description: 'Өдрийн рекордоо 3 удаа шинэчлэн эвдсэн',
    icon: 'trending_up',
  },
  {
    id: 'badge_five_excellent',
    code: 'five_excellent',
    title: 'Маш сайн үлгэрч',
    description: '5 даалгаварт «Маш сайн» үнэлгээ авсан',
    icon: 'sparkles',
  },
  {
    id: 'badge_ten_stars',
    code: 'ten_stars',
    title: '10 од цуглуулагч',
    description: 'Нийт 10 од хуримтлуулсан',
    icon: 'star',
  },
  {
    id: 'badge_fifty_stars',
    code: 'fifty_stars',
    title: '50 одны гэрэл',
    description: 'Нийт 50 од хуримтлуулсан',
    icon: 'stars',
  },
  {
    id: 'badge_first_wish',
    code: 'first_wish',
    title: 'Анхны хүсэл',
    description: 'Хуримтлалаараа анхны хүслээ биелүүлж авсан',
    icon: 'heart',
  },
  {
    id: 'badge_five_wishes',
    code: 'five_wishes',
    title: '5 хүслийн биелэл',
    description: '5 хүслээ хуримтлалаараа биелүүлсэн',
    icon: 'gift',
  },
];

const LEVEL_RANK_TITLES = [
  'Эхлэн суралцагч',
  'Туслах баатар',
  'Цэгцтэй од',
  'Шаргуу судлаач',
  'Найдвартай анд',
  'Зоригт баатар',
  'Үлгэр жишээч',
  'Ахлах туслагч',
  'Алтан гар',
  'Гэрийн аварга',
] as const;

export function getLevelTitle(level: number): string {
  if (level <= 1) return LEVEL_RANK_TITLES[0];
  const tierIndex = Math.min(
    LEVEL_RANK_TITLES.length - 1,
    Math.floor((level - 1) / 5),
  );
  return `${LEVEL_RANK_TITLES[tierIndex]} (${level}-р түвшин)`;
}

export const DEFAULT_LEVELS: readonly LevelDefinition[] = Array.from(
  { length: MAX_LEVEL },
  (_, index) => {
    const level = index + 1;
    return {
      level,
      title: getLevelTitle(level),
      minStars: getLevelThreshold(level),
    };
  },
);

/**
 * §8. Аватарын гоёл (түвшин/тэмдгээр нээгдэнэ — SVG/emoji, гадны сангүй).
 */
export const DEFAULT_AVATAR_ITEMS: readonly AvatarItem[] = [
  {
    id: 'avatar_outfit_starter',
    slot: 'outfit',
    title: 'Ногоон баатрын нөмрөг',
    preview: '🦸',
    unlockLevel: 1,
  },
  {
    id: 'avatar_outfit_scout',
    slot: 'outfit',
    title: 'Аялагчийн хантааз',
    preview: '🦺',
    unlockLevel: 2,
  },
  {
    id: 'avatar_outfit_royal',
    slot: 'outfit',
    title: 'Аваргын алтан нөмрөг',
    preview: '🏅',
    unlockLevel: 5,
  },
  {
    id: 'avatar_hat_star',
    slot: 'hat',
    title: 'Одтой малгай',
    preview: '🧢',
    unlockLevel: 2,
  },
  {
    id: 'avatar_hat_explorer',
    slot: 'hat',
    title: 'Судлаачийн малгай',
    preview: '👒',
    unlockLevel: 3,
    requiredBadgeCode: 'three_days_streak',
  },
  {
    id: 'avatar_hat_crown',
    slot: 'hat',
    title: 'Рекордын титэм',
    preview: '👑',
    unlockLevel: 4,
    requiredBadgeCode: 'first_record',
  },
  {
    id: 'avatar_frame_teal',
    slot: 'frame',
    title: 'Номин хүрээ',
    preview: '💠',
    unlockLevel: 1,
  },
  {
    id: 'avatar_frame_gold',
    slot: 'frame',
    title: 'Алтан хүрээ',
    preview: '🌟',
    unlockLevel: 3,
  },
  {
    id: 'avatar_frame_aurora',
    slot: 'frame',
    title: 'Гэрэлт туяа хүрээ',
    preview: '✨',
    unlockLevel: 4,
    requiredBadgeCode: 'five_excellent',
  },
  {
    id: 'avatar_bg_steppe',
    slot: 'background',
    title: 'Талын хөх тэнгэр',
    preview: '🏔️',
    unlockLevel: 1,
  },
  {
    id: 'avatar_bg_sunrise',
    slot: 'background',
    title: 'Өглөөний нар дэвсгэр',
    preview: '🌅',
    unlockLevel: 2,
    requiredBadgeCode: 'first_task',
  },
  {
    id: 'avatar_bg_starlight',
    slot: 'background',
    title: 'Оддын шөнө дэвсгэр',
    preview: '🌌',
    unlockLevel: 5,
    requiredBadgeCode: 'fifty_stars',
  },
];

/**
 * §20.1 / §20.4. Сарын захиалгын багц (үнэ нь админ тохируулаагүй үед null).
 */
export const DEFAULT_SUBSCRIPTION_PLANS: readonly SubscriptionPlan[] = [
  {
    id: 'plan_family_monthly',
    code: 'family_monthly',
    name: 'Гэр бүлийн сарын багц',
    priceMnt: null,
    currency: 'MNT',
    billingInterval: 'month',
    maxChildren: 5,
    maxGuardians: 4,
    features: [
      'Хязгааргүй даалгавар ба давтамжийн тохиргоо',
      'Зурагтай илгээлт ба өдрийн хаалтын автомат тооцоо',
      'Хүүхэд бүрийн хэтэвч, хүслийн жагсаалт, од ба тэмдэг',
      'Гэр бүлийн 1 онооны ханш ба аудитын бүрэн тайлан',
    ],
    isActive: true,
  },
];
