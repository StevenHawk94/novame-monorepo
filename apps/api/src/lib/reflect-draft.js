import { createClient } from '@supabase/supabase-js'
import {
  tapYourDaySelectionLimit, tapYourDayChoice, cleanCustomTapItem,
  CUSTOM_TAP_SELECTION_VERSION, MAX_REFLECT_ITEMS, TAP_YOUR_DAY_VERSION, ITEM_DISPLAY_CATALOG,
} from '@novame/engine'

import { getMergedDictionary } from '@/lib/remote-items'
import {
  isUsableReflectMemoryCopy,
  neutralizeReflectMemoryCopy,
  runReflectCopy,
} from '@/lib/reflect-ai'
import { cleanConnectionEvents } from '@/lib/connection-insight-v8'

export const MAX_BODY_CHARS = 5000

export function journalKindForInput(input, resolvedMode = null) {
  if (typeof input?.friendUserId === 'string' && input.friendUserId) return 'remember_together'
  const mode = resolvedMode || input?.mode
  if (mode === 'prompt') return 'tap_your_day'
  return 'write_freely'
}

export function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
}
export function isoWeek(dateStr) {
  const parts = dateStr.split('-').map(Number)
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7)
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

export async function resolveDraftInput(supabase, input, { recordOnly = false } = {}) {
  const mode = input.mode === 'prompt' || input.mode === 'items' ? input.mode : 'typing'
  const body = typeof input.body === 'string' ? input.body.trim() : ''
  if (body.length > MAX_BODY_CHARS) return { error: 'too_long' }
  if (mode === 'typing' && !body) return { error: 'empty' }
  const selectionLimit = tapYourDaySelectionLimit(input.selectionVersion)
  const isTapYourDay = selectionLimit > 0 && mode === 'prompt'
  if (input.selectionVersion != null && !isTapYourDay) return { error: 'invalid_selection_version' }

  // Writing never infers icons, including requests from older clients.
  if (mode === 'typing') return { mode, body, matches: [], removedMatches: [] }
  // Current/v4 manual allowlists resolve locally, with frozen v4 meanings.
  if (isTapYourDay && [TAP_YOUR_DAY_VERSION, 'tap-your-day-v4'].includes(input.selectionVersion)) {
    if (!Array.isArray(input.selectedItems) || (!input.selectedItems.length && !(recordOnly && input.journalMood && input.selectionVersion===TAP_YOUR_DAY_VERSION))) return { error: 'empty' }
    if (input.selectedItems.length > selectionLimit) return { error: 'too_many_items' }
    const matches = [], seen = new Set()
    for (const selected of input.selectedItems) {
      const choice = typeof selected?.itemId === 'string' ? tapYourDayChoice(selected.itemId, input.selectionVersion) : null
      if (!choice) return { error: 'invalid_selection_item' }
      if (seen.has(choice.itemId)) continue
      seen.add(choice.itemId)
      matches.push({ itemId: choice.itemId, displayName: choice.label, label: choice.label,
        rarity: ITEM_DISPLAY_CATALOG[choice.itemId]?.rarity || 'common', sourceExcerpt: '',
        selectionLabel: choice.label, selectionKind: choice.kind, ...(choice.custom ? { custom: true } : {}) })
    }
    return { mode, body, matches, removedMatches: [] }
  }
  // Legacy manual picks retain their IDs and display metadata, not matching rules.
  const dictionary = await getMergedDictionary(input.matchingVersion?.itemsVersion || '0')
  let matches = []
  let removedMatches = []
  {
    if (!Array.isArray(input.selectedItems) || input.selectedItems.length === 0) {
      return { error: 'empty' }
    }
    if (isTapYourDay && input.selectedItems.length > selectionLimit) return { error: 'too_many_items' }
    // Other Reflect modes have no product/display cap. This ceiling only
    // rejects abnormal request payloads; selections are never sliced or hidden.
    if (!isTapYourDay && input.selectedItems.length > MAX_REFLECT_ITEMS) return { error: 'too_many_items' }
    const seen = new Set()
    for (const selected of input.selectedItems) {
      const itemId = typeof selected?.itemId === 'string' ? selected.itemId : ''
      if (!itemId || seen.has(itemId)) continue
      if (!Object.prototype.hasOwnProperty.call(dictionary.items, itemId)) return { error: 'unknown_item' }
      if (selected.custom === true && input.selectionVersion !== CUSTOM_TAP_SELECTION_VERSION) return { error: 'invalid_selection_item' }
      const item = dictionary.items[itemId]
      if (!item) return { error: 'unknown_item' }
      const choice = input.selectionVersion === CUSTOM_TAP_SELECTION_VERSION && selected.custom === true
        ? cleanCustomTapItem(selected, dictionary)
        : isTapYourDay ? tapYourDayChoice(itemId, input.selectionVersion) : null
      if (isTapYourDay && !choice) return { error: 'invalid_selection_item' }
      seen.add(itemId)
      matches.push({
        itemId,
        displayName: choice?.label || item.displayName,
        rarity: item.rarity,
        label: choice?.label || item.displayName,
        // A chosen representative icon is not a keyword match. The accepted
        // curated label is server-owned; custom labels are validated user data.
        // The optional note remains separate from both.
        sourceExcerpt: isTapYourDay ? '' : body || '',
        ...(choice ? { selectionLabel: choice.label, selectionKind: choice.kind, ...(choice.custom ? { custom: true } : {}) } : {}),
      })
    }
  }
  return { mode, body, matches, removedMatches }
}

