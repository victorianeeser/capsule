import type { GarmentKind } from '../ui'

export type Category = 'top' | 'bottom' | 'athletic' | 'outerwear' | 'shoes'
/** Single source of truth for category order across the app. */
export const CATEGORIES: Category[] = ['top', 'bottom', 'athletic', 'outerwear', 'shoes']
export type Warmth = 'light' | 'mid' | 'warm'
export type DressLevel = 'casual' | 'work' | 'going-out' | 'athletic'
export type Context = 'work' | 'weekend' | 'both'
export type ItemStatus = 'active' | 'donate' | 'replace'
export type DayType = 'work' | 'off'
export type Activity = 'Brunch' | 'Errands' | 'Going out' | 'Gym' | 'Lounging' | 'Game day'

export interface Item {
  id: string
  name: string
  brand?: string
  size?: string           // S/M/L or 0–12 for bottoms, 8/9/10 for shoes
  quantity?: number       // how many identical ones you own (e.g. 10 leggings); default 1
  category: Category
  kind?: string           // type within the category (Tank, Long sleeve, Jeans…) — KINDS order is lightest → heaviest
  colors: string[]        // one or more (e.g. Blue + Black)
  materials?: string[]    // what it's made of (Denim, Suede, Knit…)
  tags?: string[]         // your own labels (Interview, Vacation…)
  warmth: Warmth
  dressLevels: DressLevel[]  // one or more (e.g. Work + Going out)
  context: Context
  delicate: boolean
  status: ItemStatus
  tagged: boolean
  imageId?: string        // photo stored on this device (IndexedDB)
  processing?: boolean    // background removal still running
  demoKind?: GarmentKind  // demo items use a silhouette instead of a photo
  sourceName?: string     // original photo filename (used to prefill name/brand)
  swatch?: string         // main color pulled from the photo (hex), for Month → Colors
  createdAt: string
}

/** A piece placed on the Canvas. `key` lets the same piece appear twice (layering, a pair of shoes). */
export interface Placed { itemId: string; key?: string; x: number; y: number; s: number; flip?: boolean }

export interface Outfit { id: string; itemIds: string[]; layout?: Placed[]; isFavorite: boolean; createdAt: string; photoId?: string /* your own photo of the outfit (Snap your outfit) */ }

export interface PlannedOutfit {
  id: string
  date: string            // yyyy-mm-dd
  outfitId: string
  occasion: string        // "Work", "Gym", …
  position: number
  note: string
  suggested?: boolean
  reason?: string
  palette?: string[]      // hand-edited colors for this day's strip (hex); unset = pulled from the photos
}

export interface PlannedDay { date: string; dayType: DayType; activities: Activity[] }
export interface WearEntry { id: string; itemId: string; outfitId?: string; wornOn: string }
export interface Gap { id: string; label: string; category?: Category; source: 'manual' | 'audit' | 'nudge'; detail?: string; resolved: boolean; createdAt: string }
export interface Wish { id: string; name: string; note: string; price: string; imageId?: string; createdAt: string }

export interface Profile {
  onboarded: boolean
  city: string
  lat: number
  lon: number
  unit: 'F' | 'C'
  routine: DayType[]      // index 0 = Sunday … 6 = Saturday
  workHours: string
  repeatDays: number      // don't repeat a piece within N days
  firstPiecesGoal: number
  theme?: 'light' | 'dark' | 'system'   // Settings → Appearance (default light)
  lastBackup?: string     // when a closet file was last saved (Settings → Your data)
}

/** In-progress outfit while moving through Add outfit → Canvas → Details. */
export interface Draft { date: string; itemIds: string[]; layout?: Placed[]; occasion?: string; note?: string; editingId?: string; reason?: string; suggested?: boolean; favoriteId?: string; forOutfits?: boolean /* started from Closet → Outfits: save as a reusable outfit, no date needed */; outfitId?: string /* editing this saved outfit */; returnTo?: string /* where Save goes back to (e.g. Plan your work week) */ }

export interface State {
  version: number         // 2 = Athletic category (2026-12-06); 3 = dark mode default, saved Light switched to Dark once (2026-12-10)
  profile: Profile
  items: Item[]
  outfits: Outfit[]
  planned: PlannedOutfit[]
  days: PlannedDay[]
  wear: WearEntry[]
  gaps: Gap[]
  wishlist: Wish[]
  draft?: Draft
  auditDone: string[]     // item ids reviewed in the current audit pass
  skipped: string[]       // dates marked "No outfit needed"
}

export const CATEGORY_LABEL: Record<Category, string> = { top: 'Tops', bottom: 'Bottoms', athletic: 'Athletic', outerwear: 'Outerwear', shoes: 'Shoes' }
export const CATEGORY_ONE: Record<Category, string> = { top: 'Top', bottom: 'Bottom', athletic: 'Athletic', outerwear: 'Outerwear', shoes: 'Shoes' }
export const DRESS_LABEL: Record<DressLevel, string> = { casual: 'Casual', work: 'Work', 'going-out': 'Going out', athletic: 'Athletic' }
/** The dress levels you can pick on a piece. Casual was removed as a choice (2026-12-08): everyday wear is the default. */
export const PICK_LEVELS: DressLevel[] = ['work', 'going-out', 'athletic']
/**
 * The levels a piece fits, Casual included: a piece is everyday (casual) wear unless it's tagged only Going out
 * and/or Athletic (heels, gym leggings). No level picked = everyday.
 */
