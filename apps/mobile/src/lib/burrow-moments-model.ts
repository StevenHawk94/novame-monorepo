import { burrowLocalDay } from './burrow-local-day';
import type { AdventureJournalJob } from './adventure-journal-jobs';
import type { HistoryRow } from './burrow-history';
import type { MajorUpdateCatalogItem } from './app-major-update-api';
import names from './burrow-moment-names.json';

export type MomentKind = 'water' | 'feed' | 'journal' | 'affection' | 'game' | 'log-day' | 'letter' | 'toy' | 'rage' | 'gift' | 'surprise';

export function momentKind(row: HistoryRow): MomentKind | null {
  if (!('event_type' in row)) return null;
  switch (row.event_type) {
    case 'room_need_refilled': return ['water','fertilizer'].includes(row.payload.need) ? 'water' : ['food','leaf'].includes(row.payload.need) ? 'feed' : null;
    case 'memory_created': return row.payload.kind === 'love_note' ? 'letter' : 'journal';
    case 'affection_sent': return 'affection';
    case 'game_played': return 'game';
    case 'adventure_record_saved': return row.payload.journalKind === 'tap_your_day' ? 'log-day' : 'journal';
    case 'toy_interacted': return 'toy';
    case 'rage_room_completed': return 'rage';
    case 'gift_sent': return 'gift';
    case 'surprise_sent': return 'surprise';
    default: return null;
  }
}

const affectionNames: Record<string, string> = {
  hug: 'hug', kiss: 'kiss', cuddle: 'cuddle', gratitude: 'thank you', miss_you: '“miss you”',
};
const productTypes:Record<string,string>={outfits:'Outfit',wallpapers:'Wallpaper',couple_dolls:'Plushie',
  cushions:'Cushion',tables:'Table',rugs:'Rug',vases:'Flower',flower_vases:'Vase',lamps:'Floor Lamp',windows:'Window',
  cabinets:'Cabinet',music_players:'Music Player',frames:'Photo Frame',dresser_plants:'Kettle',
  light_strings:'String Lights',ladders:'Ladder',shelves:'Floating Shelf',shelf_decor:'Decoration',our_room:'Room'};
const gameNames:Record<string,string>=names.games,monsterNames:Record<string,string>={...names.monsters,...names.together};

function gameName(value: string | undefined) {
  if (!value) return 'a game';
  if(gameNames[value])return gameNames[value];
  return value.replace(/[_-]+/g, ' ').replace(/\b\w/g, character => character.toUpperCase());
}

export function momentDescription(row: HistoryRow, selfId: string, partnerName: string, catalog:readonly MajorUpdateCatalogItem[]=[], memoriesLabel = 'memories room'): string {
  if (!('event_type' in row)) return '';
  const self = row.actor_id === selfId;
  const actor = self ? 'You' : partnerName;
  if(row.event_type==='room_need_refilled'&&row.payload.need==='leaf')return `${actor} fed ${row.target_id===selfId?'your':`${partnerName}'s`} bunny some greens`;
  if(row.event_type==='room_need_refilled'&&row.payload.need==='fertilizer')return `${actor} fertilized ${row.target_id===selfId?'your':`${partnerName}'s`} flower`;
  switch (momentKind(row)) {
    case 'water': return !row.target_id?(self?'You watered the flower':`${actor} watered your flower`)
      : `${actor} watered ${row.target_id===selfId?'your':self?`${partnerName}'s`:'their'} flower`;
    case 'feed': return !row.target_id?(self?'You fed your bunny':`${actor} fed their bunny`)
      : `${actor} fed ${row.target_id===selfId?'your':self?`${partnerName}'s`:'their'} bunny`;
    case 'journal': return row.event_type === 'adventure_record_saved'
      ? `${actor} wrote a journal entry` : `${actor} answered a question in ${memoriesLabel}`;
    case 'affection': return row.payload.affectionType==='spicy'
      ? `${actor} sent ${self ? partnerName : 'you'} some heat 🔥`
      : `${actor} sent ${self ? partnerName : 'you'} a ${affectionNames[row.payload.affectionType] ?? 'little love'}`;
    case 'game': return `You and ${partnerName} played ${gameName(row.payload.gameId)}`;
    case 'log-day': return self ? 'You recapped your day' : `${actor} recapped their day`;
    case 'letter': return self ? `You sent ${partnerName} a love note` : `${actor} sent you a love note`;
    case 'toy': {
      const count = Math.max(1, Number(row.payload.count) || 1);
      return `${actor} squished ${self ? `${partnerName}'s` : 'your'} plushie ${count} ${count === 1 ? 'time' : 'times'}`;
    }
    case 'rage':
      if(row.payload.monsterId?.startsWith('together_'))return `You and ${partnerName} tamed "${monsterNames[row.payload.monsterId]??'a monster'}" together`;
      return `${actor} tamed "${monsterNames[row.payload.monsterId] ?? row.payload.monsterName ?? 'a monster'}"`;
    case 'gift': {
      const item=catalog.find(item=>item.stable_id===row.payload.itemId);
      const title=row.payload.productName||item?.title;
      const category=row.payload.productCategory||item?.category;
      const type=category?(productTypes[category]??category.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase())):'Gift';
      return `${actor} sent ${self?partnerName:'you'} a gift 🎁${title?` · ${type}-${title}`:''}`;
    }
    case 'surprise': return `${actor} sent ${self?partnerName:'you'} a surprise`;
    default: return '';
  }
}

export function momentLocalDate(value: string, timezone: string): string {
  try {
    return burrowLocalDay(Date.parse(value), timezone);
  } catch { return value.slice(0, 10); }
}

/** An author's saved input bridges local commit, event summary and history.
 * Explicit history visibility and subsequent server edits always win. */
export function projectOwnRecaps(rows: HistoryRow[], jobs: readonly AdventureJournalJob[],
  owner: string, scope: string, timezone: string, today: string): HistoryRow[] {
  const references = new Map<string, number>();
  rows.forEach((row, i) => {
    if ('event_type' in row && row.event_type === 'adventure_record_saved' && row.actor_id === owner && row.reference_id)
      references.set(row.reference_id, i);
  });
  let result = rows;
  for (const job of jobs) {
    if (job.owner !== owner || job.scope !== scope || job.confirmedRecordId || (job.blocked && !job.snapshot)) continue;
    const recordId = job.snapshot?.reflectId ?? job.draft?.reflectId;
    const index = recordId ? references.get(recordId) : undefined;
    const existing = index === undefined ? undefined : rows[index];
    if (existing && existing.record !== undefined) continue;
    const stamp = existing?.created_at ?? job.savedAt;
    if (!stamp || (!existing && job.snapshot && momentLocalDate(stamp, timezone) !== today)) continue;
    const input = job.input;
    const record = { id: recordId ?? job.id, body: input.body, shared: !!input.shareToPartner, version: 1,
      mood: input.journalMood, photoId: input.journalPhotoId,
      items: (input.selectedItems ?? []).map(item => ({ itemId: item.itemId, label: item.label ?? item.itemId, memory: null })) };
    if (result === rows) result = rows.slice();
    if (index !== undefined) result[index] = { ...rows[index], record };
    else result.push({ id: 'local-recap:' + job.id, actor_id: owner, event_type: 'adventure_record_saved',
      reference_id: record.id, created_at: stamp, localDate: momentLocalDate(stamp, timezone),
      payload: { journalKind: input.mode === 'prompt' ? 'tap_your_day' : 'write_freely' }, record });
  }
  return result === rows ? rows : result.sort((a,b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
}
