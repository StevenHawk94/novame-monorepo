import { kMomentsArchive } from '../shared/storage/keys';
import { burrowLocalDay } from './burrow-local-day';
import { storage } from './storage';
import type { HistoryCursor, HistoryPage, HistoryRow } from './burrow-history';
import { mergeHistory } from './burrow-history';

// Store authorized rows by UTC day. Reading an old page never requires decoding the whole archive.
const key = (scope:string, suffix:string) => kMomentsArchive.keyFor(scope+':'+suffix);
function read<T>(name:string, fallback:T):T {
  const value=storage.getString(name);
  return value ? JSON.parse(value) as T : fallback;
}
export function archiveMoments(scope:string, rows:HistoryRow[]) {
  if(!rows.length)return;
  const groups=new Map<string,HistoryRow[]>();
  for(const row of rows){
    const day=row.created_at.slice(0,10);
    if('event_type' in row && row.event_type==='adventure_record_saved' && row.reference_id){
      const alias=key(scope,'recap:'+row.reference_id);
      const previous=read<{day:string;id:string}|null>(alias,null);
      if(previous&&previous.id!==row.id){
        if(row.id===row.reference_id)continue; // The canonical event already superseded the local receipt.
        const old=key(scope,previous.day);
        storage.set(old,JSON.stringify(read<HistoryRow[]>(old,[]).filter(r=>r.id!==previous.id)));
      }
      storage.set(alias,JSON.stringify({day,id:row.id}));
    }
    if(!groups.has(day))groups.set(day,[]);
    groups.get(day)!.push(row);
  }
  const days=read<string[]>(key(scope,'days'),[]);
  for(const [day,incoming] of groups){
    const name=key(scope,day);
    const merged=mergeHistory(read<HistoryRow[]>(name,[]),incoming);
    storage.set(name,JSON.stringify(merged));
    if(!days.includes(day))days.push(day);
  }
  storage.set(key(scope,'days'),JSON.stringify(days.sort().reverse()));
}
export function archivedMoments(scope:string, timezone:string, cursor:HistoryCursor=null):HistoryPage|null {
  const rows:HistoryRow[]=[];
  for(const day of read<string[]>(key(scope,'days'),[])){
    if(cursor&&day>cursor.at.slice(0,10))continue;
    for(const row of read<HistoryRow[]>(key(scope,day),[])){
      if(cursor&&(row.created_at>cursor.at||row.created_at===cursor.at&&row.id>=cursor.id))continue;
      rows.push({...row,localDate:burrowLocalDay(Date.parse(row.created_at),timezone)});
      if(rows.length>40)break;
    }
    if(rows.length>40)break;
  }
  if(!rows.length)return null;
  const hasMore=rows.length>40;
  if(hasMore)rows.pop();
  const last=rows[rows.length-1];
  return {rows,hasMore,next:hasMore?{at:last.created_at,id:last.id}:null,timezone};
}
