import { DOODLE_LIVE_BATCH_LIMIT, type DoodleDelta, type DoodleFrame } from '@novame/domain';

const interval = 1_000;

export function createDoodleLiveBatcher(send: (frame: DoodleFrame) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let seq = 0;
  let deltas: DoodleDelta[] = [];

  function clear() {
    clearTimeout(timer);
    timer = undefined;
    deltas = [];
  }

  function flush() {
    const queued = deltas;
    clear();
    if (queued.length) send({ kind: 'batch', seq, deltas: queued });
  }

  return {
    clear,
    flush,
    append(frame: Extract<DoodleFrame, { kind: 'delta' }>) {
      if (deltas.length >= DOODLE_LIVE_BATCH_LIMIT) flush();
      seq = frame.seq;
      deltas.push(frame.delta);
      timer ??= setTimeout(flush, interval);
    },
  };
}
