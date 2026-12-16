export type Line = { key: string; byA: boolean; text: string; comfort: boolean };
export type TameSession = {
  id: string;
  scene: string;
  initiator: boolean;
  phase: 'waiting' | 'more' | 'chat' | 'done';
  rev: number;
  round: number;
  ended: string | null;
  unread: number;
  saved: boolean;
  joined?: boolean;
  weakened?: boolean;
  messages: Line[];
};
export type TameJob = { id: string; key: string } & (
  | { op: 'start'; scene: string }
  | { op: 'more'; round: number }
  | { op: 'resolve' }
  | { op: 'chat'; text: string; round?: number }
  | { op: 'comfort'; hits: 20; round: number; text: string }
  | { op: 'seen'; rev: number }
);
export type TameEntry = Pick<TameSession, 'id' | 'scene' | 'ended' | 'unread' | 'rev' | 'initiator'>;
export type TameState = {
  owner: string;
  pair: string;
  active: TameSession | null;
  history: TameEntry[];
  saved: string[];
  day: string;
  limit: number;
  used: number;
  jobs: TameJob[];
  hits: number;
  error?: string;
};
export function offering(s: TameSession) {
  return !s.initiator && s.phase === 'waiting';
}
export function project(s: TameSession | null, j: TameJob): TameSession | null {
  if (j.op === 'start')
    return (
      s ?? {
        id: j.id,
        scene: j.scene,
        initiator: true,
        phase: 'waiting',
        rev: 0,
        round: 1,
        unread: 0,
        ended: null,
        saved: false,
        messages: [],
      }
    );
  if (!s || s.id !== j.id || s.phase === 'done') return s;
  if (j.op === 'seen') return s.rev === j.rev ? { ...s, unread: 0 } : s;
  if (j.op === 'resolve') return s.initiator && s.messages.length ? { ...s, phase: 'done' } : s;
  if (j.op === 'more')
    return s.initiator && s.phase === 'chat' && s.round === j.round
      ? { ...s, phase: 'more', round: s.round + 1 }
      : s;
  // Jobs queued before the update can still carry a second comfort with its original key.
  if (
    j.op === 'comfort'
      ? s.initiator || (s.phase !== 'waiting' && s.phase !== 'more') || s.round !== j.round
      : !s.messages.length
  )
    return s;
  const answered = !s.initiator && s.phase === 'more' && j.round === s.round;
  if (s.messages.some((m) => m.key === j.key)) return s;
  return {
    ...s,
    phase: j.op === 'comfort' || answered ? 'chat' : s.phase,
    messages: [...s.messages, { byA: s.initiator, key: j.key, comfort: j.op === 'comfort', text: j.text }],
  };
}
// The shared attack layer already adds 24 points of tolerance on each edge.
// Keep the target stable during squash and rebound, independent of the phone width.
export function tameTarget(width: number, height: number) {
  const size = Math.min(width, height);
  if (!size) return null;
  const side = Math.max(1, size * 0.84 - 48);
  return { x: (width - side) / 2, y: (height - side) / 2, width: side, height: side };
}
// History is newest first. Store the choice in the start intent so that retries,
// the partner and the final screen always use the same scene.
export function nextScene(code: string, history: TameEntry[]) {
  const last = history.find((item) => item.initiator && item.scene.startsWith(code + '-'));
  const index = last ? Number(last.scene.slice(-2)) % 10 : 0;
  return code + '-' + String(index + 1).padStart(2, '0');
}

type Tone = 'Soft' | 'Playful' | 'Sincere';
export type TameCopy = Record<Tone, string[]> & { endings: Record<string, string> };

// One bag per tone for this visit. Skip suggestions B has already sent on
// re-entry. Keep the three independent, even when a bag wraps.
export function createReplyDeck(topic: TameCopy, messages: Line[]) {
  const sent = new Set(messages.filter((m) => !m.byA).map((m) => m.text));
  const bags = (['Soft', 'Playful', 'Sincere'] as const).map((tone) => {
    const all = topic[tone];
    let pool = all.filter((text) => !sent.has(text));
    let last = messages
      .slice()
      .reverse()
      .find((m) => !m.byA && all.includes(m.text))?.text;
    return () => {
      if (!pool.length) {
        pool = all.slice();
        // Put the previous choice at the end and exclude it from the first draw.
        const previous = last ? pool.indexOf(last) : -1;
        if (previous >= 0) pool.push(...pool.splice(previous, 1));
      }
      const limit = pool.length - (pool[pool.length - 1] === last && pool.length > 1 ? 1 : 0);
      const [picked] = pool.splice(Math.floor(Math.random() * limit), 1);
      last = picked;
      return picked;
    };
  });
  return () => bags.map((draw) => draw());
}

export function endingMessage(session: TameSession, partner: string, topic: TameCopy) {
  return session.initiator
    ? topic.endings[session.scene]
    : partner + ' feels better right now with your love.';
}
