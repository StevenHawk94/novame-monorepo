import { archiveMoments, archivedMoments } from './moments-archive';
import { momentsScope, createMomentsCache } from './moments-cache-state';
import { fetchBurrowHistory } from './burrow-history';
import { getBurrowSnapshot } from './burrow-store';
import { sessionEpoch, sessionUserId, subscribeSessionIdentity } from './session-lifecycle';
import { afterUiSettles } from './ui-idle';
import {readNotificationContent,readHistoryDisplayContent,saveNotificationContent} from './notification-content-cache';
import {notificationScope} from './notification-content-version';
import type {HistoryPage} from './burrow-history';

const prepared = createMomentsCache({
  epoch: sessionEpoch,
  valid: data => {
    const latest = getBurrowSnapshot().data;
    return data.profile.id === sessionUserId() && latest?.profile.id === data.profile.id
      && latest.partner?.id === data.partner?.id && latest.pairVersion === data.pairVersion
      && (!data.partner || (data.pairAccessVerified === true && latest.pairAccessVerified === true));
  },
  fetch: (partner, cursor) => fetchBurrowHistory('moments', partner, cursor, ''),
  defer: () => new Promise(resolve => afterUiSettles(resolve, { requireForeground: false })),
  archive:(data,rows)=>archiveMoments(momentsScope(data),rows),
  archived:(data,cursor)=>archivedMoments(momentsScope(data),data.profile.timezone_name??'UTC',cursor),
  restore:(data,version)=>{
    const page=readNotificationContent<HistoryPage>(notificationScope(data),'moments',version,!data.partner||data.pairAccessVerified===true);
    return page&&Array.isArray(page.rows)&&page.rows.length<=80&&page.rows.every(row=>typeof row.id==='string'&&typeof row.created_at==='string')?page:null;
  },
  restoreDisplay:data=>{
    const page=readHistoryDisplayContent<HistoryPage>(notificationScope(data),'moments',!data.partner||data.pairAccessVerified===true);
    return page&&Array.isArray(page.rows)&&page.rows.length<=80&&page.rows.every(row=>typeof row.id==='string'&&typeof row.created_at==='string')?page:null;
  },
  save:(data,version,page)=>{if(page.rows.length<=80)saveNotificationContent(notificationScope(data),'moments',version,page);},
});
export const momentsCache = {
  ...prepared,
  localDisplay(data:Parameters<typeof momentsScope>[0],cursor:import('./burrow-history').HistoryCursor=null){
    const latest=getBurrowSnapshot();
    if(latest.pairInvalidated||sessionUserId()!==data.profile.id||!latest.data||momentsScope(latest.data)!==momentsScope(data))return null;
    return archivedMoments(momentsScope(data),data.profile.timezone_name??'UTC',cursor);
  },
};
subscribeSessionIdentity(() => momentsCache.reset());
