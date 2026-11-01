/** Read-only launch projection. No client tier, read acknowledgement or CDN
 * cache can grant announcement eligibility. Old and new routes share this. */
export async function readUnreadAnnouncement(supabase, userId, hasPlus, closedIds = []) {
  const now = new Date().toISOString();
  const { data, error } = await supabase.from('app_announcements').select('*')
    .eq('is_active', true).not('image_url', 'is', null).lte('start_at', now)
    .order('priority', { ascending: false }).order('created_at', { ascending: false });
  if (error) throw error;
  const closed = new Set(closedIds);
  const candidates = (data || []).filter(row => (!row.end_at || new Date(row.end_at) >= new Date(now)) && !closed.has(row.id));
  // Empty is the common launch: no entitlement RPC or read-history query.
  if (!candidates.length) return null;
  const tierNeeded = candidates.some(row => row.target_users === 'free' || row.target_users === 'paid');
  const plus = tierNeeded ? await hasPlus(supabase, userId) : false;
  const targeted = candidates.filter(row => row.target_users === 'all' || row.target_users === 'free' && !plus || row.target_users === 'paid' && plus);
  if (!targeted.length) return null;
  const result = await supabase.from('user_read_announcements').select('announcement_id').eq('user_id', userId);
  if (result.error) throw result.error; // Unknown read state is NOT unread.
  const read = new Set((result.data || []).map(row => row.announcement_id));
  return targeted.find(row => !read.has(row.id)) || null;
}

export function requiresLaunchUpdate(row, version, platform) {
  if (!row || !['ios', 'android'].includes(platform) || !['all', platform].includes((row.platform || 'all').toLowerCase())) return false;
  const parse = value => {
    if (typeof value !== 'string') return null;
    const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value.trim().split(/[-+]/)[0]);
    if (!match) return null;
    const parts = match.slice(1).map(Number);
    return parts.every(part => Number.isFinite(part) && Number.isInteger(part) && part >= 0) ? parts : null;
  };
  const current = parse(version), minimum = parse(row.min_version);
  if (!current || !minimum) return false;
  for (let index = 0; index < 3; index++) {
    if (current[index] !== minimum[index]) return current[index] < minimum[index];
  }
  return false;
}
