import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { migrateItem, moveToAthletic, type Activity, type Category, type DayType, type Draft, type Gap, type Item, type Outfit, type PlannedOutfit, type Profile, type State, type Wish } from './types'
import { eraseAll, invalidateImage, keepStorage, loadImage, loadState, readBackup, restoreBackup, saveImage, saveState, deleteImage } from './db'
import { cutOut, hasTransparency, prepareCutout, shrink } from './images'
import { toast } from './toast'
import { getForecast, type DayWeather, type Forecast } from './weather'
import { addDays, today } from './dates'
import { autoSuggests, occasionLabel as occasionLabelFor, suggest, type Ahead, type Suggestion } from './suggest'

/**
 * Turn a photo filename into a starting name/brand, e.g.
 * "Aritzia - Black wool coat.jpg" → brand "Aritzia", name "Black wool coat";
 * "black_wool_coat.jpg" → name "Black wool coat". Camera names like IMG_1234 are ignored.
 */
export function fromFilename(file?: string): Partial<Item> {
  if (!file) return {}
  const base = file.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!base || /^(img|dsc|photo|image|pxl|screenshot)[\s-]?\d/i.test(base) || /^[\d\s-]+$/.test(base)) return {}
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1)
  const parts = base.split(/\s+[-–|]\s+/)
  if (parts.length >= 2) return { brand: parts[0].trim(), name: cap(parts.slice(1).join(' ').trim()) }
  return { name: cap(base.replace(/-+/g, ' ')) }
}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

const DEFAULT_PROFILE: Profile = {
  onboarded: false, city: 'Lawrence, KS', lat: 38.9717, lon: -95.2353, unit: 'F',
  routine: ['off', 'work', 'work', 'work', 'work', 'work', 'off'], workHours: '9–5', repeatDays: 4, firstPiecesGoal: 15,
}
const EMPTY: State = { version: 3, profile: DEFAULT_PROFILE, items: [], outfits: [], planned: [], days: [], wear: [], gaps: [], wishlist: [], auditDone: [], skipped: [] }

/** Brings saved data (from this device or a closet file) up to date with the current app. */
function normalize(saved: State): State {
  const s = dropScanLeftovers(saved)
  return {
    ...EMPTY, ...s,
    items: (s.items ?? []).map(migrateItem).map((i) => ((s.version ?? 1) < 2 ? moveToAthletic(i) : i)), version: 3,
    planned: (s.planned ?? []).map((p) => (p.occasion?.startsWith('Work day') ? { ...p, occasion: 'Work' } : p)), // the tag is just "Work" now (2026-12-01)
    // Dark became the default (2026-12-10): Light saved before then (often just the old default) switches to Dark once.
    profile: { ...DEFAULT_PROFILE, ...s.profile, ...((s.version ?? 1) < 3 && s.profile?.theme === 'light' ? { theme: 'dark' as const } : {}) },
  }
}

/**
 * The live site (GitHub Pages) opens with the owner's closet: every piece and saved outfit, no wear history or plans
 * (public/starter-closet.json, a closet file; decided 2026-12-10). Loads whenever the app has no pieces and no outfits
 * (also when an earlier visit saved an empty closet), but never after Erase everything (NO_STARTER).
 * Off unless the build sets VITE_STARTER_CLOSET.
 */