function firstWords(value, maxWords = 30) {
  const clean = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
  if (!clean) return ''
  return clean.split(' ').slice(0, maxWords).join(' ').slice(0, 500)
}

export function createMemoryFallbacks({ body, matches }) {
  if (!body.trim()) return {}
  return Object.fromEntries(matches.map((item) => {
    // On an outage, retain the chosen fact, never copy an unrelated note to
    // every item (nor infer a specific fish from a Meat & Seafood icon).
    const description = item.selectionLabel
      ? (item.selectionLabel === 'Just Me' ? 'Time alone.' : `${item.selectionLabel}.`)
      : neutralizeReflectMemoryCopy(firstWords(item.sourceExcerpt || body)) || firstWords(item.displayName)
    return [item.itemId, description]
  }).filter(([, value]) => value))
}

export async function createMemoryCopy({
  body, matches, generateBunny, extractConnectionEvents = false, localDate = null,
}) {
  if (!body.trim() || (matches.length === 0 && !extractConnectionEvents)) {
    return { memories: {}, bubble: null, connectionEvents: [], usage: null }
  }
  const fallbacks = createMemoryFallbacks({ body, matches })
  try {
    const copy = await runReflectCopy({
      journal: body,
      generateBunny,
      extractConnectionEvents,
      localDate,
      items: matches.map((item) => ({
        id: item.itemId,
        name: item.displayName,
        evidence: item.sourceExcerpt || '',
        ...(item.selectionLabel ? { selectionLabel: item.selectionLabel, selectionKind: item.selectionKind } : {}),
      })),
    })
    const memories = Object.fromEntries(matches.map((item) => {
      const generated = copy.data.items?.[item.itemId]
      return [
        item.itemId,
        isUsableReflectMemoryCopy(generated) ? generated : fallbacks[item.itemId] || '',
      ]
    }).filter(([, value]) => value))
    return {
      memories,
      bubble: copy.data.bunnyText || null,
      connectionEvents: cleanConnectionEvents(copy.data.connectionEvents, localDate),
      usage: copy,
      error: null,
    }
  } catch (error) {
    // A matched item always has deterministic source evidence. AI outages must
    // not turn a paid user's item into an empty or contradictory memory.
    return { memories: fallbacks, bubble: null, connectionEvents: [], usage: null, error }
  }
}
