import type { MajorUpdateBootstrap } from './app-major-update-api';

type Events = NonNullable<MajorUpdateBootstrap['limitedShopEvents']>;
export function limitedShopClock(events:Events|undefined, now:number) {
  const event=events?.find(row=>Date.parse(row.startsAt)<=now && now<Date.parse(row.endsAt));
  const boundaries=(events??[]).flatMap(row=>[Date.parse(row.startsAt),Date.parse(row.endsAt)]).filter(time=>time>now);
  const remaining=event?Date.parse(event.endsAt)-now:0;
  const minutes=Math.ceil(remaining/60000), hours=Math.floor(minutes/60);
  const countdown=hours>=24 ? Math.floor(hours/24)+'d '+hours%24+'h' : hours ? hours+'h '+minutes%60+'m' : minutes+'m';
  const delay=boundaries.length?Math.min(...boundaries.map(time=>time-now),event?(remaining%60000||60000):Infinity,2147483647):null;
  return {event,countdown,delay};
}
