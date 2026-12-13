const STORE_URLS = {
  ios: 'https://apps.apple.com/app/id6763723281',
  android: 'https://play.google.com/store/apps/details?id=com.burrow.app',
};

function parseVersion(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value.trim());
  if (!match) return null;
  const parts = match.slice(1).map(Number);
  return parts.every(Number.isSafeInteger) ? parts : null;
}

function compareVersion(current, threshold) {
  if (!current || !threshold) return null;
  for (let index = 0; index < 3; index++) {
    if (current[index] !== threshold[index]) return Math.sign(current[index] - threshold[index]);
  }
  return 0;
}

function resolveAnnouncement(row, platform, currentVersion) {
  const { targeting, ...notice } = row;
  if (targeting == null) return notice;
  if (targeting.mode === 'optional_update') {
    if (!platform || compareVersion(currentVersion, parseVersion(targeting.targetVersions?.[platform])) !== -1) return null;
    return { ...notice, type: 'update', button_text: 'Update now', action_url: STORE_URLS[platform] };
  }
  if (targeting.mode !== 'announcement') return null;
  if (targeting.platform !== 'all' && (!platform || targeting.platform !== platform)) return null;
  if (targeting.version) {
    const comparison = compareVersion(currentVersion, parseVersion(targeting.version.value));
    if (comparison === null) return null;
    const eligible = {
      lt: comparison < 0,
      lte: comparison <= 0,
      gt: comparison > 0,
      gte: comparison >= 0,
    };
    if (!Object.hasOwn(eligible, targeting.version.operator) || !eligible[targeting.version.operator]) return null;
  }
  const { urls } = targeting;
  if (!platform && (urls?.ios || urls?.android)) return null;
  return { ...notice, action_url: urls?.[platform] || notice.action_url };
}

/** Read-only launch projection. No client tier, read acknowledgement or CDN
 * cache can grant announcement eligibility. Old and new routes share this. */
export async function readUnreadAnnouncement(supabase, userId, hasPlus, { closedIds = [], platform, version } = {}) {
  const now = new Date().toISOString();
  const { data, error } = await supabase.from('app_announcements').select('*')
    .eq('is_active', true).not('image_url', 'is', null).lte('start_at', now)
    .order('priority', { ascending: false }).order('created_at', { ascending: false });
  if (error) throw error;
  const closed = new Set(closedIds);
  const currentVersion = parseVersion(version);
  const device = typeof platform === 'string' && Object.hasOwn(STORE_URLS, platform) ? platform : null;
  const candidates = (data || [])
    .filter(row => (!row.end_at || new Date(row.end_at) >= new Date(now)) && !closed.has(row.id))
    .map(row => resolveAnnouncement(row, device, currentVersion))
    .filter(Boolean);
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