export function levelsOf(i: Item): DressLevel[] {
  const picked = i.dressLevels.filter((l) => l !== 'casual')
  return !picked.length || picked.includes('work') ? [...picked, 'casual'] : picked
}
export const WARMTH_LABEL: Record<Warmth, string> = { light: 'Light', mid: 'Mid', warm: 'Warm' }
export const CONTEXT_LABEL: Record<Context, string> = { work: 'Work', weekend: 'Weekend', both: 'Both' }
/** Color tags in rainbow order, then neutrals, metallics and Pattern. (Denim is a material now.) */
export const COLORS = ['White', 'Cream', 'Tan', 'Red', 'Burgundy', 'Pink', 'Orange', 'Yellow', 'Gold', 'Green', 'Dark green', 'Olive', 'Teal', 'Light blue', 'Blue', 'Navy', 'Lavender', 'Purple', 'Brown', 'Gray', 'Silver', 'Black', 'Pattern']
/** What a piece is made of (multi-select). Delicate ones turn on "Delicate" (skipped on rainy days). */
export const MATERIALS = ['Cotton', 'Denim', 'Knit', 'Wool', 'Cashmere', 'Linen', 'Silk', 'Satin', 'Leather', 'Suede', 'Corduroy', 'Velvet', 'Fleece', 'Nylon']
export const DELICATE_MATERIALS = ['Suede', 'Silk', 'Satin', 'Velvet', 'Cashmere']
/** Size choices by category. */
export const SIZES_FOR = (c: Category): string[] => (c === 'shoes' ? ['8', '9', '10'] : ['S', 'M', 'L'])
/** Bottoms also come in number sizes (jeans 2 4 6 8 …). */
export const NUMBER_SIZES_FOR = (c: Category): string[] => (c === 'bottom' ? ['0', '2', '4', '6'] : [])
/** Types within each category, lightest → heaviest. Closet → Sort by Color walks them in this order inside each color. */
export const KINDS: Record<Category, string[]> = {
  top: ['Tank', 'Short sleeve', 'Long sleeve', 'Blouse', 'Sweater'],
  bottom: ['Skirt', 'Pants', 'Jeans'],
  athletic: ['Tank', 'Short sleeve', 'Long sleeve', 'Shorts', 'Leggings', 'Sweatpants'],
  outerwear: ['Vest', 'Blazer', 'Jacket', 'Coat', 'Puffer'],
  shoes: ['Sandals', 'Flats', 'Sneakers', 'Heels', 'Boots'],
}
/** Words in a piece's name that give away its type, for pieces you haven't picked one for. */
const KIND_WORDS: Record<Category, [RegExp, string][]> = {
  top: [[/sweater|cardi|knit|crewneck|pullover|hood|turtle|sweatshirt/, 'Sweater'], [/tank|cami|halter|tube/, 'Tank'], [/blouse|button.?(down|up)|peasant/, 'Blouse'], [/long ?sleeve|button|shirt jacket|oxford|henley/, 'Long sleeve'], [/tee|t-shirt|short ?sleeve|polo|baby tee/, 'Short sleeve']],
  bottom: [[/skirt|skort/, 'Skirt'], [/jean|denim/, 'Jeans'], [/pant|trouser|slack|chino|cargo/, 'Pants']],
  athletic: [[/sweat|jogger/, 'Sweatpants'], [/legging|bike short/, 'Leggings'], [/short/, 'Shorts'], [/tank|bra|cami/, 'Tank'], [/long ?sleeve|quarter|zip/, 'Long sleeve'], [/tee|t-shirt|short ?sleeve/, 'Short sleeve']],
  outerwear: [[/puffer|parka|down/, 'Puffer'], [/coat|trench/, 'Coat'], [/blazer/, 'Blazer'], [/vest/, 'Vest'], [/jacket|bomber|shacket/, 'Jacket']],
  shoes: [[/sandal|slide|flip/, 'Sandals'], [/boot/, 'Boots'], [/heel|pump|stiletto/, 'Heels'], [/sneaker|trainer|runner/, 'Sneakers'], [/flat|loafer|ballet|mule/, 'Flats']],
}
/** The piece's type: the one you picked, else a guess from its name. */
export const kindOf = (i: Item): string | undefined => i.kind ?? KIND_WORDS[i.category]?.find(([re]) => re.test(i.name.toLowerCase()))?.[1]
/** Athletic types that are bottoms (the rest — Tank, Short sleeve, Long sleeve — are tops). */
export const ATHLETIC_BOTTOMS = ['Shorts', 'Leggings', 'Sweatpants']
export type Slot = 'top' | 'bottom' | 'outerwear' | 'shoes'
/** Where a piece goes in an outfit: Athletic pieces are a top or a bottom depending on their type. */
export const slotOf = (i: Item): Slot => (i.category === 'athletic' ? (ATHLETIC_BOTTOMS.includes(kindOf(i) ?? '') ? 'bottom' : 'top') : i.category)
export const isSweater = (i: Item) => i.category === 'top' && kindOf(i) === 'Sweater'
/** How the closet is arranged by color: white first, the light neutrals, then the rainbow in the same order as the swatches (red → orange → yellow → green → blue → purple), then dark neutrals. */
export const CLOSET_COLOR_ORDER = COLORS
export const colorText = (i: Item) => i.colors.join(' & ')
/** How each color tag looks as a swatch (Month view → Colors). These are clothing colors, not UI colors. "Pattern" is drawn striped. */
export const SWATCH: Record<string, string> = {
  Red: '#B3202A', Burgundy: '#6E2233', Pink: '#E3A6B4', Orange: '#D9773A', Yellow: '#F2DE8A',
  Green: '#5E7A55', 'Dark green': '#2F4A36', Olive: '#7A7A45', Teal: '#2F7A78', 'Light blue': '#A9C6E3', Blue: '#5B84B1', Navy: '#26334C',
  Lavender: '#B7A7D6', Purple: '#7D5A8C', Brown: '#6B4F3A', Tan: '#C8A97E', Cream: '#EFE6D2', White: '#FFFFFF',
  Gray: '#9C9993', Black: '#1F1C1A', Gold: '#C9A44C', Silver: '#C2C4C7',
  Denim: '#6F8AA8', Mustard: '#C49A2C', // older saved palettes only
}
/** How many pieces a list really is, counting quantities (10 leggings = 10). */
export const countPieces = (items: Item[]) => items.reduce((n, i) => n + Math.max(1, i.quantity ?? 1), 0)
export const ACTIVITIES: Activity[] = ['Brunch', 'Errands', 'Going out', 'Gym', 'Lounging', 'Game day']

