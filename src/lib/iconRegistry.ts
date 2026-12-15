import type { LucideIcon } from 'lucide-react'
import {
  Award,
  Baby,
  Banknote,
  Bike,
  BookOpen,
  Briefcase,
  Bus,
  Cake,
  Camera,
  Car,
  Coffee,
  Coins,
  Compass,
  CreditCard,
  CupSoda,
  Droplets,
  Dumbbell,
  Film,
  Flame,
  Flower2,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  Heart,
  HeartPulse,
  Home,
  Key,
  Landmark,
  Laptop,
  Music,
  Package,
  Palette,
  PawPrint,
  PiggyBank,
  Pill,
  Pizza,
  Plane,
  Receipt,
  Shield,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sofa,
  Sparkles,
  Star,
  Stethoscope,
  Sun,
  Tag,
  Train,
  Trees,
  TrendingUp,
  Tv,
  Umbrella,
  Users,
  Utensils,
  Wallet,
  Watch,
  Wifi,
  Wrench,
  Zap,
} from 'lucide-react'
import type { Category, Transaction } from '../types/models'

export type IconGroupId =
  | 'all'
  | 'food'
  | 'transport'
  | 'shopping'
  | 'bills'
  | 'health'
  | 'fun'
  | 'finance'
  | 'people'

export interface IconGroupMeta {
  id: IconGroupId
  labelId: string
  labelEn: string
}

export const ICON_GROUPS: IconGroupMeta[] = [
  { id: 'all', labelId: 'Semua', labelEn: 'All' },
  { id: 'food', labelId: 'Makan', labelEn: 'Food' },
  { id: 'transport', labelId: 'Transport', labelEn: 'Transport' },
  { id: 'shopping', labelId: 'Belanja', labelEn: 'Shopping' },
  { id: 'bills', labelId: 'Tagihan', labelEn: 'Bills & Home' },
  { id: 'health', labelId: 'Kesehatan', labelEn: 'Health' },
  { id: 'fun', labelId: 'Hobi', labelEn: 'Lifestyle' },
  { id: 'finance', labelId: 'Keuangan', labelEn: 'Finance' },
  { id: 'people', labelId: 'Keluarga', labelEn: 'People' },
]

export interface IconCatalogItem {
  id: string
  Icon: LucideIcon
  group: Exclude<IconGroupId, 'all'>
  labelId: string
  labelEn: string
  keywords: string
}

