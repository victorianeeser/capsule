import { isSweater, kindOf, slotOf, type Activity, type DayType, type DressLevel, type Item, type Slot, type State } from './types'
import type { DayWeather } from './weather'
import { isRainy, isSnowy } from './weather'
import { addDays, dow, monday } from './dates'

/** The rule-based outfit engine from CLAUDE.md ("Suggestion rules"). No AI. */

export function dayInfo(s: State, date: string): { dayType: DayType; activities: Activity[] } {
  const d = s.days.find((x) => x.date === date)
  return { dayType: d?.dayType ?? s.profile.routine[dow(date)], activities: d?.activities ?? [] }
}

export function occasionLabel(s: State, date: string) {
  const { dayType, activities } = dayInfo(s, date)
  if (dayType === 'work') return 'Work'
  return activities.length ? activities.join(' · ') : 'Off day'
}

/** Wear stats from the log (times worn, last worn date). */
export function wearStats(s: State) {
  const m = new Map<string, { times: number; last?: string }>()
  for (const w of s.wear) {
    const e = m.get(w.itemId) ?? { times: 0 }
    e.times++
    if (!e.last || w.wornOn > e.last) e.last = w.wornOn
    m.set(w.itemId, e)
  }
  return m
}

const RANK: Activity[] = ['Going out', 'Brunch', 'Game day', 'Errands', 'Lounging', 'Gym']
function dressLevels(dayType: DayType, activities: Activity[]): DressLevel[] {
  if (dayType === 'work') return ['work', 'casual']
  const top = RANK.find((a) => activities.includes(a))
  if (top === 'Going out') return ['going-out', 'casual']
  if (top === 'Brunch') return ['casual', 'going-out']
  if (top === 'Gym') return ['athletic', 'casual']
  return ['casual']
}

/**
 * Should Capsule suggest an outfit on its own? Only on work days, or off days where you picked activities —
 * never on a day marked "No outfit needed". You can still ask for one from the Planner.
 */
export function autoSuggests(s: State, date: string) {
  if (s.skipped.includes(date)) return false
  const { dayType, activities } = dayInfo(s, date)
  return dayType === 'work' || activities.length > 0
}

export interface Suggestion { itemIds: string[]; reason: string; missing: string[]; occasion: string }

/** Outfits that will be suggested on earlier, still-unplanned days — so each day of the week gets a different one. */
export interface Ahead { date: string; itemIds: string[] }