const NO_STARTER = 'capsule:no-starter'
async function loadStarter(): Promise<State | undefined> {
  if (!import.meta.env.VITE_STARTER_CLOSET) return undefined
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}starter-closet.json`)
    if (!r.ok) return undefined
    const b = await readBackup(await r.blob())
    await restoreBackup(b)
    const next = normalize(b.state)
    await saveState(next)
    return next
  } catch { return undefined }
}

export interface PhotoQueue { total: number; done: number; modelPct: number; failed: number }

function useStoreValue() {
  const [state, setState] = useState<State>(EMPTY)
  const [ready, setReady] = useState(false)
  const [forecast, setForecast] = useState<Forecast | null>(null)
  const [queue, setQueue] = useState<PhotoQueue>({ total: 0, done: 0, modelPct: 0, failed: 0 })
  const stateRef = useRef(state)
  stateRef.current = state

  // Load once, then save (debounced) on every change.
  useEffect(() => { keepStorage(); loadState().then(async (s) => { if (!s?.items?.length && !s?.outfits?.length && !localStorage.getItem(NO_STARTER)) s = (await loadStarter()) ?? s; if (s) setState(normalize(s)); setReady(true) }) }, [])
  useEffect(() => {
    if (!ready) return
    const t = setTimeout(() => saveState(state), 250)
    return () => clearTimeout(t)
  }, [state, ready])
  // Save right away if the app is closed or hidden before the debounce fires.
  useEffect(() => {
    if (!ready) return
    const flush = () => { if (document.visibilityState === 'hidden') saveState(stateRef.current) }
    const now = () => saveState(stateRef.current)
    document.addEventListener('visibilitychange', flush)
    window.addEventListener('pagehide', now)
    return () => { document.removeEventListener('visibilitychange', flush); window.removeEventListener('pagehide', now) }
  }, [ready])

  // Weather for the saved city.
  useEffect(() => { if (ready) getForecast(state.profile.lat, state.profile.lon).then(setForecast) }, [ready, state.profile.lat, state.profile.lon])

  const update = useCallback((f: (s: State) => State) => setState((s) => f(s)), [])

  const weatherFor = useCallback((date: string): DayWeather | undefined => forecast?.days.find((d) => d.date === date), [forecast])

  /* ---------------- items & photos ---------------- */
  /** Remove backgrounds one at a time (keeps the phone responsive). Failures keep the original photo. */
  const cutQueue = useCallback((toCut: Item[]) => {
    if (!toCut.length) return
    setQueue((q) => ({ ...q, total: q.total + toCut.length }))
    ;(async () => {
      for (const it of toCut) {
        if (!stateRef.current.items.some((i) => i.id === it.id)) { setQueue((q) => ({ ...q, done: q.done + 1 })); continue } // removed before it was processed
        try {
          const blob = await loadImage(it.imageId!)
          if (blob) {
            const cut = await cutOut(blob, (p) => setQueue((q) => ({ ...q, modelPct: p })))
            if (!stateRef.current.items.some((i) => i.id === it.id)) { setQueue((q) => ({ ...q, done: q.done + 1 })); continue }
            await saveImage(it.imageId!, cut)
            invalidateImage(it.imageId!)
          }
          setQueue((q) => ({ ...q, done: q.done + 1 }))
        } catch (e) {
          console.warn('Background removal failed; keeping the original photo.', e)
          setQueue((q) => ({ ...q, done: q.done + 1, failed: q.failed + 1 }))
          toast('Couldn’t remove the background — try “Remove background” on the piece')
        }
        update((s) => ({ ...s, items: s.items.map((i) => (i.id === it.id ? { ...i, processing: false, swatch: undefined } : i)) }))
      }
    })()
  }, [update])

  // Cut-outs interrupted last time (app closed or reloaded mid-way) start again on open.
  const resumed = useRef(false)
  useEffect(() => {
    if (!ready || resumed.current) return
    resumed.current = true
    const stuck = stateRef.current.items.filter((i) => i.processing && i.imageId)
    if (stuck.length) cutQueue(stuck)
  }, [ready, cutQueue])

  /** Redo background removal on a piece already in the closet (e.g. a photo that kept its background). */
  const recutItem = useCallback((id: string) => {
    const it = stateRef.current.items.find((i) => i.id === id)
    if (!it?.imageId || it.processing) return
    update((s) => ({ ...s, items: s.items.map((i) => (i.id === id ? { ...i, processing: true } : i)) }))
    cutQueue([it])
  }, [update, cutQueue])

  /** Swap a piece's photo for a new one (keeps its tags and wear history); the new photo gets its background removed too. */
  const replacePhoto = useCallback(async (id: string, file: File) => {
    const it = stateRef.current.items.find((i) => i.id === id)
    if (!it) return
    const imageId = uid()
    const alreadyCut = await hasTransparency(file).catch(() => false)
    await saveImage(imageId, alreadyCut ? await prepareCutout(file) : await shrink(file))
    if (it.imageId) { deleteImage(it.imageId); invalidateImage(it.imageId) }
    const next: Item = { ...it, imageId, processing: !alreadyCut, swatch: undefined, demoKind: undefined, sourceName: file.name || it.sourceName }
    update((s) => ({ ...s, items: s.items.map((i) => (i.id === id ? next : i)) }))
    if (!alreadyCut) cutQueue([next])
  }, [update, cutQueue])

  const addPhotos = useCallback(async (files: File[] | Blob[], overrides: Partial<Item> = {}): Promise<string[]> => {
    const created: Item[] = []
    const toCut: Item[] = []
    for (const f of files) {
      const imageId = uid()
      // Your own cut-outs (transparent PNG/WebP/AVIF) skip background removal — just crop and save.
      const alreadyCut = await hasTransparency(f).catch(() => false)
      await saveImage(imageId, alreadyCut ? await prepareCutout(f) : await shrink(f))
      const sourceName = 'name' in f ? (f as File).name : undefined
      const item: Item = { id: uid(), name: 'New piece', category: 'top', colors: [], warmth: 'mid', dressLevels: [], context: 'both', delicate: false, status: 'active', tagged: false, imageId, processing: !alreadyCut, createdAt: new Date().toISOString(), sourceName, ...fromFilename(sourceName), ...overrides }
      created.push(item)
      if (!alreadyCut) toCut.push(item)
    }
    update((s) => ({ ...s, items: [...created, ...s.items] }))
    cutQueue(toCut)
    return created.map((c) => c.id)
  }, [update, cutQueue])

  const saveItem = useCallback((item: Item) => update((s) => ({ ...s, items: s.items.map((i) => (i.id === item.id ? item : i)) })), [update])
  const deleteItem = useCallback((id: string) => {
    const it = stateRef.current.items.find((i) => i.id === id)
    if (it?.imageId) { deleteImage(it.imageId); invalidateImage(it.imageId) }
    update((s) => ({ ...s, items: s.items.filter((i) => i.id !== id), outfits: s.outfits.map((o) => ({ ...o, itemIds: o.itemIds.filter((x) => x !== id) })) }))
  }, [update])

  /* ---------------- planning ---------------- */
  // Future days: walk forward from today, so each unplanned day's suggestion knows what the days before it were given
  // (no repeats within the repeat window, none Mon–Fri on work weeks) — the week gets a new outfit every day.
  const suggestFor = useCallback((date: string, exclude?: Set<string>): Suggestion => {
    const s = stateRef.current
    const ahead: Ahead[] = []
    const t = today()
    // Always start from today (up to 8 weeks out), so every day sees the same earlier suggestions. Starting a week back
    // for far days gave each day its own version of the week, and next week's days could repeat each other (2026-12-08).
    for (let d = date > addDays(t, 56) ? addDays(date, -14) : t; d < date; d = addDays(d, 1)) {
      if (!autoSuggests(s, d) || s.planned.some((p) => p.date === d)) continue
      ahead.push({ date: d, itemIds: suggest(s, d, weatherFor(d), undefined, ahead).itemIds })
    }
    return suggest(s, date, weatherFor(date), exclude, ahead)
  }, [weatherFor])

  const plan = useCallback((p: { date: string; itemIds: string[]; occasion: string; note?: string; reason?: string; suggested?: boolean; layout?: Outfit['layout']; editingId?: string; favorite?: boolean }) => {
    const existingNow = p.editingId ? stateRef.current.planned.find((x) => x.id === p.editingId) : undefined
    const newOutfitId = uid(), newPlannedId = uid()
    const ids = existingNow ? { outfitId: existingNow.outfitId, plannedId: existingNow.id } : { outfitId: newOutfitId, plannedId: newPlannedId }
    update((s) => {
      const existing = p.editingId ? s.planned.find((x) => x.id === p.editingId) : undefined
      if (existing) {
        return {
          ...s,
          outfits: s.outfits.map((o) => (o.id === existing.outfitId ? { ...o, itemIds: p.itemIds, layout: p.layout, isFavorite: p.favorite ?? o.isFavorite } : o)),
          planned: s.planned.map((x) => (x.id === existing.id ? { ...x, occasion: p.occasion, note: p.note ?? x.note, reason: p.reason, suggested: p.suggested } : x)),
        }
      }
      const o: Outfit = { id: newOutfitId, itemIds: p.itemIds, layout: p.layout, isFavorite: !!p.favorite, createdAt: new Date().toISOString() }
      const pos = s.planned.filter((x) => x.date === p.date).length
      const po: PlannedOutfit = { id: newPlannedId, date: p.date, outfitId: o.id, occasion: p.occasion, position: pos, note: p.note ?? '', reason: p.reason, suggested: p.suggested }
      return { ...s, outfits: [...s.outfits, o], planned: [...s.planned, po] }
    })
    return ids
  }, [update])

  const unplan = useCallback((id: string) => update((s) => ({ ...s, planned: s.planned.filter((p) => p.id !== id) })), [update])
  const setNote = useCallback((id: string, note: string) => update((s) => ({ ...s, planned: s.planned.map((p) => (p.id === id ? { ...p, note } : p)) })), [update])
  const setDay = useCallback((date: string, dayType: DayType, activities: Activity[]) => update((s) => ({ ...s, days: [...s.days.filter((d) => d.date !== date), { date, dayType, activities }] })), [update])

  /** Log or un-log "Wore it" for an outfit on a date. */
  const toggleWore = useCallback((date: string, outfitId: string) => update((s) => {
    const o = s.outfits.find((x) => x.id === outfitId)
    if (!o) return s
    const logged = s.wear.some((w) => w.outfitId === outfitId && w.wornOn === date)
    return logged
      ? { ...s, wear: s.wear.filter((w) => !(w.outfitId === outfitId && w.wornOn === date)) }
      : { ...s, wear: [...s.wear, ...o.itemIds.map((itemId) => ({ id: uid(), itemId, outfitId, wornOn: date }))] }
  }), [update])

  /** "No outfit needed" for a date (toggle). */
  const toggleSkip = useCallback((date: string) => update((s) => ({ ...s, skipped: s.skipped.includes(date) ? s.skipped.filter((d) => d !== date) : [...s.skipped, date] })), [update])
  /** Take an outfit out of Favorites: keep it if a day still uses it, otherwise delete it. */
  const removeFavorite = useCallback((outfitId: string) => {
    const s0 = stateRef.current
    const o = s0.outfits.find((x) => x.id === outfitId)
    const kept = s0.planned.some((p) => p.outfitId === outfitId)
    if (o?.photoId && !kept) { deleteImage(o.photoId); invalidateImage(o.photoId) }
    update((s) => (kept
      ? { ...s, outfits: s.outfits.map((x) => (x.id === outfitId ? { ...x, isFavorite: false } : x)) }
      : { ...s, outfits: s.outfits.filter((x) => x.id !== outfitId) }))
  }, [update])
  /**
   * Snap your outfit: save an outfit from your own photo plus the closet pieces you matched in it.
   * It lands in Closet → Outfits; with `wearToday` it's also planned for today and every piece is logged as worn.
   */
  const saveOutfitPhoto = useCallback(async (itemIds: string[], photo: Blob, wearToday: boolean) => {
    const photoId = uid(), outfitId = uid()
    await saveImage(photoId, await shrink(photo, 1000))
    const day = today()
    update((s) => {
      const o: Outfit = { id: outfitId, itemIds, isFavorite: true, photoId, createdAt: new Date().toISOString() }
      if (!wearToday) return { ...s, outfits: [...s.outfits, o] }
      const pos = s.planned.filter((x) => x.date === day).length
      const po: PlannedOutfit = { id: uid(), date: day, outfitId, occasion: occasionLabelFor(s, day), position: pos, note: '' }
      return { ...s, outfits: [...s.outfits, o], planned: [...s.planned, po], wear: [...s.wear, ...itemIds.map((itemId) => ({ id: uid(), itemId, outfitId, wornOn: day }))] }
    })
    return outfitId
  }, [update])
  /** Save an outfit straight to Favorites (from the Canvas) without planning it. */
  /** Change a saved outfit's pieces and arrangement (Closet → Outfits → Edit). */
  const updateOutfit = useCallback((id: string, itemIds: string[], layout?: Outfit['layout']) => update((s) => ({ ...s, outfits: s.outfits.map((o) => (o.id === id ? { ...o, itemIds, layout } : o)) })), [update])
  const saveFavorite = useCallback((itemIds: string[], layout?: Outfit['layout']) => {
    const id = uid()
    update((s) => ({ ...s, outfits: [...s.outfits, { id, itemIds, layout, isFavorite: true, createdAt: new Date().toISOString() }] }))
    return id
  }, [update])

  /** Remember a piece's photo color (computed once, then reused). */
  const setItemSwatch = useCallback((id: string, swatch: string) => update((s) => ({ ...s, items: s.items.map((i) => (i.id === id ? { ...i, swatch } : i)) })), [update])
  /** A day's hand-edited color strip; pass undefined to go back to the photo colors. */
  const setPalette = useCallback((plannedId: string, palette?: string[]) => update((s) => ({ ...s, planned: s.planned.map((p) => (p.id === plannedId ? { ...p, palette } : p)) })), [update])

  const setDraft = useCallback((d?: Draft) => update((s) => ({ ...s, draft: d })), [update])

  /* ---------------- gaps & wishlist ---------------- */
  const addGap = useCallback((g: { label: string; category?: Category; source: Gap['source']; detail?: string }) => update((s) => ({ ...s, gaps: [...s.gaps, { id: uid(), resolved: false, createdAt: today(), ...g }] })), [update])
  const toggleGap = useCallback((id: string) => update((s) => ({ ...s, gaps: s.gaps.map((g) => (g.id === id ? { ...g, resolved: !g.resolved } : g)) })), [update])
  const removeGap = useCallback((id: string) => update((s) => ({ ...s, gaps: s.gaps.filter((g) => g.id !== id) })), [update])
  const addWish = useCallback(async (w: Omit<Wish, 'id' | 'createdAt' | 'imageId'>, photo?: Blob) => {
    let imageId: string | undefined
    if (photo) { imageId = uid(); await saveImage(imageId, await shrink(photo, 700)) }
    update((s) => ({ ...s, wishlist: [{ id: uid(), createdAt: today(), imageId, ...w }, ...s.wishlist] }))
  }, [update])
  const removeWish = useCallback((id: string) => update((s) => ({ ...s, wishlist: s.wishlist.filter((w) => w.id !== id) })), [update])

  /* ---------------- profile & data ---------------- */
  const setProfile = useCallback((p: Partial<Profile>) => update((s) => ({ ...s, profile: { ...s.profile, ...p } })), [update])
  const resetAll = useCallback(async () => { await eraseAll(); localStorage.removeItem('capsule:weather'); localStorage.setItem(NO_STARTER, '1'); setState(EMPTY) }, [])
  /** Load a closet file: replaces everything on this device. Returns how many pieces it had. */
  const loadBackup = useCallback(async (file: Blob) => {
    const b = await readBackup(file)
    await restoreBackup(b)
    const next = normalize(b.state)
    await saveState(next)
    setState(next)
    return next.items.length
  }, [])
  const loadDemo = useCallback(() => update((s) => ({ ...s, items: [...demoItems(), ...s.items] })), [update])

  return {
    state, ready, forecast, queue, weatherFor, update,
    addPhotos, recutItem, replacePhoto, saveItem, deleteItem, suggestFor, plan, unplan, setNote, setDay, toggleWore, setDraft, toggleSkip, removeFavorite, saveFavorite, updateOutfit, saveOutfitPhoto, setItemSwatch, setPalette,
    addGap, toggleGap, removeGap, addWish, removeWish, setProfile, resetAll, loadDemo, loadBackup,
    today: today(), tomorrow: addDays(today(), 1),
  }
}

/**
 * Scan an outfit is demo-only and saves nothing — but its first version (2026-12-06) really added pieces and an outfit.
 * Remove those leftovers once: pieces with exactly the scan's name, type and materials and no source photo filename
 * (your own uploads always have one), plus the outfit photo saved with them.
 */
const SCAN_LEFTOVERS: Record<string, string> = { 'White baby tee': 'Short sleeve|Cotton', 'Wide-leg jeans': 'Jeans|Denim', 'Samba sneakers': 'Sneakers|Leather,Suede' }
function dropScanLeftovers(s: State): State {
  const gone = new Set(s.items.filter((i) => !i.sourceName && i.imageId && SCAN_LEFTOVERS[i.name] === `${i.kind}|${(i.materials ?? []).join(',')}`).map((i) => i.id))
  if (!gone.size) return s
  const outfits = s.outfits.filter((o) => !(o.photoId && o.itemIds.some((id) => gone.has(id))))
  for (const i of s.items) if (gone.has(i.id) && i.imageId) deleteImage(i.imageId)
  for (const o of s.outfits) if (!outfits.includes(o) && o.photoId) deleteImage(o.photoId)
  const dropped = new Set(s.outfits.filter((o) => !outfits.includes(o)).map((o) => o.id))
  return { ...s, items: s.items.filter((i) => !gone.has(i.id)), outfits: outfits.map((o) => ({ ...o, itemIds: o.itemIds.filter((id) => !gone.has(id)) })), planned: s.planned.filter((p) => !dropped.has(p.outfitId)), wear: s.wear.filter((w) => !gone.has(w.itemId)) }
}

/** Silhouette closet for demos (Settings → Load demo closet). */
function demoItems(): Item[] {
  const mk = (name: string, category: Category, color: string, warmth: Item['warmth'], dressLevel: Item['dressLevels'][number], context: Item['context'], demoKind: NonNullable<Item['demoKind']>): Item =>
    ({ id: uid(), name, category, colors: [color], warmth, dressLevels: dressLevel === 'casual' ? [] : [dressLevel], context, delicate: false, status: 'active', tagged: true, demoKind, createdAt: new Date().toISOString() })
  return [
    mk('Cream knit sweater', 'top', 'Cream', 'warm', 'work', 'both', 'knit'),
    mk('Black tee', 'top', 'Black', 'light', 'casual', 'both', 'top'),
    mk('Oat cardigan', 'top', 'Cream', 'mid', 'work', 'work', 'knit'),
    mk('Gray sweatpants', 'athletic', 'Gray', 'mid', 'casual', 'weekend', 'jeans'),
    mk('Striped tee', 'top', 'Pattern', 'light', 'casual', 'weekend', 'top'),
    mk('Wide-leg trousers', 'bottom', 'Gray', 'mid', 'work', 'work', 'bottom'),
    mk('Dark jeans', 'bottom', 'Blue', 'mid', 'casual', 'both', 'jeans'),
    mk('Black jeans', 'bottom', 'Black', 'mid', 'casual', 'weekend', 'jeans'),
    mk('Tan trench coat', 'outerwear', 'Tan', 'mid', 'work', 'both', 'outerwear'),
    mk('Wool coat', 'outerwear', 'Brown', 'warm', 'work', 'both', 'outerwear'),
    mk('Black loafers', 'shoes', 'Black', 'mid', 'work', 'both', 'shoes'),
    mk('White sneakers', 'shoes', 'White', 'light', 'casual', 'weekend', 'shoes'),
    mk('Running shoes', 'shoes', 'Gray', 'light', 'athletic', 'weekend', 'shoes'),
  ]
}

type Store = ReturnType<typeof useStoreValue>
const Ctx = createContext<Store | null>(null)
export function StoreProvider({ children }: { children: ReactNode }) {
  const v = useStoreValue()
  const memo = useMemo(() => v, [v])
  if (!v.ready) return null
  return <Ctx.Provider value={memo}>{children}</Ctx.Provider>
}
export function useStore() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useStore outside StoreProvider')
  return v
}