export const ICON_CATALOG: IconCatalogItem[] = [
  // Food & Drink
  { id: 'utensils', Icon: Utensils, group: 'food', labelId: 'Makan', labelEn: 'Dining', keywords: 'makan food restoran warteg kuliner lunch dinner sarapan' },
  { id: 'coffee', Icon: Coffee, group: 'food', labelId: 'Kopi', labelEn: 'Coffee', keywords: 'kopi coffee ngopi cafe nongkrong starbucks kenangan' },
  { id: 'cup-soda', Icon: CupSoda, group: 'food', labelId: 'Minuman', labelEn: 'Drinks', keywords: 'boba minuman es teh jus drink matcha' },
  { id: 'pizza', Icon: Pizza, group: 'food', labelId: 'Jajan', labelEn: 'Snacks', keywords: 'jajan snack pizza fastfood cemilan gofood grabfood' },
  { id: 'cake', Icon: Cake, group: 'food', labelId: 'Kue', labelEn: 'Bakery', keywords: 'kue cake ulang tahun bakery roti dessert' },

  // Transport & Travel
  { id: 'car', Icon: Car, group: 'transport', labelId: 'Mobil', labelEn: 'Car', keywords: 'mobil car tol parkir gocar grabcar taksi' },
  { id: 'bike', Icon: Bike, group: 'transport', labelId: 'Motor', labelEn: 'Bike', keywords: 'motor ojol gojek grab sepeda bike' },
  { id: 'bus', Icon: Bus, group: 'transport', labelId: 'Bus', labelEn: 'Bus', keywords: 'bus transjakarta angkot transport umum' },
  { id: 'train', Icon: Train, group: 'transport', labelId: 'Kereta', labelEn: 'Train', keywords: 'kereta krl mrt lrt kai train commuter' },
  { id: 'fuel', Icon: Fuel, group: 'transport', labelId: 'Bensin', labelEn: 'Fuel', keywords: 'bensin bbm spbu pertamina shell fuel gas' },
  { id: 'plane', Icon: Plane, group: 'transport', labelId: 'Pesawat', labelEn: 'Flight', keywords: 'pesawat flight mudik liburan travel tiket' },
  { id: 'compass', Icon: Compass, group: 'transport', labelId: 'Wisata', labelEn: 'Explore', keywords: 'wisata liburan trip healing jalan' },

  // Shopping & Style
  { id: 'shopping-bag', Icon: ShoppingBag, group: 'shopping', labelId: 'Belanja', labelEn: 'Shopping', keywords: 'belanja shopping mall tokped shopee lazada' },
  { id: 'shopping-cart', Icon: ShoppingCart, group: 'shopping', labelId: 'Groceries', labelEn: 'Groceries', keywords: 'groceries supermarket pasar bulanan alfamart indomaret' },
  { id: 'shirt', Icon: Shirt, group: 'shopping', labelId: 'Pakaian', labelEn: 'Apparel', keywords: 'baju pakaian fashion baju sepatu laundry' },
  { id: 'watch', Icon: Watch, group: 'shopping', labelId: 'Aksesoris', labelEn: 'Accessories', keywords: 'jam aksesoris perhiasan watch gadget' },
  { id: 'package', Icon: Package, group: 'shopping', labelId: 'Paket', labelEn: 'Delivery', keywords: 'paket ongkir kirim kurir online' },
  { id: 'tag', Icon: Tag, group: 'shopping', labelId: 'Promo', labelEn: 'Deals', keywords: 'tag kategori label promo diskon' },

  // Bills & Home
  { id: 'zap', Icon: Zap, group: 'bills', labelId: 'Listrik', labelEn: 'Electricity', keywords: 'listrik pln token tagihan bills utilitas' },
  { id: 'wifi', Icon: Wifi, group: 'bills', labelId: 'Internet', labelEn: 'Internet', keywords: 'wifi internet indihome biznet kuota' },
  { id: 'smartphone', Icon: Smartphone, group: 'bills', labelId: 'Pulsa', labelEn: 'Phone', keywords: 'pulsa hp ponsel paket data telkomsel xl' },
  { id: 'droplets', Icon: Droplets, group: 'bills', labelId: 'Air', labelEn: 'Water', keywords: 'air pdam galon aqua minum' },
  { id: 'flame', Icon: Flame, group: 'bills', labelId: 'Gas', labelEn: 'Gas', keywords: 'gas lpg dapur masak kompor' },
  { id: 'home', Icon: Home, group: 'bills', labelId: 'Rumah', labelEn: 'Home', keywords: 'rumah kos sewa kontrakan kpr ipl' },
  { id: 'key', Icon: Key, group: 'bills', labelId: 'Sewa', labelEn: 'Rent', keywords: 'sewa kos apartemen kunci rent' },
  { id: 'sofa', Icon: Sofa, group: 'bills', labelId: 'Perabot', labelEn: 'Furniture', keywords: 'sofa perabot furniture dekorasi ikea' },
  { id: 'wrench', Icon: Wrench, group: 'bills', labelId: 'Servis', labelEn: 'Maintenance', keywords: 'servis bengkel reparasi perawatan tukang' },
  { id: 'tv', Icon: Tv, group: 'bills', labelId: 'Langganan', labelEn: 'Streaming', keywords: 'netflix spotify youtube tv langganan subscription' },

  // Health & Wellness
  { id: 'heart-pulse', Icon: HeartPulse, group: 'health', labelId: 'Kesehatan', labelEn: 'Health', keywords: 'kesehatan bpjs asuransi dokter health' },
  { id: 'pill', Icon: Pill, group: 'health', labelId: 'Obat', labelEn: 'Medicine', keywords: 'obat apotek vitamin suplemen farmasi' },
  { id: 'stethoscope', Icon: Stethoscope, group: 'health', labelId: 'Klinik', labelEn: 'Clinic', keywords: 'dokter klinik rumah sakit gigi checkup' },
  { id: 'dumbbell', Icon: Dumbbell, group: 'health', labelId: 'Olahraga', labelEn: 'Fitness', keywords: 'gym fitness olahraga lari padel badminton' },
  { id: 'sun', Icon: Sun, group: 'health', labelId: 'Skincare', labelEn: 'Self-Care', keywords: 'skincare salon potong rambut spa perawatan' },
  { id: 'umbrella', Icon: Umbrella, group: 'health', labelId: 'Asuransi', labelEn: 'Insurance', keywords: 'asuransi proteksi perlindungan insurance' },

  // Lifestyle, Hobbies & Education
  { id: 'gamepad-2', Icon: Gamepad2, group: 'fun', labelId: 'Hiburan', labelEn: 'Gaming', keywords: 'hiburan game topup steam playstation fun' },
  { id: 'film', Icon: Film, group: 'fun', labelId: 'Bioskop', labelEn: 'Movies', keywords: 'film bioskop nonton xxi cgv cinema' },
  { id: 'music', Icon: Music, group: 'fun', labelId: 'Musik', labelEn: 'Music', keywords: 'musik konser spotify alat musik' },
  { id: 'camera', Icon: Camera, group: 'fun', labelId: 'Foto', labelEn: 'Photo', keywords: 'kamera foto hobi konten studio' },
  { id: 'book-open', Icon: BookOpen, group: 'fun', labelId: 'Buku', labelEn: 'Books', keywords: 'buku baca belajar gramedia kursus' },
  { id: 'graduation-cap', Icon: GraduationCap, group: 'fun', labelId: 'Pendidikan', labelEn: 'Education', keywords: 'sekolah kuliah spp kursus pendidikan anak' },
  { id: 'palette', Icon: Palette, group: 'fun', labelId: 'Kreatif', labelEn: 'Creative', keywords: 'seni desain kreatif craft hobi' },
  { id: 'trees', Icon: Trees, group: 'fun', labelId: 'Alam', labelEn: 'Outdoor', keywords: 'camping gunung pantai taman outdoor' },

  // Finance, Work & Savings
  { id: 'wallet', Icon: Wallet, group: 'finance', labelId: 'Dompet', labelEn: 'Wallet', keywords: 'dompet utama cash tunai saldo wallet' },
  { id: 'piggy-bank', Icon: PiggyBank, group: 'finance', labelId: 'Tabungan', labelEn: 'Savings', keywords: 'tabungan darurat simpanan goal target' },
  { id: 'landmark', Icon: Landmark, group: 'finance', labelId: 'Bank', labelEn: 'Bank', keywords: 'bank bca mandiri bri jago pajak stnk' },
  { id: 'trending-up', Icon: TrendingUp, group: 'finance', labelId: 'Investasi', labelEn: 'Investment', keywords: 'investasi saham reksadana rdpu sbn emas bibit' },
  { id: 'briefcase', Icon: Briefcase, group: 'finance', labelId: 'Gaji', labelEn: 'Salary', keywords: 'gaji kerja kantor bisnis salary income' },
  { id: 'laptop', Icon: Laptop, group: 'finance', labelId: 'Freelance', labelEn: 'Freelance', keywords: 'freelance proyek laptop kerja sampingan' },
  { id: 'credit-card', Icon: CreditCard, group: 'finance', labelId: 'Kartu', labelEn: 'Card', keywords: 'kartu kredit debit cicilan cc' },
  { id: 'coins', Icon: Coins, group: 'finance', labelId: 'Koin', labelEn: 'Coins', keywords: 'koin receh cashback poin' },
  { id: 'banknote', Icon: Banknote, group: 'finance', labelId: 'Tunai', labelEn: 'Cash', keywords: 'uang tunai cash gajian transfer' },
  { id: 'receipt', Icon: Receipt, group: 'finance', labelId: 'Struk', labelEn: 'Bills', keywords: 'struk nota pajak admin biaya' },
  { id: 'shield', Icon: Shield, group: 'finance', labelId: 'Darurat', labelEn: 'Emergency', keywords: 'dana darurat aman runway emergency' },
  { id: 'award', Icon: Award, group: 'finance', labelId: 'Bonus', labelEn: 'Bonus', keywords: 'bonus thr insentif hadiah reward' },

  // People, Couple & Giving
  { id: 'heart', Icon: Heart, group: 'people', labelId: 'Pasangan', labelEn: 'Couple', keywords: 'pasangan date kencan nikah cinta couple' },
  { id: 'users', Icon: Users, group: 'people', labelId: 'Keluarga', labelEn: 'Family', keywords: 'keluarga orang tua bersama patungan family' },
  { id: 'gift', Icon: Gift, group: 'people', labelId: 'Hadiah', labelEn: 'Gift', keywords: 'hadiah kado kondangan hampers lebaran sedekah' },
  { id: 'baby', Icon: Baby, group: 'people', labelId: 'Anak', labelEn: 'Kids', keywords: 'anak bayi susu popok mainan kids' },
  { id: 'paw-print', Icon: PawPrint, group: 'people', labelId: 'Hewan', labelEn: 'Pets', keywords: 'kucing anjing hewan peliharaan pet vet' },
  { id: 'flower-2', Icon: Flower2, group: 'people', labelId: 'Sosial', labelEn: 'Social', keywords: 'bunga sosial amal zakat qurban donasi' },
  { id: 'star', Icon: Star, group: 'people', labelId: 'Favorit', labelEn: 'Favorite', keywords: 'bintang favorit wishlist penting' },
  { id: 'sparkles', Icon: Sparkles, group: 'people', labelId: 'Lainnya', labelEn: 'Other', keywords: 'lainnya umum misc other' },
]

