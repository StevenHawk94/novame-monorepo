export type SceneSound = 'heartbeat' | 'clink' | 'sparkle' | 'woodland' | 'digging';
export const SHORT_SCENE_SOUNDS: readonly SceneSound[] = ['heartbeat', 'clink', 'sparkle', 'woodland'];
type Player = { loop: boolean; volume: number; currentTime: number; isLoaded: boolean;
  play(): void; pause(): void; seekTo(time: number): Promise<unknown>; remove(): void };

/** Five bounded native players, no progress subscription, React updates or
 * JS loop timer. Missing one-shots are dropped, never queued to play late. */
export function createSceneSoundBank(deps: { mode(): Promise<unknown>; create(key: SceneSound): Player; allowed(): boolean; now?: () => number }) {
  const players = new Map<SceneSound, { player: Player; generation: number; owner?: object }>();
  let enabled = false, epoch = 0, mode: Promise<unknown> | undefined;
  let loopOwner: object | undefined;
  const now = deps.now ?? (() => typeof performance === 'undefined' ? Date.now() : performance.now());
  const allowed = () => enabled && deps.allowed();
  function dispose(key: SceneSound) {
    const entry = players.get(key); players.delete(key);
    if (!entry) return;
    entry.generation++;
    try { entry.player.pause(); } catch {}
    try { entry.player.remove(); } catch {}
  }
  async function prepare(key: SceneSound) {
    if (!allowed() || players.has(key) || key === 'digging' && !loopOwner) return;
    const request = epoch;
    try {
      mode ??= deps.mode().catch(error => { mode = undefined; throw error; });
      await mode;
      if (request !== epoch || !allowed() || players.has(key) || key === 'digging' && !loopOwner) return;
      const player = deps.create(key);
      player.loop = key === 'digging'; player.volume = key === 'digging' ? .4 : .7;
      players.set(key, { player, generation: 0 });
    } catch { /* Optional audio never changes navigation, completion or receipts. */ }
  }
  function play(key: SceneSound, owner: object): boolean {
    const entry = players.get(key);
    if (!allowed() || !entry) return false;
    try {
      if (!entry.player.isLoaded) return false;
      const generation = ++entry.generation;
      const requestedAt = now();
      entry.owner = owner;
      const start = () => {
        if (players.get(key) !== entry || generation !== entry.generation || !allowed()) return;
        if (key !== 'digging' && now() - requestedAt > 120) return;
        if (key === 'digging' && loopOwner !== owner) return;
        try { entry.player.play(); } catch {}
      };
      if (entry.player.currentTime > 0) {
        // A stopped/replaced owner invalidates an in-flight native rewind.
        void entry.player.seekTo(0).then(start).catch(() => {});
      } else start();
      return true;
    } catch { return false; }
  }
  async function resumeLoop(owner: object) {
    await prepare('digging');
    if (loopOwner !== owner || !allowed()) return;
    const entry = players.get('digging');
    if (!entry) return;
    // Native looping can start while its bundled source is still loading.
    entry.owner = owner;
    try { entry.player.play(); } catch {}
  }
  return {
    prepare,
    play,
    loop(owner: object) { if (loopOwner === owner) return; loopOwner = owner; void resumeLoop(owner); },
    stop(owner: object) {
      if (loopOwner === owner) { loopOwner = undefined; dispose('digging'); }
      for (const entry of players.values()) if (entry.owner === owner) {
        entry.generation++; entry.owner = undefined;
        try { entry.player.pause(); } catch {}
      }
    },
    enable(value: boolean) {
      if (enabled === value) return;
      enabled = value; epoch++; mode = undefined;
      if (!value) for (const key of [...players.keys()]) dispose(key);
      else if (loopOwner) void resumeLoop(loopOwner);
    },
    reset() {
      epoch++; loopOwner = undefined; mode = undefined;
      for (const key of [...players.keys()]) dispose(key);
    },
  };
}