export function suggest(s: State, date: string, w: DayWeather | undefined, exclude = new Set<string>(), ahead: Ahead[] = []): Suggestion {
  const { dayType, activities } = dayInfo(s, date)
  const levels = dressLevels(dayType, activities)
  const stats = wearStats(s)
  const rain = isRainy(w) || isSnowy(w)
  const high = w?.high
  const cold = high !== undefined && high < 50
  const hot = high !== undefined && high >= 75

  // Pieces worn (or planned) recently can't repeat; on workdays, nothing repeats within the Mon–Fri week.
  // A piece you own several of (quantity) can be used that many times before it counts as a repeat.
  const uses = new Map<string, Set<string>>() // itemId → dates used
  const use = (id: string, d: string) => { const u = uses.get(id) ?? new Set<string>(); u.add(d); uses.set(id, u) }
  const windowStart = addDays(date, -s.profile.repeatDays)
  for (const e of s.wear) if (e.wornOn >= windowStart && e.wornOn < date) use(e.itemId, e.wornOn)
  // Planned outfits and the suggestions for the days before this one count as used too
  const plannedIds = (p: (typeof s.planned)[number]) => s.outfits.find((o) => o.id === p.outfitId)?.itemIds ?? []
  for (const p of s.planned) if (p.date >= windowStart && p.date < date) plannedIds(p).forEach((i) => use(i, p.date))
  for (const a of ahead) if (a.date >= windowStart && a.date < date) a.itemIds.forEach((i) => use(i, a.date))
  if (dayType === 'work') {
    const mon = monday(date)
    for (const p of s.planned) if (p.date >= mon && p.date < date) plannedIds(p).forEach((i) => use(i, p.date))
    for (const a of ahead) if (a.date >= mon && a.date < date) a.itemIds.forEach((i) => use(i, a.date))
    for (const e of s.wear) if (e.wornOn >= mon && e.wornOn < date) use(e.itemId, e.wornOn)
  }
  const qty = new Map(s.items.map((i) => [i.id, Math.max(1, i.quantity ?? 1)]))
  const recent = new Set([...uses].filter(([id, d]) => d.size >= (qty.get(id) ?? 1)).map(([id]) => id))

  const pool = s.items.filter((i) =>
    i.status === 'active' && i.tagged &&
    !(rain && i.delicate) && !exclude.has(i.id),
  )
  const fresh = pool.filter((i) => !recent.has(i.id))

  const score = (i: Item) => {
    const st = stats.get(i.id)
    const best = Math.min(...i.dressLevels.map((l) => (levels.includes(l) ? levels.indexOf(l) : 9)))
    let sc = (st?.times ?? 0) * 10 + best * 5 // least-worn first, best dress level first
    if (isSweater(i)) sc += cold ? -6 : hot ? 12 : 0 // sweaters on cold days, not hot ones
    if (cold && i.warmth === 'light' && i.category !== 'shoes') sc += 6
    if (hot && i.warmth === 'warm') sc += 6
    if (st?.last) sc -= Math.min(30, (Date.parse(date) - Date.parse(st.last)) / 86400000) / 3
    return sc
  }
  const fits = (i: Item) => i.dressLevels.some((l) => levels.includes(l))
  const pick = (cat: Slot | Slot[], extra?: (i: Item) => boolean): Item | undefined => {
    const cats = Array.isArray(cat) ? cat : [cat]
    const ok = (i: Item) => cats.includes(slotOf(i)) && fits(i) && (!extra || extra(i))
    return [...fresh.filter(ok)].sort((a, b) => score(a) - score(b))[0] ?? [...pool.filter(ok)].sort((a, b) => score(a) - score(b))[0]
  }

  const missing: string[] = []
  const chosen: Item[] = []
  const levelWord = dayType === 'work' ? 'work' : levels[0] === 'going-out' ? 'going-out' : levels[0] === 'athletic' ? 'gym' : 'casual'
  const ok = (slot: Slot) => (i: Item) => slotOf(i) === slot && fits(i)
  // A recent piece or a style clash isn't ruled out — it just loses to any outfit without one.
  const cost = (i: Item) => score(i) + (recent.has(i.id) ? 1000 : 0)

  // The top layer: any top on its own, or a tank with a sweater over it (tanks are for layering, never alone).
  const tops = pool.filter(ok('top'))
  const sweaters = tops.filter(isSweater)
  const uppers: { items: Item[]; cost: number }[] = []
  for (const t of tops) {
    if (!isTank(t)) uppers.push({ items: [t], cost: cost(t) })
    else for (const sw of sweaters) uppers.push({ items: [t, sw], cost: Math.min(cost(t), cost(sw)) - 0.5 }) // the layered look wins over the sweater alone
  }
  if (!uppers.length) for (const t of tops) uppers.push({ items: [t], cost: cost(t) }) // only tanks: better than nothing

  // Best top + bottom pair that follows the style rules (see `clashes`).
  const bottoms = pool.filter(ok('bottom'))
  let best: { items: Item[]; cost: number } | undefined
  for (const u of uppers) for (const b of bottoms) {
    const items = [...u.items, b]
    const c = u.cost + cost(b) + (clashes(items) ? 10000 : 0)
    if (!best || c < best.cost) best = { items, cost: c }
  }
  if (best) chosen.push(...best.items)
  else {
    if (!tops.length) missing.push(`${levelWord} tops`)
    if (!bottoms.length) missing.push(`${levelWord} bottoms`)
    const one = uppers.sort((a, b) => a.cost - b.cost)[0]?.items ?? [...bottoms].sort((a, b) => cost(a) - cost(b)).slice(0, 1)
    chosen.push(...one)
  }
  if (chosen.some(isTank) && !chosen.some(isSweater)) missing.push('a sweater to layer over a tank')

  const bestWith = (list: Item[]) => [...list].sort((a, b) => cost(a) + (clashes([...chosen, a]) ? 10000 : 0) - cost(b) - (clashes([...chosen, b]) ? 10000 : 0))[0]
  const shoes = bestWith(pool.filter(ok('shoes')))
  if (shoes) chosen.push(shoes); else missing.push(`${levelWord} shoes`)

  // Jackets in the closet are style pieces, not weather gear: your everyday coat goes on top when it's cold or rainy,
  // and it isn't logged. So a jacket is an optional layer on cooler days (under 65°) — only one you haven't worn
  // recently, never a repeat, never one that breaks a style rule, and never "missing" if there isn't one.
  const jacketDay = high !== undefined && high < 65
  const outer = jacketDay ? bestWith(fresh.filter((i) => ok('outerwear')(i) && !clashes([...chosen, i]))) : undefined
  if (outer) chosen.push(outer)

  // Reason line
  let reason = ''
  if (high !== undefined) reason = `${high}°${rain ? ' and rain' : ''} — ${cold || rain ? 'grab your coat' : hot ? 'keeping it light' : 'no coat needed'}.`
  const repeats = chosen.filter((i) => recent.has(i.id))
  if (chosen.some(isTank) && chosen.some(isSweater)) reason += ' Tank layered under the sweater.'
  reason += repeats.length ? ` Repeats ${repeats.map((r) => r.name.toLowerCase()).join(', ')} — add more pieces for more variety.` : chosen.length ? ` Nothing here was worn in the last ${s.profile.repeatDays} days.` : ''

  return { itemIds: chosen.map((i) => i.id), reason: reason.trim(), missing, occasion: occasionLabel(s, date) }
}

/**
 * Style rules — the fashion basics Capsule follows when it puts pieces together (CLAUDE.md, "Style rules").
 * Each piece's main color is its first color tag.
 *  - Black and navy never go together: too close to read as a choice, so it looks like a mismatch.
 *  - Tanks (Top · Tank) are a layering piece: suggested only under a sweater. Athletic tanks are fine alone.
 *  - One pattern per outfit — two patterns compete.
 *  - No denim on denim: one denim piece per outfit (jeans or a denim top or jacket, not both).
 *  - One statement color: at most one bold color; the rest are neutrals (white, cream, tan, brown, gray, silver,
 *    black, navy, and blue denim). Shoes don't count toward this one.
 */
const NEUTRALS = new Set(['White', 'Cream', 'Tan', 'Brown', 'Gray', 'Silver', 'Black', 'Navy'])
export const isTank = (i: Item) => i.category === 'top' && kindOf(i) === 'Tank'
const main = (i: Item) => i.colors[0]
const isDenim = (i: Item) => (i.materials ?? []).includes('Denim')

export function clashes(items: Item[]): boolean {
  const mains = items.map(main)
  if (mains.includes('Black') && mains.includes('Navy')) return true
  if (items.filter((i) => i.colors.includes('Pattern')).length > 1) return true
  if (items.filter((i) => slotOf(i) !== 'shoes' && isDenim(i)).length > 1) return true
  const bold = new Set(items.filter((i) => slotOf(i) !== 'shoes' && !isDenim(i)).map(main).filter((c) => c && c !== 'Pattern' && !NEUTRALS.has(c)))
  return bold.size > 1
}
