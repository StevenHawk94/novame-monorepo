const { load, clock } = require('./lifecycle-test-utils.cjs');
const model = load('apps/mobile/src/lib/tame-model.ts');
const pair = 'a'.repeat(32);
class ApiError extends Error {
  constructor(error) {
    super(error);
    this.body = { error };
    this.status = 409;
  }
}
function device(request, disk = new Map(), owner = 'A', pairVersion = pair) {
  const time = clock(),
    calls = [];
  let verified = true,
    reset,
    fail = false;
  const snapshot = () => ({
    data: { profile: { id: owner }, partner: { id: 'B' }, pairAccessVerified: verified, pairVersion },
  });
  const api = load(
    'apps/mobile/src/lib/tame-together.ts',
    {
      './tame-model': model,
      react: { useSyncExternalStore: (_, read) => read() },
      'react-native': { AppState: { currentState: 'active' } },
      'expo-crypto': { randomUUID: require('node:crypto').randomUUID },
      '@novame/api-client': { ApiError },
      '@/shared/storage': { kTameTogether: { keyFor: (k) => 't:' + k } },
      './storage': {
        storage: {
          getString: (k) => disk.get(k),
          set: (k, v) => {
            if (fail) throw Error('disk');
            disk.set(k, v);
          },
        },
      },
      './api': {
        apiClient: {
          post: (_, body) => {
            calls.push(JSON.parse(JSON.stringify(body)));
            return request(body);
          },
        },
      },
      './burrow-store': {
        getBurrowSnapshot: snapshot,
        useBurrowSelector: (fn) => fn(snapshot()),
        refreshBurrow: async () => {},
      },
      './session-lifecycle': {
        sessionEpoch: () => 1,
        sessionUserId: () => owner,
        subscribeSessionIdentity: (fn) => (reset = fn),
      },
    },
    time.globals,
  );
  return {
    ...api,
    calls,
    disk,
    fail: (v) => (fail = v),
    invalidate: () => (verified = false),
    logout: () => {
      owner = 'C';
      reset();
    },
  };
}

module.exports = { device, ApiError };
