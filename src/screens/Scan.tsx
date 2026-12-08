import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { BackBar, Body, Button, Card, Header, Heading, Icon, Screen } from '../ui'
import { useStore } from '../lib/store'
import { toast } from '../lib/toast'
import { ItemImage, PhotoPicker } from '../components'
import { CATEGORY_ONE, kindOf, type Item } from '../lib/types'

/**
 * Scan an outfit (/closet/scan) — the quick way to get started: add one photo of something you wore,
 * Capsule "finds" each piece, matches it to your closet or adds it as a new piece, and saves the look.
 *
 * Simulated for the case study: there's no clothing detection model, so the scan always finds the pieces
 * in the sample outfit (white tee, wide-leg jeans, sneakers) at fixed spots in the photo. For the demo the
 * tee and sneakers always come up as new and the jeans as already owned, and "Add to my closet" changes
 * nothing — it just confirms and goes back, so the demo can be run again and again.
 */
// The demo outfit photo (upload this one with "Choose an outfit photo" — the scan boxes are placed for it).
// Kept in public/demo/outfit-scan.jpg; the app doesn't load it itself.

interface Found {
  key: string
  label: string                      // on the scan box
  box: { x: number; y: number; w: number; h: number } // fractions of the photo
  piece: Partial<Item> & Pick<Item, 'name' | 'category' | 'colors'>
  words: RegExp                      // names that give away the same piece in your closet
  needWords?: boolean                // most people own several jeans — only a wide-leg pair counts as this one
  demoNew?: boolean                  // demo: always shown as a new piece, even if you own it
}
const FOUND: Found[] = [
  { key: 'tee', label: 'White tee', box: { x: 0.3, y: 0.235, w: 0.315, h: 0.225 },
    piece: { name: 'White baby tee', category: 'top', kind: 'Short sleeve', colors: ['White'], materials: ['Cotton'], warmth: 'light', dressLevels: ['casual', 'work'] }, words: /\b(tee|t-shirt|baby)\b/, demoNew: true },
  { key: 'jeans', label: 'Wide-leg jeans', box: { x: 0.265, y: 0.42, w: 0.35, h: 0.475 },
    piece: { name: 'Wide-leg jeans', category: 'bottom', kind: 'Jeans', colors: ['Blue'], materials: ['Denim'], warmth: 'mid', dressLevels: ['casual'] }, words: /wide|baggy|relaxed|hollister/, needWords: true },
  { key: 'shoes', label: 'Sneakers', box: { x: 0.21, y: 0.86, w: 0.35, h: 0.087 },
    piece: { name: 'Samba sneakers', brand: 'Adidas', category: 'shoes', kind: 'Sneakers', colors: ['White', 'Black'], materials: ['Leather', 'Suede'], warmth: 'mid', dressLevels: ['casual'] }, words: /samba|adidas/, demoNew: true },
]

/** Cuts one found piece out of the outfit photo (a little extra room around it). */
async function cropPiece(photo: Blob, box: Found['box']): Promise<Blob> {
  const img = await createImageBitmap(photo)
  const pad = 0.02
  const x = Math.max(0, box.x - pad) * img.width, y = Math.max(0, box.y - pad) * img.height
  const w = Math.min(1, box.w + pad * 2) * img.width, h = Math.min(1, box.h + pad * 2) * img.height
  const c = document.createElement('canvas')
  c.width = Math.round(w); c.height = Math.round(h)
  c.getContext('2d')!.drawImage(img, x, y, w, h, 0, 0, c.width, c.height)
  return new Promise((res) => c.toBlob((b) => res(b!), 'image/jpeg', 0.92))
}

type Phase = 'pick' | 'scanning' | 'results'

