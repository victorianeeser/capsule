import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { BackBar, Button, Chip, Eyebrow, ListRow, Screen, Title } from '../ui'
import { useStore } from '../lib/store'
import { toast } from '../lib/toast'
import { makeBackup } from '../lib/db'
import { fmtMonthDay, today } from '../lib/dates'

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function Settings() {
  const { state, setProfile, loadDemo, resetAll, loadBackup } = useStore()
  const nav = useNavigate()
  const p = state.profile
  const [confirm, setConfirm] = useState(false)
  const [demoAdded, setDemoAdded] = useState(false)
  const [pending, setPending] = useState<File | null>(null) // a closet file picked, waiting for "Replace"
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  // Save everything (pieces, photos, outfits, plans, wear log) to one file. On a phone it opens the share sheet
  // (Save to Files); on a laptop it downloads.
  const saveFile = async () => {
    if (busy) return
    setBusy(true)
    try {
      const blob = await makeBackup(state)
      const name = `capsule-closet-${today()}.json`
      const file = new File([blob], name, { type: 'application/json' })
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'Capsule closet' }) } catch (e) { if ((e as Error).name === 'AbortError') return; throw e }
      } else {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob); a.download = name; a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 1000)
      }
      setProfile({ lastBackup: today() })
      toast('Closet saved to a file')
    } catch { toast('Couldn’t save the file') } finally { setBusy(false) }
  }
  const loadFile = async () => {
    if (!pending || busy) return
    setBusy(true)
    try { const n = await loadBackup(pending); toast(`Closet loaded · ${n} ${n === 1 ? 'piece' : 'pieces'}`); setPending(null) }
    catch { toast('That isn’t a Capsule closet file') } finally { setBusy(false) }
  }
  const workDays = p.routine.map((t, i) => (t === 'work' ? DAY[i] : '')).filter(Boolean)
  return (
    <Screen tabs>
      <div className="flex flex-col gap-1">
        <BackBar label="Home" />
        <Title>Settings</Title>

        <div className="pt-3">
          <Eyebrow className="text-[11px]">Your week</Eyebrow>
          <ListRow title="Weekly routine" detail={`${workDays.length ? `${workDays[0]}–${workDays[workDays.length - 1]}` : 'No work days'} · Work ${p.workHours}`} to="/onboarding/routine?from=settings" />
        </div>

        <div className="pt-3">
          <Eyebrow className="text-[11px]">Weather</Eyebrow>
          <ListRow title="Home city" detail={p.city} to="/onboarding/city?from=settings" />
          <div className="flex items-center justify-between border-b border-border py-3.5">
            <span className="text-[16px] font-medium">Temperature</span>
            <div className="flex gap-2">{(['F', 'C'] as const).map((u) => <Chip key={u} small label={`°${u}`} selected={p.unit === u} onClick={() => setProfile({ unit: u })} />)}</div>
          </div>
        </div>

        <div className="pt-3">
          <Eyebrow className="text-[11px]">Appearance</Eyebrow>
          <div className="flex flex-col gap-2.5 border-b border-border py-3.5">
            <span className="text-[16px] font-medium">Theme</span>
            <div className="flex gap-2">{([['light', 'Light'], ['dark', 'Dark'], ['system', 'Match my phone']] as const).map(([v, l]) => <Chip key={v} small label={l} selected={(p.theme ?? 'light') === v} onClick={() => setProfile({ theme: v })} />)}</div>
          </div>
        </div>

        <div className="pt-3">
          <Eyebrow className="text-[11px]">Outfit rules</Eyebrow>
          <div className="flex items-center justify-between border-b border-border py-3.5">
            <div><p className="text-[16px] font-medium">Don’t repeat a piece within</p><p className="text-[13px] text-text-muted">Work weeks never repeat Mon–Fri</p></div>
            <div className="flex items-center gap-3">
              <button onClick={() => setProfile({ repeatDays: Math.max(1, p.repeatDays - 1) })} className="h-8 w-8 rounded-full bg-surface text-[18px]" aria-label="Fewer days">−</button>
              <span className="w-14 text-center text-[15px] font-semibold">{p.repeatDays} days</span>
              <button onClick={() => setProfile({ repeatDays: Math.min(14, p.repeatDays + 1) })} className="h-8 w-8 rounded-full bg-surface text-[18px]" aria-label="More days">+</button>
            </div>
          </div>
        </div>

        <div className="pt-3">
          <Eyebrow className="text-[11px]">Your data</Eyebrow>
          <p className="py-3 text-[13px] leading-[1.4] text-text/70">Everything is saved on this device and works offline. Save your closet to a file now and then — it keeps every piece and photo, and it’s how you move your closet to another device.</p>
          <div className="flex flex-col gap-2.5">
            <Button onClick={saveFile}>{busy && !pending ? 'Saving…' : 'Save closet to a file'}</Button>
            <p className="-mt-1 text-center text-[12px] text-text/60">{p.lastBackup ? `Last saved ${p.lastBackup === today() ? 'today' : fmtMonthDay(p.lastBackup)}` : 'Not saved to a file yet'}</p>
            <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setPending(f) }} />
            {pending ? (
              <>
                <p className="text-center text-[12px] text-text/70">Load “{pending.name}”? It replaces everything on this device — your closet, photos, outfits and plans.</p>
                <div className="flex gap-2.5">
                  <Button variant="secondary" onClick={() => setPending(null)}>Cancel</Button>
                  <Button onClick={loadFile}>Replace</Button>
                </div>
              </>
            ) : <Button variant="secondary" onClick={() => fileRef.current?.click()}>Load a closet file</Button>}
            <Button variant="secondary" onClick={() => { loadDemo(); setDemoAdded(true); toast('Demo closet added') }}>{demoAdded ? '✓ Demo closet added' : 'Load demo closet'}</Button>
            {confirm ? (
              <div className="flex gap-2.5">
                <Button variant="secondary" onClick={() => setConfirm(false)}>Cancel</Button>
                <Button onClick={async () => { await resetAll(); nav('/', { replace: true }) }}>Erase all</Button>
              </div>
            ) : <Button variant="text" onClick={() => setConfirm(true)}>Erase everything on this device</Button>}
            {confirm && <p className="text-center text-[12px] text-text/60">Deletes your closet, photos, outfits and plans. This can’t be undone.</p>}
          </div>
        </div>
      </div>
    </Screen>
  )
}