/** Fallback silhouette for items without a photo. */
export const KIND_FOR: Record<Slot, GarmentKind> = { top: 'top', bottom: 'bottom', outerwear: 'outerwear', shoes: 'shoes' }

/** Older saved items had a single dressLevel / color — upgrade them on load. */
export function migrateItem(i: Item & { dressLevel?: DressLevel; color?: string }): Item {
  const { dressLevel, color, ...rest } = i
  return {
    ...rest,
    // The Lounge category was removed (2026-12-01): those pieces become Bottoms — retag them if needed.
    // Accessories were removed too (2026-12-01): those pieces become Tops — retag them if needed.
    // Dresses were removed too (2026-12-06): those pieces become Tops.
    // Sweaters became a type of Top (2026-12-06): Top · Sweater.
    category: (rest.category as string) === 'lounge' ? 'bottom' : ['accessory', 'dress', 'sweater'].includes(rest.category as string) ? 'top' : rest.category,
    kind: (rest.category as string) === 'sweater' ? 'Sweater' : rest.kind,
    // Casual is no longer a choice (2026-12-08): it's dropped from saved pieces; everyday wear is the default (see levelsOf).
    dressLevels: (Array.isArray(i.dressLevels) ? i.dressLevels : dressLevel ? [dressLevel] : []).filter((l) => l !== 'casual'),
    // "Denim" used to be a color: it becomes Blue + the Denim material. "Mustard" was removed (2026-12-01): it becomes Gold.
    colors: (Array.isArray(i.colors) ? i.colors : color ? [color] : []).map((c) => (c === 'Denim' ? 'Blue' : c === 'Mustard' ? 'Gold' : c)).filter((c, n, a) => a.indexOf(c) === n),
    materials: i.materials ?? ((Array.isArray(i.colors) ? i.colors : [color]).includes('Denim') ? ['Denim'] : undefined),
  }
}

/**
 * One-time move (state version 2, 2026-12-06): Athletic became its own category. Tops and bottoms tagged dress level
 * Athletic, plus shorts, leggings and sweatpants, move to Athletic (keeping their type). Sweaters stay Tops.
 */
export function moveToAthletic(i: Item): Item {
  const n = i.name.toLowerCase()
  if (i.category === 'bottom') {
    const k = i.kind && ATHLETIC_BOTTOMS.includes(i.kind) ? i.kind : i.kind ? undefined
      : /sweat|jogger/.test(n) ? 'Sweatpants' : /legging|bike short/.test(n) ? 'Leggings' : /short/.test(n) ? 'Shorts' : undefined
    if (k) return { ...i, category: 'athletic', kind: k }
    if (i.dressLevels.includes('athletic') && !['Jeans', 'Skirt'].includes(kindOf(i) ?? '')) return { ...i, category: 'athletic', kind: undefined }
  }
  if (i.category === 'top' && i.dressLevels.includes('athletic')) {
    const k = kindOf(i)
    if (k !== 'Sweater') return { ...i, category: 'athletic', kind: k }
  }
  return i
}