export function ScanOutfit() {
  const { state } = useStore()
  const nav = useNavigate()
  const fromOnboarding = useSearchParams()[0].get('from') === 'onboarding'
  const [phase, setPhase] = useState<Phase>('pick')
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [url, setUrl] = useState<string>()
  const [shown, setShown] = useState(0)            // how many boxes have appeared during the scan
  const [crops, setCrops] = useState<Record<string, string>>({})
  const [skip, setSkip] = useState<Set<string>>(new Set())

  useEffect(() => { if (!photo) return; const u = URL.createObjectURL(photo); setUrl(u); return () => URL.revokeObjectURL(u) }, [photo])

  // The scan: a sweep over the photo, then each piece gets a box, one after another.
  useEffect(() => {
    if (phase !== 'scanning' || !photo) return
    let live = true
    Promise.all(FOUND.map(async (f) => [f.key, URL.createObjectURL(await cropPiece(photo, f.box))] as const)).then((c) => live && setCrops(Object.fromEntries(c)))
    const timers = [...FOUND.map((_, n) => setTimeout(() => setShown(n + 1), 1600 + n * 550)), setTimeout(() => setPhase('results'), 1600 + FOUND.length * 550 + 700)]
    return () => { live = false; timers.forEach(clearTimeout) }
  }, [phase, photo])

  // Already own it? Score each closet piece in the same category: a telling name (Samba, tee…), the same type,
  // a shared color. The best one that's clearly the same piece is used instead of adding a copy.
  const closet = state.items.filter((i) => i.status === 'active' && i.tagged)
  const matchOf = useMemo(() => Object.fromEntries(FOUND.map((f) => {
    if (f.demoNew) return [f.key, undefined]
    const score = (i: Item) => {
      if (f.needWords && !f.words.test(`${i.name} ${i.brand ?? ''}`.toLowerCase())) return -9
      const k = kindOf(i)
      const shared = i.colors.filter((c) => f.piece.colors.includes(c)).length
      return (f.words.test(`${i.name} ${i.brand ?? ''}`.toLowerCase()) ? 3 : 0) + (k === f.piece.kind ? 2 : k ? -3 : 0) + (i.colors[0] === f.piece.colors[0] ? 2 : shared ? 1 : -4)
    }
    const best = closet.filter((i) => i.category === f.piece.category).map((i) => [i, score(i)] as const).sort((a, b) => b[1] - a[1])[0]
    return [f.key, best && best[1] >= 3 ? best[0] : undefined]
  })), [closet]) // eslint-disable-line react-hooks/exhaustive-deps

  const start = (b: Blob) => { setPhoto(b); setShown(0); setSkip(new Set()); setPhase('scanning') }

  const adding = FOUND.filter((f) => !matchOf[f.key] && !skip.has(f.key))
  // Demo only: nothing is saved — confirm and head back to the closet.
  const save = () => {
    toast(adding.length ? `${adding.length} ${adding.length === 1 ? 'piece' : 'pieces'} added to your closet` : 'All set')
    nav(fromOnboarding ? '/onboarding/pieces' : '/closet', { replace: true })
  }

  if (phase === 'pick') return (
    <Screen tabs={!fromOnboarding}>
      <div className="flex flex-col gap-4">
        <BackBar />
        <Header eyebrow="Fastest way to start" title="Scan an outfit" body="Add one photo of something you’ve worn. Capsule finds each piece and adds it to your closet — no tagging." />
        <PhotoPicker multiple={false} onFiles={(f) => start(f[0])} className="w-full">
          <Card className="flex flex-col gap-1.5"><span className="flex items-center gap-2.5 text-[17px] font-semibold"><Icon name="camera" />Choose an outfit photo</span><Body>A mirror selfie or a full-length photo works best.</Body></Card>
        </PhotoPicker>
      </div>
    </Screen>
  )

  const boxes = phase === 'results' ? FOUND.length : shown
  return (
    <Screen tabs={!fromOnboarding}>
      <div className="flex flex-col gap-4">
        <BackBar onBack={phase === 'results' ? () => setPhase('pick') : undefined} />
        <Header title={phase === 'scanning' ? 'Scanning…' : `We found ${FOUND.length} pieces`} body={phase === 'scanning' ? (shown ? `Found ${FOUND[shown - 1].label.toLowerCase()}` : 'Looking for clothes in your photo') : 'Check them over, then add them to your closet.'} />
        <div className={`relative mx-auto overflow-hidden rounded-lg bg-tile transition-all duration-500 ${phase === 'results' ? 'w-[40%]' : 'w-full'}`}>
          {url && <img src={url} alt="Your outfit" className="block w-full" />}
          {phase === 'scanning' && <span className="scan-line pointer-events-none absolute inset-x-0 h-16" aria-hidden />}
          {FOUND.slice(0, boxes).map((f) => (
            <span key={f.key} className="pop-in absolute rounded-md border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.25)]"
              style={{ left: `${f.box.x * 100}%`, top: `${f.box.y * 100}%`, width: `${f.box.w * 100}%`, height: `${f.box.h * 100}%` }}>
              {phase === 'scanning' && <span className="absolute -top-3 left-1.5 whitespace-nowrap rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-cloud">{f.label}</span>}
            </span>
          ))}
        </div>
        {phase === 'results' && (
          <div className="unfold flex flex-col gap-2">
            {FOUND.map((f) => {
              const m = matchOf[f.key]
              const off = skip.has(f.key)
              return (
                <div key={f.key} className={`flex items-center gap-3 rounded-lg bg-surface p-2 transition-opacity ${off ? 'opacity-50' : ''}`}>
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-tile">
                    {m ? <ItemImage item={m} size={44} /> : crops[f.key] && <img src={crops[f.key]} alt="" className="h-full w-full object-cover" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <Heading size={15}>{m ? m.name : f.piece.name}</Heading>
                    <span className="block truncate text-[12px] text-text-muted">{[f.piece.kind, CATEGORY_ONE[f.piece.category], ...f.piece.colors].join(' · ')}</span>
                    <span className={`mt-0.5 inline-block rounded-full px-2 py-px text-[11px] font-semibold ${m ? 'bg-cloud text-text/70' : 'bg-brown-soft text-brown'}`}>{m ? 'Already in your closet' : off ? 'Not adding' : 'New · will be added'}</span>
                  </span>
                  {!m && (
                    <button onClick={() => setSkip((s) => { const n = new Set(s); if (n.has(f.key)) n.delete(f.key); else n.add(f.key); return n })} aria-pressed={!off} aria-label={off ? `Add ${f.piece.name}` : `Don’t add ${f.piece.name}`}
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-[1.5px] ${off ? 'border-accent' : 'border-primary bg-primary text-cloud'}`}>{!off && <Icon name="check" size={16} />}</button>
                  )}
                </div>
              )
            })}
            <Button onClick={save}>{adding.length ? `Add ${adding.length} ${adding.length === 1 ? 'piece' : 'pieces'} to my closet` : 'Done'}</Button>
          </div>
        )}
      </div>
    </Screen>
  )
}
