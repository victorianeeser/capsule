import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { BackBar, Body, Button, Card, Chip, Eyebrow, FabButton, Header, Heading, Icon, ListRow, ProgressBar, Screen, ScrollPanel, Title, Toggle } from '../ui'
import { useStore } from '../lib/store'
import { toast } from '../lib/toast'
import { slotOf, CATEGORIES, CATEGORY_LABEL, CATEGORY_ONE, CLOSET_COLOR_ORDER, COLORS, KINDS, kindOf, DELICATE_MATERIALS, MATERIALS, SWATCH, DRESS_LABEL, PICK_LEVELS, NUMBER_SIZES_FOR, SIZES_FOR, WARMTH_LABEL, colorText, countPieces, type Category, type DressLevel, type Item, type Warmth } from '../lib/types'
import { wearStats } from '../lib/suggest'
import { fmtMonthDay, relative } from '../lib/dates'
import { Collage, Empty, ItemImage, PhotoPicker, QueueBanner, usePhotoSwatches } from '../components'
import { colorAt, colorDistance, itemHex } from '../lib/color'
import { FavoritesGrid } from './Home'

// Shelves = categories (Tops, Bottoms, Athletic, Outerwear, Shoes).
type Shelf = Category
const SHELF_CATS: Shelf[] = CATEGORIES
const SHELF_LABEL = CATEGORY_LABEL
const shelfOf = (i: Item): Shelf => i.category
const kindOrder = (c: Category) => KINDS[c]
export const matches = (i: Item, q: string) => {
  const t = q.trim().toLowerCase()
  if (!t) return true
  const hay = `${i.name} ${kindOf(i) ?? ''} ${i.brand ?? ''} ${i.colors.join(' ')} ${(i.tags ?? []).join(' ')} ${(i.materials ?? []).join(' ')} ${CATEGORY_ONE[i.category]} ${CATEGORY_LABEL[i.category]} ${i.dressLevels.map((l) => DRESS_LABEL[l]).join(' ')} ${WARMTH_LABEL[i.warmth]} ${i.size ? `size ${i.size}` : ''} ${i.delicate ? 'delicate' : ''}`.toLowerCase()
  // Every word has to match somewhere — name, brand, colors, your tags (# optional), material, category, dress level…
  return t.replace(/#/g, ' ').split(/\s+/).filter(Boolean).every((w) => hay.includes(w.replace(/s$/, '')))
}

type Sort = 'newest' | 'oldest' | 'most' | 'least' | 'color' | 'name'
const SORTS: [Sort, string][] = [['color', 'Color'], ['newest', 'Newest'], ['oldest', 'Oldest'], ['most', 'Most worn'], ['least', 'Least worn'], ['name', 'A–Z']]
interface Filters { colors: string[]; materials: string[]; levels: DressLevel[]; warmth: Warmth[]; sizes: string[]; tags: string[] }
const NO_FILTERS: Filters = { colors: [], materials: [], levels: [], warmth: [], sizes: [], tags: [] }
/** Every tag used in the closet, A–Z. */
const rank = (order: string[], v?: string) => { const n = v ? order.indexOf(v) : -1; return n < 0 ? order.length : n }
export const allTags = (items: Item[]) => [...new Set(items.flatMap((i) => i.tags ?? []))].sort((a, b) => a.localeCompare(b))

export function Closet() {
  const { state } = useStore()
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'outfits' ? 'outfits' : 'pieces'
  const favCount = state.outfits.filter((o) => o.isFavorite && o.itemIds.length).length
  const active = state.items.filter((i) => i.status === 'active')
  const untagged = state.items.filter((i) => !i.tagged).length
  const toAudit = active.filter((i) => !state.auditDone.includes(i.id)).length
  return (
    <Screen tabs fab={view === 'pieces' && <FabButton label="Add items" to="/closet/add" />}>
      <div className="flex flex-col gap-3.5">
        <div className="flex items-center justify-between">
          <div><Title>Closet</Title><p className="text-[13px] text-text-muted">{view === 'outfits' ? `${favCount} saved ${favCount === 1 ? 'outfit' : 'outfits'}` : `${countPieces(active)} ${countPieces(active) === 1 ? 'piece' : 'pieces'}`}</p></div>
          <div className="flex rounded-full bg-surface p-[3px]" role="group" aria-label="Show">
            {([['pieces', 'Pieces', 'shirt'], ['outfits', 'Outfits', 'outfit']] as const).map(([v, l, ic]) => (
              <button key={v} onClick={() => setParams(v === 'outfits' ? { view: 'outfits' } : {}, { replace: true })} aria-pressed={view === v} aria-label={l} title={l}
                className={`flex h-10 w-12 items-center justify-center rounded-full transition-colors ${view === v ? 'bg-primary text-cloud' : 'text-text/55'}`}><Icon name={ic} size={22} /></button>
            ))}
          </div>
        </div>
        {view === 'outfits' ? <FavoritesGrid /> : (
          <>
            <QueueBanner />
            {untagged > 0 && (
              <Link to="/closet/tag" className="flex items-center gap-2 rounded-md bg-primary px-3.5 py-3 text-[14px] font-medium text-cloud"><span className="flex-1">{untagged} {untagged === 1 ? 'piece needs' : 'pieces need'} tags</span><Icon name="chev" size={20} /></Link>
            )}
            <ClosetBrowser below={toAudit > 0 && (
              <Link to="/closet/audit" className="flex items-center gap-2 rounded-md bg-soft px-3.5 py-3 text-[14px] font-medium"><span className="flex-1">Closet audit · {toAudit} to review</span><Icon name="chev" size={20} /></Link>
            )} />
          </>
        )}
      </div>
    </Screen>
  )
}

/**
 * The closet's pieces: search, Filter & sort, category chips, your tags and the color shelves.
 * Used by Closet (tap a piece → its page) and by Add outfit (`pick`: tap to select, with a check in the corner;
 * `favorites`: a Favorites chip right after All that shows that content instead).
 */
export function ClosetBrowser({ pick, favorites, below }: { pick?: { selected: string[]; onToggle: (id: string) => void }; favorites?: React.ReactNode; below?: React.ReactNode }) {
  const { state } = useStore()
  // On the Closet page the category chip lives in the URL (?cat=top), so Back from a piece returns to the same chip.
  const [params, setParams] = useSearchParams()
  const [localCat, setLocalCat] = useState<Shelf | 'all' | 'favorites'>('all')
  const cat: Shelf | 'all' | 'favorites' = pick ? localCat : ((params.get('cat') as Shelf | null) ?? 'all')
  const setCat = (c: Shelf | 'all' | 'favorites') => {
    if (pick) return setLocalCat(c)
    setParams((p) => { const n = new URLSearchParams(p); if (c === 'all') n.delete('cat'); else n.set('cat', c); return n }, { replace: true })
  }
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [sort, setSort] = useState<Sort>('color')
  const [f, setF] = useState<Filters>(NO_FILTERS)
  const stats = useMemo(() => wearStats(state), [state])
  const active = state.items.filter((i) => i.status === 'active' && (!pick || i.tagged))
  const any = <T,>(sel: T[], vals: T[]) => !sel.length || vals.some((v) => sel.includes(v))
  const items = active
    .filter((i) => (cat === 'all' || shelfOf(i) === cat) && matches(i, q) && any(f.colors, i.colors) && any(f.levels, i.dressLevels) && any(f.warmth, [i.warmth]) && any(f.sizes, i.size ? [i.size] : []) && any(f.tags, i.tags ?? []) && any(f.materials, i.materials ?? []))
    .sort((a, b) => {
      const worn = (x: Item) => stats.get(x.id)?.times ?? 0
      switch (sort) {
        case 'oldest': return a.createdAt.localeCompare(b.createdAt)
        case 'most': return worn(b) - worn(a)
        case 'least': return worn(a) - worn(b)
        // By color: white first, then within each color lightest type → heaviest (Tank → Long sleeve, Shorts → Sweatpants)
        case 'color': return rank(CLOSET_COLOR_ORDER, a.colors[0]) - rank(CLOSET_COLOR_ORDER, b.colors[0]) || rank(kindOrder(a.category), kindOf(a)) - rank(kindOrder(b.category), kindOf(b)) || a.name.localeCompare(b.name)
        case 'name': return a.name.localeCompare(b.name)
        default: return b.createdAt.localeCompare(a.createdAt)
      }
    })
  // Sorted by color, the closet splits into sections — Tops, Bottoms (jeans, skirts and pants together), Athletic… —
  // each with a small label, in color order.
  type Section = [string | null, Item[], Shelf | null]
  const sections: Section[] = sort === 'color' ? SHELF_CATS.flatMap((c): Section[] => {
    const inCat = items.filter((i) => shelfOf(i) === c)
    // Athletic: tops first, then bottoms, each in color order
    if (c === 'athletic') return cat === 'athletic' ? [['Athletic tops', inCat.filter((i) => slotOf(i) === 'top'), c], ['Athletic bottoms', inCat.filter((i) => slotOf(i) === 'bottom'), c]]
      : [[SHELF_LABEL[c], [...inCat.filter((i) => slotOf(i) === 'top'), ...inCat.filter((i) => slotOf(i) === 'bottom')], c]]
    return [[SHELF_LABEL[c], inCat, c]]
  }).filter(([, l]) => l.length) : [[null, items, null]]
  // All pieces, sorted by color: each category is a two-row shelf that scrolls sideways; See all opens its full grid.
  const shelves = sort === 'color' && cat === 'all' && !q.trim()
  const seeAll = (c: Shelf) => { setCat(c); window.scrollTo({ top: 0 }) }
  const tile = (it: Item) => {
    const on = pick?.selected.includes(it.id)
    const inner = (
      <>
        <span className="relative flex aspect-square items-center justify-center rounded-md bg-tile">
          <ItemImage item={it} size={86} />
          {pick ? <span className={`absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] ${on ? 'border-primary bg-primary text-cloud' : 'border-accent bg-bg/60'}`}>{on && <Icon name="check" size={15} strokeWidth={2.4} />}</span>
            : (it.quantity ?? 1) > 1 && <span className="absolute top-1.5 right-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-cloud">×{it.quantity}</span>}
        </span>
        <span className="truncate text-left text-[12px] font-medium leading-tight">{it.tagged ? it.name : 'Needs tags'}</span>
      </>
    )
    return pick
      ? <button key={it.id} onClick={() => pick.onToggle(it.id)} aria-pressed={on} className="flex w-full min-w-0 flex-col gap-1.5">{inner}</button>
      : <Link key={it.id} to={`/closet/item/${it.id}`} className="flex min-w-0 flex-col gap-1.5">{inner}</Link>
  }
  const nFilters = f.colors.length + f.levels.length + f.warmth.length + f.sizes.length + f.tags.length + f.materials.length
  const usedTags = allTags(active)
  const usedMaterials = MATERIALS.filter((m) => active.some((i) => i.materials?.includes(m)))
  const usedSizes = [...new Set(active.filter((i) => cat === 'all' || shelfOf(i) === cat).map((i) => i.size).filter(Boolean) as string[])]
  const flip = <K extends keyof Filters>(k: K, v: Filters[K][number]) => setF((x) => ({ ...x, [k]: (x[k] as string[]).includes(v) ? (x[k] as string[]).filter((y) => y !== v) : [...x[k], v] }))
  const row = <K extends keyof Filters>(label: string, k: K, opts: [Filters[K][number], string][]) => opts.length > 0 && (
    <div className="flex flex-col gap-1.5">
      <Eyebrow className="text-[11px]">{label}</Eyebrow>
      <div className="flex flex-wrap gap-2">{opts.map(([v, l]) => <Chip key={v} label={l} small selected={(f[k] as string[]).includes(v)} onClick={() => flip(k, v)} />)}</div>
    </div>
  )
  const chips: (Shelf | 'all' | 'favorites')[] = favorites ? ['all', 'favorites', ...SHELF_CATS] : ['all', ...SHELF_CATS]
  return (
          <>
        {active.length > 0 && (
          <>
            <div className="relative z-30">
            <div className="flex gap-2">
              <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-border px-4 py-2.5">
                <Icon name="search" size={20} />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search — “black jeans”" className="w-full bg-transparent text-[15px] outline-none placeholder:text-text/50" />
              </label>
              <button onClick={() => setOpen((o) => !o)} aria-label="Filter and sort" aria-expanded={open}
                className={`relative flex w-[46px] shrink-0 items-center justify-center rounded-full border ${open || nFilters || sort !== 'color' ? 'border-primary bg-primary text-cloud' : 'border-border'}`}>
                <Icon name="filter" size={20} />
                {nFilters > 0 && <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-weather px-1 text-[11px] font-semibold text-text">{nFilters}</span>}
              </button>
            </div>
            {open && (
              <>
              {/* Tap outside to close — the panel floats over the closet instead of pushing it down. */}
              <div className="fixed inset-0 z-0" onClick={() => setOpen(false)} />
              <ScrollPanel className="unfold absolute top-full right-0 left-0 z-10 mt-2 max-h-[62vh] overflow-hidden rounded-lg border border-border bg-surface shadow-overlay" innerClassName="flex flex-col gap-3 p-3.5 pr-5">
                <div className="flex flex-col gap-1.5">
                  <Eyebrow className="text-[11px]">Sort by</Eyebrow>
                  <div className="flex flex-wrap gap-2">{SORTS.map(([v, l]) => <Chip key={v} label={l} small selected={sort === v} onClick={() => setSort(v)} />)}</div>
                </div>
                <div className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-3"><Eyebrow className="text-[11px]">Color</Eyebrow>{f.colors.length > 0 && <span className="truncate text-[12px] text-text-muted">{f.colors.join(', ')}</span>}</div>
                  <div className="grid grid-cols-8 gap-y-2.5">{COLORS.map((c) => <Swatch key={c} color={c} on={f.colors.includes(c)} onClick={() => flip('colors', c)} className="mx-auto" />)}</div>
                </div>
                {row('Material', 'materials', usedMaterials.map((m) => [m, m]))}
                {row('Dress level', 'levels', PICK_LEVELS.map((l) => [l, DRESS_LABEL[l]] as [DressLevel, string]))}
                {row('Warmth', 'warmth', Object.entries(WARMTH_LABEL) as [Warmth, string][])}
                {row('Size', 'sizes', usedSizes.map((z) => [z, z]))}
                {row('Your tags', 'tags', usedTags.map((t) => [t, t]))}
                <div className="flex items-center justify-between pt-1">
                  {(nFilters > 0 || sort !== 'color') ? <button className="text-[13px] font-semibold underline" onClick={() => { setF(NO_FILTERS); setSort('color') }}>Clear all</button> : <span />}
                  <button onClick={() => setOpen(false)} className="press rounded-full bg-primary px-5 py-2 text-[14px] font-semibold text-cloud">Done</button>
                </div>
              </ScrollPanel>
              </>
            )}
            </div>
            <div className="no-scrollbar -mx-5 flex gap-1.5 overflow-x-auto px-5 [&>*]:shrink-0">
              {chips.map((c) => <Chip key={c} small label={c === 'all' ? 'All' : c === 'favorites' ? 'Favorites' : SHELF_LABEL[c]} selected={cat === c} onClick={() => setCat(c)} />)}
            </div>
            {usedTags.length > 0 && (
              <div className="-mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Your tags">
                {usedTags.map((t) => <Chip key={t} small label={`#${t}`} selected={f.tags.includes(t)} onClick={() => flip('tags', t)} />)}
              </div>
            )}
            {below}
          </>
        )}
        {cat === 'favorites' ? favorites : active.length === 0 ? (
          <Empty title="Your closet is empty" body="Start with your 15 favorite pieces — upload a few photos at once." action={<Button to="/closet/add">Add pieces</Button>} />
        ) : items.length === 0 ? (
          <p className="py-6 text-center text-[14px] text-text-muted">{q ? `Nothing matches “${q}”.` : 'Nothing matches these filters.'}</p>
        ) : (
          <div className="flex flex-col gap-3">
          {sections.map(([c, list, catOf]) => shelves && catOf ? (
          <section key={c} className="flex flex-col gap-2.5 rounded-lg bg-surface p-3.5">
            <button onClick={() => seeAll(catOf)} className="press flex items-baseline justify-between text-left">
              <span className="flex items-baseline gap-2"><Heading size={20}>{c}</Heading><span className="text-[13px] text-text-muted">{countPieces(list)}</span></span>
              <span className="flex items-center text-[13px] font-semibold text-brown">See all<Icon name="chev" size={16} /></span>
            </button>
            {/* Two rows that scroll sideways — six pieces in view, in color order */}
            <div className={`no-scrollbar -mx-3.5 grid snap-x auto-cols-[calc((100%-1.5rem)/3.2)] grid-flow-col gap-x-3 gap-y-3.5 overflow-x-auto scroll-px-3.5 px-3.5 ${list.length > 3 ? 'grid-rows-2' : 'grid-rows-1'}`}>
              {list.map((it) => <div key={it.id} className="snap-start">{tile(it)}</div>)}
            </div>
          </section>
          ) : (
          <section key={c ?? 'all'} className={`flex flex-col gap-2.5 ${c ? 'rounded-lg bg-surface p-3.5' : ''}`}>
            {c && <span className="flex items-baseline gap-2"><Heading size={20}>{c}</Heading><span className="text-[13px] text-text-muted">{countPieces(list)}</span></span>}
          {/* Same card size as the All shelves (3.2 across), so pieces don't grow when you pick a category */}
          <div className="grid grid-cols-[repeat(3,calc((100%-1.5rem)/3.2))] gap-x-3 gap-y-3.5">
            {list.map(tile)}
          </div>
          </section>
          ))}
          </div>
        )}
          </>
  )
}

export function AddItems() {
  const { state, addPhotos } = useStore()
  const nav = useNavigate()
  const untagged = state.items.filter((i) => !i.tagged).length
  const onFiles = async (f: File[]) => { await addPhotos(f); toast(`${f.length} ${f.length === 1 ? 'photo' : 'photos'} added`); nav('/closet/tag') }
  return (
    <Screen tabs>
      <div className="flex flex-col gap-4">
        <BackBar />
        <Header title="Add to your closet" body="Add a lot at once — you can tag them later." />
        <QueueBanner />
        <ScanCard to="/closet/scan" />
        <PhotoPicker onFiles={onFiles} className="w-full">
          <Card className="flex flex-col gap-1.5"><span className="flex items-center gap-2.5 text-[17px] font-semibold"><Icon name="camera" />Upload photos</span><Body>Pick as many as you like from your camera roll. We remove the backgrounds.</Body></Card>
        </PhotoPicker>
        <PhotoPicker onFiles={onFiles} camera multiple={false} className="w-full">
          <Card className="flex flex-col gap-1.5"><span className="flex items-center gap-2.5 text-[17px] font-semibold"><Icon name="camera" />Take a photo</span><Body>Use your camera for one piece at a time.</Body></Card>
        </PhotoPicker>
        {untagged > 0 && <ListRow title={`Needs tags (${untagged})`} detail="Photos added but not tagged yet" to="/closet/tag" />}
      </div>
    </Screen>
  )
}

/** The quick start: one outfit photo → every piece in it lands in your closet (Scan an outfit). */
export function ScanCard({ to }: { to: string }) {
  return (
    <Link to={to} className="press on-ink flex items-center gap-3 rounded-lg p-4">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-cloud text-text"><Icon name="spark" /></span>
      <span className="min-w-0 flex-1"><Heading size={17}>Scan an outfit photo</Heading><span className="block text-[13px] text-text/70">One photo adds every piece in it — no tagging</span></span>
      <Icon name="chev" size={20} />
    </Link>
  )
}

/** Tag queue (/closet/tag) or edit one piece (/closet/tag/:id). */
export function TagItem() {
  const { state, saveItem, deleteItem, recutItem } = useStore()
  const nav = useNavigate()
  const { id } = useParams()
  const queue = state.items.filter((i) => !i.tagged)
  const item = id ? state.items.find((i) => i.id === id) : queue[0]
  const [draft, setDraft] = useState<Item | null>(null)
  const [more, setMore] = useState(false)
  const [showAllMaterials, setShowAllMaterials] = useState(false)
  const it = draft && draft.id === item?.id ? draft : item ? { ...item } : null
  if (!it) return <Screen><BackBar /><div className="pt-6"><Empty title="All tagged" body="Every piece in your closet has tags." action={<Button to="/closet">Go to closet</Button>} /></div></Screen>
  const set = (p: Partial<Item>) => {
    const next = { ...it, ...p }
    if (p.category && next.kind && !KINDS[p.category].includes(next.kind)) next.kind = undefined
    if (p.category && next.size && ![...SIZES_FOR(p.category), ...NUMBER_SIZES_FOR(p.category)].includes(next.size)) next.size = undefined
    // Athletic pieces are for the gym — tick the Athletic dress level so gym days can pick them
    if (p.category === 'athletic' && !next.dressLevels.includes('athletic')) next.dressLevels = [...next.dressLevels, 'athletic']
    setDraft(next)
  }
  const pos = id ? null : `${queue.length} left to tag`
  const save = () => {
    const name = it.name === 'New piece' || !it.name.trim() ? `${colorText(it)} ${CATEGORY_ONE[it.category].toLowerCase()}`.trim().replace(/^./, (c) => c.toUpperCase()) : it.name
    // Type is required: keep the one you picked, or the one guessed from the name
    const kind = it.kind ?? kindOf(it)
    if (!kind) { toast('Pick a type first'); return }
    saveItem({ ...it, name, kind, tagged: true })
    toast(id ? 'Changes saved' : 'Piece added to your closet')
    setDraft(null)
    if (id) nav(-1)
    else if (queue.length <= 1) nav('/closet')
  }
  const group = <T extends string>(label: string, opts: Record<T, string> | T[], value: T, key: keyof Item) => (
    <div className="flex flex-col gap-1.5">
      <Eyebrow className="text-[11px]">{label}</Eyebrow>
      <div className="flex flex-wrap gap-2">
        {(Array.isArray(opts) ? opts.map((o) => [o, o] as [T, string]) : (Object.entries(opts) as [T, string][])).map(([v, l]) => (
          <Chip key={v} label={l} selected={value === v} onClick={() => set({ [key]: v } as Partial<Item>)} small />
        ))}
      </div>
    </div>
  )
  return (
    <Screen>
      <div className="flex flex-1 flex-col gap-3">
        <BackBar right={pos ?? undefined} />
        <Card className="flex flex-col items-center gap-1 p-3">
          <span className="flex h-[150px] w-full items-center justify-center rounded-md bg-tile"><ItemImage item={it} size={140} /></span>
          {item?.processing ? <span className="text-[11px] font-medium text-text/60">Removing background…</span>
            : it.imageId ? <button onClick={() => recutItem(it.id)} className="text-[12px] font-medium text-text/70 underline underline-offset-2">Background still showing? Remove it</button>
            : <span className="text-[11px] font-medium text-text/60">Demo piece</span>}
        </Card>
        <input value={it.name === 'New piece' ? '' : it.name} onChange={(e) => set({ name: e.target.value })} placeholder="Name (optional) — e.g. Cream knit sweater" className="rounded-md border border-border px-3.5 py-3 text-[15px] outline-none" />
        {it.sourceName && <p className="-mt-1.5 truncate text-[11px] text-text-muted">From photo: {it.sourceName}</p>}
        <div className="flex flex-col gap-2 rounded-lg bg-surface p-3.5">
          <Eyebrow className="text-[11px]">Category</Eyebrow>
          <div className="grid grid-cols-3 gap-2">
            {(Object.entries(CATEGORY_ONE) as [Category, string][]).map(([v, l]) => (
              <button key={v} onClick={() => set({ category: v })} aria-pressed={it.category === v}
                className={`press rounded-full border px-1 py-2 text-[12px] font-medium ${it.category === v ? 'border-primary bg-primary text-cloud' : 'border-border bg-bg'}`}>{l}</button>
            ))}
          </div>
          <Eyebrow className="mt-1.5 text-[11px]">Type</Eyebrow>
          <div className="flex flex-wrap gap-2">
            {KINDS[it.category].map((k) => <Chip key={k} label={k} small selected={kindOf(it) === k} onClick={() => set({ kind: k })} />)}
          </div>
        </div>
        <div className="rounded-lg bg-surface p-3.5"><ColorSwatches value={it.colors} onChange={(colors) => set({ colors })} /></div>
        {SIZES_FOR(it.category).length > 0 && (
          <div className="flex flex-col gap-2 rounded-lg bg-surface p-3.5">
            <Eyebrow className="text-[11px]">Size · optional</Eyebrow>
            <div className="flex flex-wrap gap-2">
              {[...SIZES_FOR(it.category), ...NUMBER_SIZES_FOR(it.category)].map((z) => <Chip key={z} label={z} small selected={it.size === z} onClick={() => set({ size: it.size === z ? undefined : z })} />)}
            </div>
          </div>
        )}
        <div className="flex flex-col gap-2 rounded-lg bg-surface p-3.5">
          <Eyebrow className="text-[11px]">Dress level · pick all that fit</Eyebrow>
          <div className="flex flex-wrap gap-2">
            {PICK_LEVELS.map((v) => {
              const on = it.dressLevels.includes(v)
              return <Chip key={v} label={DRESS_LABEL[v]} small selected={on} onClick={() => set({ dressLevels: on ? it.dressLevels.filter((x) => x !== v) : [...it.dressLevels, v] })} />
            })}
          </div>
        </div>
        <div className="flex flex-col gap-2 rounded-lg bg-surface p-3.5">
          <Eyebrow className="text-[11px]">Warmth</Eyebrow>
          <div className="flex flex-wrap gap-2">
            {(Object.entries(WARMTH_LABEL) as [Warmth, string][]).map(([v, l]) => <Chip key={v} label={l} small selected={it.warmth === v} onClick={() => set({ warmth: v })} />)}
          </div>
        </div>
        {/* Everything else has sensible defaults — tucked away so the screen stays calm. */}
        <div className="flex flex-col rounded-lg bg-surface px-3.5">
        <button onClick={() => setMore(!more)} aria-expanded={more} className="press flex items-center justify-between gap-3 py-3 text-left">
          <span className="min-w-0"><span className="block text-[14px] font-medium">More details</span>
            <span className="block truncate text-[12px] text-text-muted">{[...(it.materials ?? []), (it.quantity ?? 1) > 1 ? `×${it.quantity}` : '', ...(it.tags ?? []).map((t) => `#${t}`), it.delicate ? 'Delicate' : ''].filter(Boolean).join(' · ')}</span></span>
          <span className={`shrink-0 transition-transform ${more ? 'rotate-90' : ''}`}><Icon name="chev" size={20} /></span>
        </button>
        {more && (
          <div className="unfold flex flex-col border-t border-border pb-3.5">
            <div className="flex flex-col gap-2 border-b border-border py-3.5">
              <span className="text-[14px]">Material</span>
              <div className="flex flex-wrap gap-2">
                {(showAllMaterials ? MATERIALS : MATERIALS.filter((m, n) => n < 8 || (it.materials ?? []).includes(m))).map((m) => {
                  const on = (it.materials ?? []).includes(m)
                  const next = on ? (it.materials ?? []).filter((x) => x !== m) : [...(it.materials ?? []), m]
                  return <Chip key={m} label={m} small selected={on} onClick={() => set({ materials: next, ...(!on && DELICATE_MATERIALS.includes(m) ? { delicate: true } : {}) })} />
                })}
                {!showAllMaterials && <button onClick={() => setShowAllMaterials(true)} className="px-1.5 text-[13px] font-medium text-text/60 underline underline-offset-2">More</button>}
              </div>
            </div>
            <DetailRow label="How many you own">
              <div className="flex items-center gap-2">
                <button aria-label="One fewer" onClick={() => set({ quantity: Math.max(1, (it.quantity ?? 1) - 1) })} className="flex h-8 w-8 items-center justify-center rounded-full border border-border text-[16px]">−</button>
                <span className="w-6 text-center text-[15px] font-semibold">{it.quantity ?? 1}</span>
                <button aria-label="One more" onClick={() => set({ quantity: Math.min(99, (it.quantity ?? 1) + 1) })} className="flex h-8 w-8 items-center justify-center rounded-full border border-border text-[16px]">+</button>
              </div>
            </DetailRow>
            <DetailRow label="Delicate · skip on rainy days"><Toggle key={`${it.id}-${it.delicate}`} initial={it.delicate} onChange={(v) => set({ delicate: v })} /></DetailRow>
            <div className="pt-3.5"><TagField value={it.tags ?? []} onChange={(tags) => set({ tags })} known={allTags(state.items)} /></div>
          </div>
        )}
        </div>
        <div className="flex-1" />
        <Button onClick={save}>{id ? 'Save' : queue.length > 1 ? 'Save & next' : 'Save'}</Button>
        {!id && <Button variant="text" onClick={() => { deleteItem(it.id); setDraft(null); toast('Photo removed') }}>Remove this photo</Button>}
      </div>
    </Screen>
  )
}

/** One settings-style row in More details: label left, control right. */
function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex min-h-[56px] items-center justify-between gap-3 border-b border-border py-2.5"><span className="text-[14px]">{label}</span>{children}</div>
}

/** A slim segmented switch (single or multi). Calmer than a row of separate chips. */
function Segmented<T extends string>({ options, value, onChange, multi = false, full = false }: { options: [T, string][]; value: T[]; onChange: (v: T[]) => void; multi?: boolean; full?: boolean }) {
  return (
    <div className={`flex rounded-full bg-cloud p-[3px] ${full ? 'w-full' : ''}`} role="group">
      {options.map(([v, l]) => {
        const on = value.includes(v)
        return (
          <button key={v} aria-pressed={on} onClick={() => onChange(multi ? (on ? value.filter((x) => x !== v) : [...value, v]) : [v])}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] transition-colors ${full ? 'flex-1 px-1 text-[12px]' : ''} ${on ? 'bg-primary font-medium text-cloud' : 'text-text/60'}`}>{l}</button>
        )
      })}
    </div>
  )
}

/** Color tags as round swatches (multi-select); the chosen names show above them. */
const lightHex = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 }
/** One round color swatch (tag screen and Closet → Filter); "Pattern" is striped. */
function Swatch({ color, on, onClick, className = '' }: { color: string; on: boolean; onClick: () => void; className?: string }) {
  const hex = SWATCH[color]
  return (
    <button onClick={onClick} aria-label={color} aria-pressed={on} title={color}
      className={`press flex h-8 w-8 items-center justify-center rounded-full border border-text/30 ${on ? 'ring-2 ring-text ring-offset-2 ring-offset-surface' : ''} ${className}`}
      style={hex ? { background: hex } : { backgroundImage: 'repeating-linear-gradient(45deg, var(--color-text) 0 3px, var(--color-tile) 3px 6px)' }}>
      {on && <span className={hex && lightHex(hex) ? 'text-text' : 'text-white'}><Icon name="check" size={16} strokeWidth={2.6} /></span>}
    </button>
  )
}

function ColorSwatches({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <Eyebrow className="text-[11px]">Color</Eyebrow>
        <span className="truncate text-[12px] text-text-muted">{value.length ? value.join(' & ') : 'Pick all that fit'}</span>
      </div>
      <div className="grid grid-cols-8 gap-y-2.5">
        {COLORS.map((c) => <Swatch key={c} color={c} on={value.includes(c)} onClick={() => onChange(value.includes(c) ? value.filter((x) => x !== c) : [...value, c])} className="mx-auto" />)}
      </div>
    </div>
  )
}

/** Your own labels: type one and press Enter (or comma); tags used elsewhere show below to reuse. */
function TagField({ value, onChange, known }: { value: string[]; onChange: (v: string[]) => void; known: string[] }) {
  const [text, setText] = useState('')
  const norm = (t: string) => t.trim().replace(/^#/, '').replace(/\s+/g, ' ').replace(/^./, (c) => c.toUpperCase())
  const has = (t: string) => value.some((v) => v.toLowerCase() === t.toLowerCase())
  const add = (raw: string) => { const t = norm(raw); if (t && !has(t)) onChange([...value, t]); setText('') }
  const others = known.filter((t) => !has(t))
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[14px]">Your tags <span className="text-[12px] text-text-muted">· optional</span></span>
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-border px-2.5 py-2">
        {value.map((t) => (
          <button key={t} onClick={() => onChange(value.filter((v) => v !== t))} aria-label={`Remove tag ${t}`} className="flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[13px] text-cloud">#{t}<span aria-hidden className="text-cloud/70">×</span></button>
        ))}
        <input value={text} onChange={(e) => (e.target.value.endsWith(',') ? add(e.target.value.slice(0, -1)) : setText(e.target.value))}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(text) } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1)) }}
          onBlur={() => text.trim() && add(text)} placeholder={value.length ? 'Add another' : 'e.g. Interview, Vacation'} enterKeyHint="done"
          className="min-w-[120px] flex-1 bg-transparent py-1 text-[14px] outline-none placeholder:text-text/45" aria-label="Add a tag" />
      </div>
      {others.length > 0 && <div className="flex flex-wrap gap-2">{others.slice(0, 12).map((t) => <Chip key={t} small label={`+ ${t}`} onClick={() => add(t)} />)}</div>}
    </div>
  )
}

/** Every outfit a piece is in — opened from "In N saved outfits" on the item page. */
export function ItemOutfits() {
  const { state } = useStore()
  const { id } = useParams()
  const it = state.items.find((i) => i.id === id)
  return (
    <Screen tabs>
      <div className="flex flex-col gap-4">
        <BackBar />
        <Header title="Outfits with this" body={it?.name} />
        {it ? <FavoritesGrid itemId={it.id} /> : <Empty title="Not found" body="This piece was deleted." />}
      </div>
    </Screen>
  )
}

/** "Gray tank top", "Blue & white jeans", "Black athletic leggings" — a piece's colors + type in a few words. */
function describe(i: Item) {
  const k = kindOf(i)
  const what = !k ? CATEGORY_ONE[i.category] : ['Tank', 'Short sleeve', 'Long sleeve'].includes(k) ? `${k} top` : k
  const colors = i.colors.filter((c) => c !== 'Pattern')
  return [colors.join(' & '), i.colors.includes('Pattern') ? 'patterned' : '', i.category === 'athletic' ? 'athletic' : '', what.toLowerCase()].filter(Boolean).join(' ').replace(/^./, (c) => c.toUpperCase())
}

export function ItemDetail() {
  const { state, deleteItem, saveItem, recutItem, replacePhoto } = useStore()
  const { id } = useParams()
  const nav = useNavigate()
  const it = state.items.find((i) => i.id === id)
  const stats = useMemo(() => wearStats(state), [state])
  const [confirm, setConfirm] = useState(false)
  if (!it) return <Screen><BackBar /><Empty title="Not found" body="This piece was deleted." /></Screen>
  const st = stats.get(it.id)
  const outfits = state.outfits.filter((o) => o.itemIds.includes(it.id))
  return (
    <Screen tabs>
      <div className="flex flex-col gap-3.5">
        <BackBar right="Edit" onRight={() => nav(`/closet/tag/${it.id}`)} />
        <span className="flex h-[250px] items-center justify-center rounded-lg bg-tile"><ItemImage item={it} size={220} /></span>
        <div className="flex flex-col gap-0.5">
          <Heading>{it.name}</Heading>
          {it.brand && <p className="text-[15px] text-text-muted">{it.brand}</p>}
        </div>
        {/* One short line instead of every tag — the rest (warmth, dress level, material…) is under Edit */}
        <p className="-mt-2 text-[14px] text-text-muted">{[describe(it), it.size ? `Size ${it.size}` : '', (it.quantity ?? 1) > 1 ? `You own ${it.quantity}` : ''].filter(Boolean).join(' · ')}</p>
        {(it.tags ?? []).length > 0 && <div className="flex flex-wrap gap-2">{it.tags!.map((t) => <Chip key={t} label={`#${t}`} />)}</div>}
        <div className="grid grid-cols-3 gap-2.5">
          {[[`${st?.times ?? 0}×`, 'worn'], [st?.last ? fmtMonthDay(st.last) : '—', 'last worn'], [it.status === 'active' ? 'Keep' : it.status === 'donate' ? 'Donate' : 'Replace', 'status']].map(([n, l]) => (
            <Card key={l} className="p-3.5"><p className="text-[20px] font-semibold">{n}</p><p className="text-[12px] text-text-muted">{l}</p></Card>
          ))}
        </div>
        {st?.last && <p className="-mt-1 text-[13px] text-text-muted">Last worn {relative(st.last)}.</p>}
        {outfits.length > 0 && (
          <>
            <Link to={`/closet/item/${it.id}/outfits`} className="press flex items-center justify-between">
              <Eyebrow className="text-[11px]">In {outfits.length} saved {outfits.length === 1 ? 'outfit' : 'outfits'}</Eyebrow>
              <span className="flex items-center text-[13px] font-semibold text-brown">See all<Icon name="chev" size={16} /></span>
            </Link>
            {/* Same arrangement as the calendar, as taller cards. Tap → every outfit this piece is in. */}
            <div className="no-scrollbar -mx-5 flex gap-2.5 overflow-x-auto px-5">
              {outfits.slice(0, 8).map((o) => (
                <Link key={o.id} to={`/closet/item/${it.id}/outfits`} aria-label="Outfit with this piece" className="press relative h-[150px] w-[108px] shrink-0 overflow-hidden rounded-md bg-tile">
                  <Collage itemIds={o.itemIds} layout={o.layout} width={108} height={146} top={6} padX={6} />
                </Link>
              ))}
            </div>
          </>
        )}
        <div className="flex gap-2.5">
          <PhotoPicker multiple={false} onFiles={async (f) => { toast('Replacing photo…'); await replacePhoto(it.id, f[0]) }}
            className="press flex-1 whitespace-nowrap rounded-full border-[1.2px] border-primary px-3 py-2.5 text-[14px] font-semibold">{it.imageId ? 'Replace photo' : 'Add a photo'}</PhotoPicker>
          {it.imageId && <button onClick={() => { recutItem(it.id); toast('Removing background…') }} disabled={it.processing}
            className="press flex-1 whitespace-nowrap rounded-full border-[1.2px] border-primary px-3 py-2.5 text-[14px] font-semibold disabled:opacity-50">{it.processing ? 'Removing…' : 'Remove background'}</button>}
        </div>
        {it.status !== 'active' && <Button variant="secondary" onClick={() => { saveItem({ ...it, status: 'active' }); toast('Moved back to your closet') }}>Move back to my closet</Button>}
        {confirm ? (
          <div className="flex gap-2.5"><Button variant="secondary" onClick={() => setConfirm(false)}>Cancel</Button><Button onClick={() => { deleteItem(it.id); toast('Piece deleted'); nav('/closet') }}>Delete for good</Button></div>
        ) : <Button variant="text" onClick={() => setConfirm(true)}>Delete piece</Button>}
      </div>
    </Screen>
  )
}

/**
 * Closet audit: goes through every piece, one category after another (Tops → Bottoms → … → Shoes), without
 * stopping between categories.
 */
export function Audit() {
  const { state, saveItem, addGap, update } = useStore()
  const nav = useNavigate()
  const stats = useMemo(() => wearStats(state), [state])
  const cats = CATEGORIES.filter((c) => state.items.some((i) => i.category === c && i.status === 'active' && i.tagged))
  const inCat = state.items
    .filter((i) => i.tagged && (i.status === 'active' || state.auditDone.includes(i.id)))
    .sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category))
  const left = inCat.filter((i) => !state.auditDone.includes(i.id) && i.status === 'active')
  const it = left[0]
  const done = (status: Item['status']) => {
    if (!it) return
    saveItem({ ...it, status })
    if (status === 'replace') { addGap({ label: it.name, category: it.category, source: 'audit', detail: 'From audit · replacing' }); toast('Added to Gaps') }
    if (status === 'donate') toast('Marked to donate')
    update((s) => ({ ...s, auditDone: [...s.auditDone, it.id] }))
  }
  const st = it ? stats.get(it.id) : undefined
  return (
    <Screen tabs>
      <div className="flex flex-1 flex-col gap-3.5">
        <BackBar right={it ? 'Skip' : undefined} onRight={() => it && update((s) => ({ ...s, auditDone: [...s.auditDone, it.id] }))} />
        {!cats.length ? (
          <Empty title="Nothing to audit yet" body="Add and tag a few pieces first." action={<Button to="/closet/add">Add pieces</Button>} />
        ) : !it ? (
          <Empty title="Closet reviewed" body="Every piece is done. Start a fresh pass any time." action={<Button variant="secondary" onClick={() => update((s) => ({ ...s, auditDone: [] }))}>Start over</Button>} />
        ) : (
          <>
            <div className="flex flex-col gap-2"><Eyebrow className="text-[11px]">Closet audit · {CATEGORY_LABEL[it.category]} · {inCat.length - left.length + 1} of {inCat.length}</Eyebrow><ProgressBar value={(inCat.length - left.length) / inCat.length} /></div>
            <Card className="flex flex-col items-center gap-2">
              <span className="flex h-[240px] w-full items-center justify-center rounded-md bg-tile"><ItemImage item={it} size={210} /></span>
              <Heading>{it.name}</Heading>
              <p className="text-center text-[13px] text-text-muted">{st?.last ? `Last worn ${relative(st.last)} · worn ${st.times}×` : 'Not worn yet in Capsule'}</p>
            </Card>
            <div className="flex-1" />
            <Button onClick={() => done('active')}>Keep</Button>
            <div className="flex gap-2.5"><Button variant="secondary" onClick={() => done('donate')}>Donate</Button><Button variant="secondary" onClick={() => done('replace')}>Need to replace</Button></div>
            <p className="text-center text-[12px] text-text/60">“Need to replace” adds it to your Gaps list.</p>
          </>
        )}
        {cats.length > 0 && !it && <Button variant="text" onClick={() => nav('/shop/gaps')}>See your gaps</Button>}
      </div>
    </Screen>
  )
}

/* ---------------- Snap your outfit (Closet → Outfits) ---------------- */
interface Pick { x: number; y: number; color: string; itemId?: string }

/**
 * Save an outfit from your own photo: tap each piece you're wearing, the app suggests the closest
 * pieces from your closet by color, you pick the right one. Saved to Outfits with the photo attached.
 */
export function SnapOutfit() {
  const { state, saveOutfitPhoto } = useStore()
  const nav = useNavigate()
  const [photo, setPhoto] = useState<File | null>(null)
  const [url, setUrl] = useState<string>()
  const [picks, setPicks] = useState<Pick[]>([])
  const [pending, setPending] = useState<Pick | null>(null)
  const [cat, setCat] = useState<Category | 'all'>('all')
  const [more, setMore] = useState(false)
  const [wearToday, setWearToday] = useState(true)
  const [saving, setSaving] = useState(false)
  const closet = state.items.filter((i) => i.status === 'active' && i.tagged)
  usePhotoSwatches(closet)
  useEffect(() => { if (!photo) return; const u = URL.createObjectURL(photo); setUrl(u); return () => URL.revokeObjectURL(u) }, [photo])

  const chosen = picks.map((p) => p.itemId).filter(Boolean) as string[]
  const cats = CATEGORIES.filter((c) => closet.some((i) => i.category === c))
  const candidates = pending
    ? closet.filter((i) => !chosen.includes(i.id) && (cat === 'all' || i.category === cat))
      .map((i) => ({ i, d: itemHex(i) ? colorDistance(pending.color, itemHex(i)!) : 9999 }))
      .sort((a, b) => a.d - b.d).slice(0, more ? 9 : 3).map((x) => x.i)
    : []

  const tap = (e: React.MouseEvent<HTMLImageElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const color = colorAt(e.clientX, e.clientY)
    if (!color) return
    setPending({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100, color })
    setCat('all'); setMore(false)
  }
  const choose = (it: Item) => { if (!pending) return; setPicks([...picks, { ...pending, itemId: it.id }]); setPending(null) }
  const save = async () => {
    if (!photo || !chosen.length) return
    setSaving(true)
    await saveOutfitPhoto(chosen, photo, wearToday)
    toast(wearToday ? 'Outfit saved · logged as worn' : 'Outfit saved')
    nav('/closet?view=outfits', { replace: true })
  }

  return (
    <Screen>
      <div className="flex flex-1 flex-col gap-4">
        <BackBar label="Outfits" />
        <Header title="Snap your outfit" body={!photo ? 'Take a photo of what you’re wearing — a mirror selfie works — and match it to pieces in your closet.' : pending ? 'Which piece is this?' : 'Tap each piece you’re wearing in the photo.'} />
        {!photo ? (
          closet.length ? (
            <div className="flex flex-col gap-2.5">
              <PhotoPicker camera multiple={false} onFiles={(f) => setPhoto(f[0])} className="w-full"><Card className="flex flex-col gap-1"><span className="flex items-center gap-2.5 text-[16px] font-semibold"><Icon name="camera" />Take a photo</span><Body>Use your camera right now.</Body></Card></PhotoPicker>
              <PhotoPicker multiple={false} onFiles={(f) => setPhoto(f[0])} className="w-full"><Card className="flex flex-col gap-1"><span className="flex items-center gap-2.5 text-[16px] font-semibold"><Icon name="plus" />Choose from photos</span><Body>Pick an outfit photo you already took.</Body></Card></PhotoPicker>
            </div>
          ) : <Empty title="Add pieces first" body="Snap your outfit matches your photo to pieces in your closet." action={<Button to="/closet/add">Add pieces</Button>} />
        ) : (
          <>
            <div className="relative mx-auto w-fit">
              {url && <img src={url} alt="Your outfit" draggable={false} onClick={tap} className="block max-h-[380px] w-auto max-w-full cursor-crosshair rounded-lg" />}
              {picks.map((p, i) => (
                <span key={i} className="pointer-events-none absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-bg bg-primary text-[12px] font-semibold text-cloud" style={{ left: `${p.x}%`, top: `${p.y}%` }}>{i + 1}</span>
              ))}
              {pending && <span className="pointer-events-none absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-full border-[3px] border-bg shadow-overlay" style={{ left: `${pending.x}%`, top: `${pending.y}%`, background: pending.color }} />}
            </div>

            {pending ? (
              <div className="unfold flex flex-col gap-3 rounded-lg bg-surface p-3.5">
                <div className="flex items-center gap-2"><span className="h-5 w-5 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.15)]" style={{ background: pending.color }} /><span className="text-[14px] font-semibold">Closest in your closet</span></div>
                <div className="no-scrollbar flex gap-2 overflow-x-auto">
                  <Chip small label="All" selected={cat === 'all'} onClick={() => setCat('all')} />
                  {cats.map((c) => <Chip key={c} small label={CATEGORY_LABEL[c]} selected={cat === c} onClick={() => setCat(c)} />)}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {candidates.map((it) => (
                    <button key={it.id} onClick={() => choose(it)} className="press flex flex-col gap-1 text-left">
                      <span className="flex aspect-square items-center justify-center rounded-md bg-tile"><ItemImage item={it} size={78} /></span>
                      <span className="truncate text-[12px] font-medium">{it.name}</span>
                    </button>
                  ))}
                </div>
                {!candidates.length && <p className="text-[13px] text-text-muted">Nothing left in this category.</p>}
                <div className="flex justify-between text-[13px] font-medium">
                  <button onClick={() => setPending(null)} className="text-text/65 underline underline-offset-2">Not in my closet</button>
                  {!more && candidates.length === 3 && <button onClick={() => setMore(true)} className="underline underline-offset-2">Show more</button>}
                </div>
              </div>
            ) : picks.length > 0 && (
              <div className="flex flex-col">
                {picks.map((p, i) => {
                  const it = state.items.find((x) => x.id === p.itemId)
                  return it && (
                    <div key={i} className="flex items-center gap-3 border-b border-border py-2 last:border-0">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-[12px] font-semibold text-cloud">{i + 1}</span>
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-tile"><ItemImage item={it} size={38} /></span>
                      <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{it.name}</span>
                      <button onClick={() => setPicks(picks.filter((_, j) => j !== i))} aria-label={`Remove ${it.name}`} className="px-2 text-[18px] text-text/45">×</button>
                    </div>
                  )
                })}
              </div>
            )}

            <div className="flex-1" />
            {!pending && (
              <>
                <div className="flex items-center justify-between border-t border-border pt-3.5">
                  <div><p className="text-[15px] font-medium">Wearing it today</p><p className="text-[12px] text-text-muted">Adds it to today and logs each piece as worn</p></div>
                  <Toggle initial={wearToday} onChange={setWearToday} />
                </div>
                <Button onClick={save}>{saving ? 'Saving…' : chosen.length ? `Save outfit · ${chosen.length} ${chosen.length === 1 ? 'piece' : 'pieces'}` : 'Tap a piece in the photo to start'}</Button>
                <Button variant="text" onClick={() => { setPhoto(null); setPicks([]); setPending(null) }}>Use a different photo</Button>
              </>
            )}
          </>
        )}
      </div>
    </Screen>
  )
}