export const ICON_BY_ID: Record<string, IconCatalogItem> = Object.fromEntries(
  ICON_CATALOG.map((item) => [item.id, item]),
)

/**
 * Curated Nusantara-Calm color swatches (muted, high-contrast on light surfaces).
 */
export const ICON_COLOR_SWATCHES = [
  '#0F766E', // Deep Teal-Emerald
  '#15803D', // Forest Green
  '#4338CA', // Royal Indigo
  '#B45309', // Warm Amber
  '#C83E4D', // Muted Crimson
  '#0369A1', // Deep Ocean
  '#334155', // Slate Charcoal
  '#7E22CE', // Deep Plum
  '#C2410C', // Burnt Terracotta
  '#0E7490', // Coastal Cyan
  '#4D7C0F', // Olive Leaf
  '#BE123C', // Berry Red
]

/**
 * Backward-compatible mapping so existing Firestore pockets & categories
 * stored with legacy default emojis automatically upgrade to crisp vectors.
 */
export const LEGACY_EMOJI_TO_ICON: Record<string, string> = {
  '🍽️': 'utensils',
  '🚌': 'bus',
  '🛒': 'shopping-cart',
  '⚡': 'zap',
  '💊': 'pill',
  '🏠': 'home',
  '🎮': 'gamepad-2',
  '✨': 'sparkles',
  '💼': 'briefcase',
  '🎁': 'gift',
  '💻': 'laptop',
  '📈': 'trending-up',
  '🎉': 'award',
  '👛': 'wallet',
  '☕': 'coffee',
  '🧋': 'cup-soda',
  '🛍️': 'shopping-bag',
  '🚗': 'car',
  '✈️': 'plane',
  '💰': 'piggy-bank',
  '🏷️': 'tag',
  '📚': 'book-open',
  '🐾': 'paw-print',
  '💐': 'flower-2',
  '🧾': 'receipt',
  '🕌': 'gift',
  '🛵': 'bike',
  '💌': 'heart',
  '🐄': 'flower-2',
  '🔧': 'wrench',
  '🎒': 'graduation-cap',
}

