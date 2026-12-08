import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { BackBar, Button, Card, Eyebrow, Header, Heading, Icon, Screen, Title } from '../ui'
import { useStore } from '../lib/store'
import { toast } from '../lib/toast'
import { dayName, fmtShort, greeting, monday, addDays } from '../lib/dates'
import { condition, deg, isRainy } from '../lib/weather'
import { Collage, Empty, ItemImage, MissingPieces, OutfitTile, useImage } from '../components'
import { autoSuggests, occasionLabel, wearStats } from '../lib/suggest'
import { SWATCH, type Item, type Placed, type State } from '../lib/types'

function HomeHeader({ title, date }: { title: string; date: string }) {
  const { state, forecast, weatherFor, today } = useStore()
  const unit = state.profile.unit
  const t = weatherFor(today)
  const h = new Date().getHours()
  return (
    <div className="flex flex-col gap-1 pt-5 pb-1">
      <Eyebrow className="truncate">{fmtShort(date)} · {state.profile.city}</Eyebrow>
      <div className="flex items-center justify-between gap-3">
        <Title className="min-w-0 truncate !text-[clamp(25px,7.6vw,32px)]">{title}</Title>
        {forecast && t && (
          <div className="flex shrink-0 items-center gap-1.5 rounded-full bg-surface py-[7px] pr-3 pl-2.5" aria-label={`${deg(forecast.current, unit)}, high ${deg(t.high, unit)}, low ${deg(t.low, unit)}`}>
            <WeatherIcon kind={h >= 18 || h < 6 ? 'moon' : 'sun'} />
            <div className="flex flex-col items-start leading-none">
              <span className="text-[17px] font-semibold">{deg(forecast.current, unit)}</span>
              <span className="pt-[3px] text-[10px] text-text-muted">H:{deg(t.high, unit)} L:{deg(t.low, unit)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function WeatherIcon({ kind }: { kind: 'sun' | 'moon' }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
      {kind === 'moon' ? (
        <path d="M19.5 14.6A7.6 7.6 0 1 1 9.4 4.5a6.1 6.1 0 0 0 10.1 10.1z" fill="var(--color-weather)" />
      ) : (
        <g stroke="var(--color-weather)" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="12" cy="12" r="4.2" fill="var(--color-weather)" stroke="none" />
          <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />
        </g>
      )}
    </svg>
  )
}

/**
 * Today's / tomorrow's outfit: planned if there is one, otherwise a live suggestion from the rules —
 * but only on work days or off days with activities (or when you ask), and never on a "No outfit needed" day.
 */
function useDayOutfit(date: string, ask = false) {
  const { state, suggestFor } = useStore()
  const planned = state.planned.filter((p) => p.date === date).sort((a, b) => a.position - b.position)
  const first = planned[0]
  const outfit = first ? state.outfits.find((o) => o.id === first.outfitId) : undefined
  const skipped = state.skipped.includes(date)
  const auto = autoSuggests(state, date)
  const sug = first || skipped || !(auto || ask) ? undefined : suggestFor(date)
  return {
    planned, first, outfit, skipped, rest: !first && !skipped && !sug,
    itemIds: outfit?.itemIds ?? sug?.itemIds ?? [], reason: first?.reason ?? sug?.reason ?? '', missing: sug?.missing ?? [],
    occasion: first?.occasion ?? sug?.occasion ?? occasionLabel(state, date),
  }
}

/** Shown instead of a suggestion on off days and "No outfit needed" days. */
function QuietDay({ skipped, onSuggest, onBuild, onUndo, when }: { skipped: boolean; onSuggest: () => void; onBuild: () => void; onUndo: () => void; when: string }) {
  return (
    <div className="pop-in flex flex-col items-center gap-1 rounded-md bg-cloud px-4 py-6 text-center">
      <p className="text-[16px] font-semibold">{skipped ? 'No outfit needed' : 'Nothing planned'}</p>
      <p className="text-[13px] leading-[1.4] text-text/65">{skipped ? `Enjoy ${when}. Nothing will be suggested.` : 'Off day — no outfit suggested. Want one anyway?'}</p>
      <div className="mt-2 flex gap-4 text-[14px] font-semibold">
        {skipped ? <button className="underline" onClick={onUndo}>Undo</button> : <><button className="underline" onClick={onSuggest}>Suggest one</button><button className="underline" onClick={onBuild}>Build my own</button></>}
      </div>
    </div>
  )
}

function OutfitCard({ when, weather, occasion, date, itemIds, layout, reason, missing, actions, quiet, skip }: { when: string; weather: string; occasion: string; date: string; itemIds: string[]; layout?: Placed[]; reason: string; missing: string[]; actions: ReactNode; quiet?: ReactNode; skip?: ReactNode }) {
  const { state, addGap } = useStore()
  const items = itemIds.map((id) => state.items.find((i) => i.id === id)).filter(Boolean) as Item[]
  return (
    <Card className="on-ink flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <Eyebrow className="text-[11px]">{when}</Eyebrow>
          <p className="text-[15px] font-medium">{weather}</p>
        </div>
        <Link to={`/planner/off-day?date=${date}`} className="shrink-0 rounded-full bg-primary px-[15px] py-[9px] text-[14px] font-medium text-cloud">{occasion}</Link>
      </div>
      {quiet}
      {!quiet && items.length > 0 && <OutfitTile itemIds={itemIds} layout={layout} />}
      {reason && <p className="text-[13px] leading-[1.4] text-text/70">{reason}</p>}
      {missing.length > 0 && <MissingPieces missing={missing} />}
      {!quiet && <div className="flex gap-2.5">{actions}</div>}
      {!quiet && skip}
    </Card>
  )
}

function ActionCard({ to, icon, title, detail, children }: { to: string; icon: string; title: string; detail: string; children?: ReactNode }) {
  return (
    <Card to={to} className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-brown-soft text-brown"><Icon name={icon} /></span>
        <div className="min-w-0 flex-1"><Heading size={16}>{title}</Heading><p className="text-[13px] text-text/65">{detail}</p></div>
        <Icon name="chev" size={20} />
      </div>
      {children}
    </Card>
  )
}

/* ---------------- Month in color ---------------- */
const tagSwatch = (c: string): React.CSSProperties =>
  c === 'Pattern' ? { backgroundImage: 'repeating-linear-gradient(45deg, var(--color-text) 0 2px, var(--color-tile) 2px 5px)' } : { background: SWATCH[c] ?? 'var(--color-accent)' }

const ymOf = (y: number, m0: number) => { const d = new Date(y, m0, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const shiftYm = (ym: string, by: number) => ymOf(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + by)
const monthName = (ym: string, year = false) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleString('en-US', year ? { month: 'long', year: 'numeric' } : { month: 'long' })

/** The colors you wore most in a month, from the wear log (each worn piece counts its first color tag), with the pieces behind each. */
/**
 * What you wore in a month: everything logged with "Wore it", plus outfits planned for days up to today that
 * weren't logged (you planned it, so you most likely wore it) — never a day marked "No outfit needed".
 */
function wornIn(state: State, ym: string, today: string) {
  const out = state.wear.filter((w) => w.wornOn.startsWith(ym)).map((w) => ({ itemId: w.itemId, wornOn: w.wornOn }))
  const logged = new Set(out.map((w) => `${w.wornOn}|${w.itemId}`))
  for (const p of state.planned) {
    if (!p.date.startsWith(ym) || p.date > today || state.skipped.includes(p.date)) continue
    for (const id of state.outfits.find((o) => o.id === p.outfitId)?.itemIds ?? []) {
      if (logged.has(`${p.date}|${id}`)) continue
      logged.add(`${p.date}|${id}`); out.push({ itemId: id, wornOn: p.date })
    }
  }
  return out
}

function monthColors(state: State, ym: string, today: string) {
  const by = new Map<string, { n: number; items: Map<string, number> }>()
  for (const w of wornIn(state, ym, today)) {
    const it = state.items.find((i) => i.id === w.itemId)
    const c = it?.colors[0]
    if (!it || !c) continue
    const e = by.get(c) ?? { n: 0, items: new Map() }
    e.n++; e.items.set(it.id, (e.items.get(it.id) ?? 0) + 1)
    by.set(c, e)
  }
  const total = [...by.values()].reduce((a, b) => a + b.n, 0)
  const colors = [...by].sort((a, b) => b[1].n - a[1].n).map(([c, e]) => ({
    c, n: e.n, pct: Math.round((e.n / total) * 100),
    items: [...e.items].sort((a, b) => b[1] - a[1]).map(([id, times]) => ({ item: state.items.find((i) => i.id === id)!, times })),
  }))
  return { total, colors }
}

/** The month to recap on Home: this month as soon as anything is logged in it — last month only while this one is empty. */
function recapMonth(state: State, today: string) {
  const thisYm = today.slice(0, 7), lastYm = shiftYm(thisYm, -1)
  return monthColors(state, thisYm, today).total === 0 && monthColors(state, lastYm, today).total > 0 ? lastYm : thisYm
}

function ColorBar({ colors, h = 'h-7' }: { colors: { c: string; n: number }[]; h?: string }) {
  return <div className={`flex ${h} overflow-hidden rounded-md border border-border`}>{colors.map(({ c, n }) => <span key={c} title={c} style={{ flexGrow: n, ...tagSwatch(c) }} />)}</div>
}

/** Home card: a quick look at this month's colors — tap for the full recap. */
function MonthInColor() {
  const { state, today } = useStore()
  const ym = recapMonth(state, today)
  const m = monthColors(state, ym, today)
  const top = m.colors.slice(0, 3).map((x) => x.c)
  return (
    <Card to={`/colors?m=${ym}`} className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1"><Heading size={16}>{monthName(ym)} in color</Heading>
          <p className="text-[13px] text-text/65">{m.total ? `Mostly ${top.join(', ').toLowerCase()}` : 'Plan an outfit or tap “Wore it” and your month in color shows up here.'}</p></div>
        <Icon name="chev" size={20} />
      </div>
      {m.total > 0 && <ColorBar colors={m.colors} h="h-5" />}
    </Card>
  )
}

/** Month in color — the full recap: every color worn, its share, and the pieces behind it. Arrows step through months. */
export function MonthColors() {
  const { state, today } = useStore()
  const [params, setParams] = useSearchParams()
  const ym = /^\d{4}-\d{2}$/.test(params.get('m') ?? '') ? params.get('m')! : recapMonth(state, today)
  const m = useMemo(() => monthColors(state, ym, today), [state, ym, today])
  const canNext = ym < today.slice(0, 7)
  const go = (by: number) => setParams({ m: shiftYm(ym, by) }, { replace: true })
  return (
    <Screen tabs>
      <div className="flex flex-col gap-4">
        <BackBar label="Home" />
        <div className="flex items-end justify-between gap-2">
          <div><Title>In color</Title><p className="text-[13px] text-text-muted">{m.total ? `${m.total} ${m.total === 1 ? 'piece' : 'pieces'} worn` : 'Nothing logged'}</p></div>
          <div className="flex items-center gap-1">
            <button onClick={() => go(-1)} aria-label="Previous month" className="press flex h-9 w-9 items-center justify-center rounded-full bg-surface"><Icon name="back" size={18} /></button>
            <span className="min-w-[120px] whitespace-nowrap text-center text-[14px] font-medium">{monthName(ym, true)}</span>
            <button onClick={() => go(1)} disabled={!canNext} aria-label="Next month" className="press flex h-9 w-9 items-center justify-center rounded-full bg-surface disabled:opacity-30"><Icon name="chev" size={18} /></button>
          </div>
        </div>
        {!m.total ? <Empty title="No colors yet" body="Outfits you plan or log with “Wore it” fill in this month’s colors." /> : (
          <>
            <ColorBar colors={m.colors} h="h-10" />
            <div className="flex flex-col">
              {m.colors.map(({ c, n, pct, items }) => (
                <div key={c} className="flex flex-col gap-2 border-b border-border py-3 last:border-0">
                  <div className="flex items-center gap-2.5">
                    <span className="h-5 w-5 shrink-0 rounded-full border border-border" style={tagSwatch(c)} />
                    <span className="flex-1 text-[15px] font-medium">{c}</span>
                    <span className="text-[13px] text-text-muted">{n}× · {pct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-cloud"><div className="h-1.5 rounded-full" style={{ width: `${pct}%`, ...tagSwatch(c) }} /></div>
                  <div className="no-scrollbar flex gap-2 overflow-x-auto">
                    {items.map(({ item, times }) => (
                      <Link key={item.id} to={`/closet/item/${item.id}`} className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-tile">
                        <ItemImage item={item} size={46} />
                        {times > 1 && <span className="absolute right-1 bottom-1 rounded-full bg-primary px-1 text-[10px] font-semibold text-cloud">{times}×</span>}
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </Screen>
  )
}

function ForYou() {
  const { state, today } = useStore()
  const mon = monday(addDays(today, [0, 6].includes(new Date().getDay()) ? 2 : 0))
  const planned = [0, 1, 2, 3, 4].filter((i) => state.planned.some((p) => p.date === addDays(mon, i))).length
  return (
    <>
      <div className="flex items-center justify-between pt-1">
        <Heading size={18}>For you</Heading>
        <Link to="/settings" aria-label="Settings" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface"><Icon name="sliders" size={20} /></Link>
      </div>
      <MonthInColor />
      <ActionCard to="/planner/week" icon="calendar" title="Plan your work week" detail={planned ? `${planned} of 5 workdays planned` : 'Sunday reminder · 5 minutes'} />
    </>
  )
}

function ActionButton({ children, primary = false, done = false, onClick }: { children: ReactNode; primary?: boolean; done?: boolean; onClick: () => void }) {
  // done = already logged (Wore it): a dark grey pill with white text, the same in light and dark mode
  return <button onClick={onClick} aria-pressed={done || undefined} className={`press w-full rounded-full px-4 py-[11px] text-[15px] font-semibold transition-colors ${done ? 'border-[1.2px] border-slate bg-slate text-white' : primary ? 'border-[1.2px] border-primary bg-primary text-cloud' : 'border-[1.2px] border-primary'}`}>{children}</button>
}

function SkipLink({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button onClick={onClick} className="-mt-0.5 self-center text-[13px] font-medium text-text/65 underline underline-offset-2">{children}</button>
}

function NoCloset() {
  return <Empty title="Add your first pieces" body="Once a few pieces are in your closet, Capsule suggests an outfit for every day." action={<Button to="/closet/add">Add pieces</Button>} />
}

/** Home — today (the default Home). */
export function Home() {
  const { state, today, weatherFor, forecast, setDraft, plan, toggleWore, toggleSkip } = useStore()
  const nav = useNavigate()
  const [ask, setAsk] = useState(false)
  const d = useDayOutfit(today, ask)
  const w = weatherFor(today)
  const unit = state.profile.unit
  const worn = !!d.outfit && state.wear.some((x) => x.outfitId === d.outfit!.id && x.wornOn === today)
  const wore = () => {
    if (!d.itemIds.length) return
    const outfitId = d.outfit?.id ?? plan({ date: today, itemIds: d.itemIds, occasion: d.occasion, reason: d.reason, suggested: true }).outfitId
    setTimeout(() => toggleWore(today, outfitId), 0)
    toast(worn ? 'No longer marked as worn' : 'Logged as worn today')
  }
  const change = () => { setDraft({ date: today, itemIds: d.itemIds, editingId: d.first?.id, occasion: d.occasion }); nav(`/planner/add?date=${today}`) }
  const build = () => { setDraft({ date: today, itemIds: [], occasion: d.occasion }); nav(`/planner/add?date=${today}`) }
  const hasCloset = state.items.some((i) => i.tagged && i.status === 'active')
  return (
    <Screen tabs>
      <div className="flex flex-col gap-2.5">
        <HomeHeader title={greeting()} date={today} />
        {!hasCloset ? <NoCloset /> : (
          <OutfitCard
            when={`Today · ${dayName(today)}`}
            weather={forecast ? `${deg(forecast.current, unit)} now · ${w && isRainy(w) ? 'rain later' : condition(forecast.currentCode)}` : 'Weather unavailable offline'}
            occasion={d.occasion} date={today} itemIds={d.itemIds} layout={d.outfit?.layout}
            reason={worn ? '' : d.reason} missing={worn ? [] : d.missing}
            actions={<><ActionButton onClick={change}>Change it</ActionButton><ActionButton primary={!worn} done={worn} onClick={wore}>{worn ? '✓ Wore it' : 'Wore it'}</ActionButton></>}
            quiet={d.skipped || d.rest ? <QuietDay when="today" skipped={d.skipped} onSuggest={() => setAsk(true)} onBuild={build} onUndo={() => toggleSkip(today)} /> : undefined}
            skip={!worn && !d.first && <SkipLink onClick={() => { setAsk(false); toggleSkip(today); toast('No outfit needed today') }}>No outfit needed today</SkipLink>}
          />
        )}
        {d.planned.length > 1 && <Link to={`/planner?date=${today}`} className="-mt-1 text-center text-[13px] font-medium text-text/65">+ {d.planned.length - 1} more outfit today →</Link>}
        <ForYou />
      </div>
    </Screen>
  )
}

/** Home — evening: plan tomorrow. */
export function HomeEvening() {
  const { state, today, tomorrow, weatherFor, setDraft, plan, toggleSkip } = useStore()
  const nav = useNavigate()
  const [ask, setAsk] = useState(false)
  const t = useDayOutfit(tomorrow, ask)
  const wt = weatherFor(tomorrow)
  const unit = state.profile.unit
  const build = () => { setDraft({ date: tomorrow, itemIds: [], occasion: t.occasion }); nav(`/planner/add?date=${tomorrow}`) }
  const change = () => { setDraft({ date: tomorrow, itemIds: t.itemIds, editingId: t.first?.id, occasion: t.occasion }); nav(`/planner/add?date=${tomorrow}`) }
  const looksGood = () => { if (!t.first && t.itemIds.length) { plan({ date: tomorrow, itemIds: t.itemIds, occasion: t.occasion, reason: t.reason, suggested: true }); toast('Saved to your plan') } nav(`/planner?date=${tomorrow}`) }
  const hasCloset = state.items.some((i) => i.tagged && i.status === 'active')
  return (
    <Screen tabs>
      <div className="flex flex-col gap-2.5">
        <HomeHeader title="Good evening" date={today} />
        {!hasCloset ? <NoCloset /> : (
          <OutfitCard
            when={`Tomorrow · ${dayName(tomorrow)}`}
            weather={wt ? `${deg(wt.high, unit)} / ${deg(wt.low, unit)}${isRainy(wt) ? ' · rain' : ` · ${condition(wt.code)}`}` : 'Weather unavailable offline'}
            occasion={t.occasion} date={tomorrow} itemIds={t.itemIds} layout={t.outfit?.layout}
            reason={t.first ? `✓ Planned. ${t.reason}` : t.reason ? `Suggested: ${t.reason}` : ''} missing={t.missing}
            actions={<><ActionButton onClick={change}>Change it</ActionButton><ActionButton primary onClick={looksGood}>{t.first ? 'View in Planner' : 'Looks good'}</ActionButton></>}
            quiet={t.skipped || t.rest ? <QuietDay when="tomorrow" skipped={t.skipped} onSuggest={() => setAsk(true)} onBuild={build} onUndo={() => toggleSkip(tomorrow)} /> : undefined}
            skip={!t.first && <SkipLink onClick={() => { setAsk(false); toggleSkip(tomorrow); toast('No outfit needed tomorrow') }}>No outfit needed tomorrow</SkipLink>}
          />
        )}
        <ForYou />
      </div>
    </Screen>
  )
}

/** Your own photo of an outfit, as a small round badge on its tile. */
function PhotoBadge({ id }: { id: string }) {
  const url = useImage(id)
  return <span className="absolute top-2 left-2 h-9 w-9 overflow-hidden rounded-full border-2 border-bg bg-cloud shadow-overlay" title="Saved from your photo">{url && <img src={url} alt="Your outfit photo" className="h-full w-full object-cover" />}</span>
}

/** Your favorite outfits as a grid of tiles with "Edit" and "Plan it" — used on the Favorites page and in Closet → Outfits. */
/** Closet → Outfits grid. With `itemId`, it lists every outfit that piece is in instead (item page → "In N saved outfits"). */
export function FavoritesGrid({ itemId }: { itemId?: string } = {}) {
  const { state, tomorrow, setDraft, removeFavorite } = useStore()
  const nav = useNavigate()
  const favs = state.outfits.filter((o) => o.itemIds.length && (itemId ? o.itemIds.includes(itemId) : o.isFavorite)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const wear = (o: (typeof favs)[number]) => { setDraft({ date: tomorrow, itemIds: o.itemIds, layout: o.layout, occasion: occasionLabel(state, tomorrow) }); nav(`/planner/details?date=${tomorrow}`) }
  const build = () => { setDraft({ date: tomorrow, itemIds: [], occasion: occasionLabel(state, tomorrow), forOutfits: true }); nav(`/planner/add?date=${tomorrow}`) }
  const edit = (o: (typeof favs)[number]) => { setDraft({ date: tomorrow, itemIds: o.itemIds, layout: o.layout, occasion: occasionLabel(state, tomorrow), forOutfits: true, outfitId: o.id }); nav('/planner/canvas') }
  const snap = (
    <Link to="/closet/snap" className="press flex items-center gap-3 rounded-lg bg-surface p-4">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-cloud"><Icon name="camera" /></span>
      <span className="min-w-0 flex-1"><Heading size={16}>Snap your outfit</Heading><span className="block text-[13px] text-text/65">Take a photo of what you’re wearing and match it to your closet.</span></span>
      <Icon name="chev" size={20} />
    </Link>
  )
  if (itemId && !favs.length) return <Empty icon="heart" title="Not in any outfits" body="Outfits with this piece show up here." />
  if (!favs.length) return <>{snap}<Empty icon="heart" title="No saved outfits yet" body="Snap one above, or build an outfit and tap the heart on the canvas." action={<Button onClick={build}>Build an outfit</Button>} /></>
  return (
    <>
      {!itemId && snap}
      <div className="grid grid-cols-2 gap-3">
        {favs.map((o) => (
          <div key={o.id} className="flex flex-col overflow-hidden rounded-[18px] bg-surface">
            <div className="relative h-[190px] bg-tile">
              <Collage itemIds={o.itemIds} layout={o.layout} width={171} height={186} top={10} padX={8} />
              {o.photoId && <PhotoBadge id={o.photoId} />}
              {o.isFavorite && <button onClick={() => { removeFavorite(o.id); toast('Removed from favorites') }} aria-label="Remove from favorites" className="absolute top-2 right-2 flex h-8 w-8 items-center justify-center rounded-full bg-bg">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>
              </button>}
            </div>
            <div className="flex border-t border-border text-[14px] font-semibold">
              <button onClick={() => edit(o)} className="flex-1 py-2.5">Edit</button>
              <span className="my-2 w-px bg-border" />
              <button onClick={() => wear(o)} className="flex-1 py-2.5">Plan it</button>
            </div>
          </div>
        ))}
      </div>
      {!itemId && <button onClick={build} className="flex h-11 items-center justify-center rounded-full border-[1.2px] border-dashed border-accent text-[14px] font-medium text-text/70">+ Build a new outfit</button>}
    </>
  )
}

/** Favorites — outfits you hearted on the Canvas (or saved with "Save to favorites"). */
export function Favorites() {
  return (
    <Screen tabs>
      <div className="flex flex-col gap-4">
        <BackBar />
        <Header title="Favorites" body="Outfits you love, ready to wear again. Tap the heart while building an outfit to save it here." />
        <FavoritesGrid />
      </div>
    </Screen>
  )
}

