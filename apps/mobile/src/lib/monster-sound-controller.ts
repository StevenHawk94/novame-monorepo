export type MonsterAudioNative = {
  activate(token: string): void;
  prepare(uri: string, token: string): Promise<boolean>;
  hit(token: string): boolean;
  stop(token: string): void;
};

/** Page/identity lifetime stays in the existing hook. No hit-time Promise,
 * file work, mode changes or media-player fallback on an old binary. */
export function createMonsterSound(deps: {
  native: MonsterAudioNative | null;
  allowed(): boolean;
  mode(): Promise<unknown>;
  source(): Promise<string>;
  token(): string;
}) {
  let owner: object | undefined, token: string | undefined, ready = false;
  let pending: Promise<void> | undefined;
  const allowed = () => { try { return deps.allowed(); } catch { return false; } };
  function release(who: object) {
    if (owner !== who) return;
    const old = token;
    owner = undefined; token = undefined; ready = false; pending = undefined;
    if (old) try { deps.native?.stop(old); } catch { /* optional feedback */ }
  }
  function prepare(who: object): Promise<void> {
    if (!deps.native || !allowed()) return Promise.resolve();
    if (owner && owner !== who) release(owner);
    owner = who;
    if (pending) return pending;
    if (ready) return Promise.resolve();
    let captured: string;
    try { captured = deps.token(); } catch { release(who); return Promise.resolve(); }
    token = captured;
    const valid = () => owner === who && token === captured && allowed();
    const work = (async () => {
      try {
        const [uri] = await Promise.all([deps.source(), deps.mode()]);
        if (!valid()) return;
        // Synchronous activation precedes asynchronous preparation, so release
        // can revoke even a native prepare closure that has not started yet.
        deps.native!.activate(captured);
        const loaded = await deps.native!.prepare(uri, captured);
        if (valid()) ready = loaded;
      } catch { if (owner === who && token === captured) release(who); }
    })();
    pending = work;
    void work.finally(() => { if (pending === work) pending = undefined; });
    return work;
  }
  return { prepare, release, hit(who: object): boolean {
    if (owner !== who || !ready || !token || !allowed()) return false;
    try { return deps.native?.hit(token) ?? false; } catch { return false; }
  } };
}