export type ParsedIcon =
  | { kind: 'vector'; iconId: string; Icon: LucideIcon }
  | { kind: 'mono'; letters: string }
  | { kind: 'emoji'; emoji: string }

export function parseIconValue(raw: string | undefined | null): ParsedIcon {
  const val = (raw || '').trim()
  if (!val) {
    return { kind: 'vector', iconId: 'sparkles', Icon: Sparkles }
  }
  if (val.startsWith('icon:')) {
    const iconId = val.slice(5)
    const found = ICON_BY_ID[iconId]
    if (found) return { kind: 'vector', iconId: found.id, Icon: found.Icon }
    return { kind: 'vector', iconId: 'tag', Icon: Tag }
  }
  if (val.startsWith('mono:')) {
    const letters = val.slice(5).trim().slice(0, 2).toUpperCase() || 'EK'
    return { kind: 'mono', letters }
  }
  const mappedId = LEGACY_EMOJI_TO_ICON[val]
  if (mappedId && ICON_BY_ID[mappedId]) {
    return { kind: 'vector', iconId: mappedId, Icon: ICON_BY_ID[mappedId].Icon }
  }
  return { kind: 'emoji', emoji: val }
}

export function deriveMonogram(label: string, fallback = 'EK'): string {
  const words = label
    .trim()
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase()
  }
  if (words.length === 1 && words[0].length >= 2) {
    return words[0].slice(0, 2).toUpperCase()
  }
  if (words.length === 1) {
    return words[0][0].toUpperCase()
  }
  return fallback
}

export function searchIconItems(
  query: string,
  group: IconGroupId = 'all',
): IconCatalogItem[] {
  const q = query.trim().toLowerCase()
  return ICON_CATALOG.filter((item) => {
    if (group !== 'all' && item.group !== group) return false
    if (!q) return true
    return (
      item.id.includes(q) ||
      item.labelId.toLowerCase().includes(q) ||
      item.labelEn.toLowerCase().includes(q) ||
      item.keywords.includes(q)
    )
  })
}

/**
 * Smart QuickLog category ordering: bubbles frequently used categories
 * from recent transactions to the front while preserving default order for ties.
 */
export function sortCategoriesByUsage(
  categories: Category[],
  transactions: Transaction[],
): Category[] {
  if (transactions.length === 0) return categories
  const counts = new Map<string, number>()
  const recentSlice = transactions.slice(0, 120)
  for (const tx of recentSlice) {
    if (tx.type === 'transfer') continue
    counts.set(tx.categoryId, (counts.get(tx.categoryId) || 0) + 1)
  }
  if (counts.size === 0) return categories

  return [...categories].sort((a, b) => {
    const diff = (counts.get(b.id) || 0) - (counts.get(a.id) || 0)
    return diff
  })
}
