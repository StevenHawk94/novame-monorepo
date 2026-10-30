/** Phone zone is a scheduling preference, NEVER a device timestamp or actor. */
export function canonicalDeviceTimezone(value) {
  if (typeof value !== 'string' || value.length > 100 || !value.trim()) return null
  try { return new Intl.DateTimeFormat('en-US', {timeZone:value}).resolvedOptions().timeZone } catch { return null }
}
export async function syncDeviceEconomicCalendar(db, userId, value) {
  const timezone=canonicalDeviceTimezone(value)
  if (!timezone) throw new Error('invalid_timezone')
  const {data,error}=await db.rpc('sync_device_economic_calendar_v2',{p_user:userId,p_timezone:timezone})
  if (error) throw error
  if(data?.version!==2 || !/^\d{4}-\d{2}-\d{2}$/.test(data?.localDate||'')) throw new Error('economic_calendar_unavailable')
  return data
}
