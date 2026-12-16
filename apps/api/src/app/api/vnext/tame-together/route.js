import { after, NextResponse } from 'next/server';
import { appMajorUpdateServiceClient, authenticatedUserId, majorUpdateEnabled } from '@/lib/app-major-update';
import { drainPushNotificationOutbox } from '@/lib/push-notifications';

export const runtime = 'nodejs';
const uuid = (v) => typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const reply = (body, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const positive = (v) => Number.isInteger(v) && v > 0 && v < 2147483647;
async function requestData(request) {
  const reader = request.body.getReader(),
    decoder = new TextDecoder();
  let bytes = 0,
    body = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 4096) {
      await reader.cancel();
      throw Error();
    }
    body += decoder.decode(value, { stream: true });
  }
  const { pair: p, op, ...j } = JSON.parse(body + decoder.decode());
  if (typeof p !== 'string' || !/^[0-9a-f]{32}$/.test(p)) throw Error();
  if (op === 'sync') {
    if (!Array.isArray(j.saved) || j.saved.length > 50 || !j.saved.every(uuid) || typeof j.backup !== 'boolean')
      throw Error();
    if (j.weakened !== undefined && (j.weakened !== true || !j.current)) throw Error();
    if (j.current !== undefined && (!uuid(j.current) || !positive(j.rev))) throw Error();
  } else {
    if (!['start', 'comfort', 'chat', 'more', 'resolve', 'seen'].includes(op) || !uuid(j.id)) throw Error();
    if (op === 'seen' ? !positive(j.rev) : !uuid(j.key)) throw Error();
    if (op === 'start' && typeof j.scene !== 'string') throw Error();
    if (['comfort', 'more'].includes(op) && !positive(j.round)) throw Error();
    if (op === 'chat' && j.round !== undefined && !positive(j.round)) throw Error();
    if (op === 'comfort' && j.hits !== 20) throw Error();
    if (
      ['comfort', 'chat'].includes(op) &&
      (typeof j.text !== 'string' || !j.text.trim() || j.text.length > 180 || j.text.includes('\0'))
    )
      throw Error();
  }
  return { p, op, j };
}
export async function POST(request) {
  try {
    const u = await authenticatedUserId(request);
    if (!u) return reply({ error: 'Unauthorized' }, 401);
    let input;
    try {
      input = await requestData(request);
    } catch {
      return reply({ error: 'invalid_request' }, 400);
    }
    const db = appMajorUpdateServiceClient();
    if (!(await majorUpdateEnabled(db))) return reply({ error: 'feature_disabled' }, 403);
    const { data, error } = await db.rpc('tame_together_v1', { u, ...input });
    if (error || !data) throw Error();
    if (data.error)
      return reply(
        data,
        data.error === 'invalid_request' ? 400 : data.error === 'economy_not_available' ? 403 : 409,
      );
    if (['start', 'chat', 'comfort', 'more'].includes(input.op) && !data.replay)
      after(async () => {
        try {
          await drainPushNotificationOutbox(db, 10, { newestFirst: true, eventTypes: ['tame_update'] });
        } catch {}
      });
    return reply(data);
  } catch {
    return reply({ error: 'tame_unavailable' }, 503);
  }
}
