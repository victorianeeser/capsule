import { get, set, del, keys } from 'idb-keyval'
import type { State } from './types'

/**
 * On-device storage (IndexedDB). The whole app state is one JSON record; photos are
 * stored separately as Blobs so the state stays small. Swapping this module for
 * Supabase later keeps the rest of the app unchanged.
 */
const STATE_KEY = 'capsule:state:v1'
const IMG = 'capsule:img:'

export const loadState = () => get<State>(STATE_KEY)

/**
 * Ask the browser to keep Capsule's storage: without this, Chrome/Safari may clear a site's data when the device
 * runs low on space. Installed Home Screen apps are usually granted it; it's quietly ignored if refused.
 */
export async function keepStorage() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist() } catch { /* not supported */ }
}

/* ---------------- Closet file (Settings → Your data) ---------------- */
/** One file with everything: the app state plus every photo (as data URLs). */
export interface Backup { app: 'capsule'; format: 1; savedAt: string; state: State; images: Record<string, string> }

const toDataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(b) })

export async function makeBackup(state: State): Promise<Blob> {
  const images: Record<string, string> = {}
  for (const k of await keys()) {
    const key = String(k)
    if (!key.startsWith(IMG)) continue
    const blob = await get<Blob>(key)
    if (blob) images[key.slice(IMG.length)] = await toDataUrl(blob)
  }
  const b: Backup = { app: 'capsule', format: 1, savedAt: new Date().toISOString(), state, images }
  return new Blob([JSON.stringify(b)], { type: 'application/json' })
}

/** Reads a closet file; throws if it isn't one. */
export async function readBackup(file: Blob): Promise<Backup> {
  const b = JSON.parse(await file.text()) as Backup
  if (b?.app !== 'capsule' || !b.state || !Array.isArray(b.state.items)) throw new Error('Not a Capsule closet file')
  return b
}

/** Replaces everything on this device with the file's contents (photos first, then the state). */
export async function restoreBackup(b: Backup) {
  await eraseAll()
  for (const [id, url] of Object.entries(b.images ?? {})) {
    await set(IMG + id, await (await fetch(url)).blob())
    invalidateImage(id)
  }
  await set(STATE_KEY, b.state)
}
export const saveState = (s: State) => set(STATE_KEY, s)

export const saveImage = (id: string, blob: Blob) => set(IMG + id, blob)
export const loadImage = (id: string) => get<Blob>(IMG + id)
export const deleteImage = (id: string) => del(IMG + id)

export async function eraseAll() {
  const all = await keys()
  await Promise.all(all.filter((k) => String(k).startsWith('capsule:')).map((k) => del(k)))
}

/** Object-URL cache so each photo is decoded once per session. */
const urls = new Map<string, string>()
const listeners = new Map<string, Set<() => void>>()
export function imageUrl(id: string) { return urls.get(id) }
export async function ensureImageUrl(id: string) {
  if (urls.has(id)) return urls.get(id)!
  const blob = await loadImage(id)
  if (!blob) return undefined
  const u = URL.createObjectURL(blob)
  urls.set(id, u)
  return u
}
export function invalidateImage(id: string) {
  const u = urls.get(id)
  if (u) URL.revokeObjectURL(u)
  urls.delete(id)
  listeners.get(id)?.forEach((f) => f())
}
export function onImageChange(id: string, f: () => void) {
  if (!listeners.has(id)) listeners.set(id, new Set())
  listeners.get(id)!.add(f)
  return () => listeners.get(id)!.delete(f)
}
