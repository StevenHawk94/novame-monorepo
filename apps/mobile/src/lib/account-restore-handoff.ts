import { sessionEpoch, sessionUserId } from './session-lifecycle';

type RestoreHandoff = {
  origin: string;
  originEpoch: number;
  arrival?: { userId: string; epoch: number; navigate: () => void };
};

let pending: RestoreHandoff | undefined;

/** Arm only for the authenticated request that follows explicit confirmation. */
export function beginAccountRestore(origin: string, originEpoch: number) {
  if (pending || sessionUserId() !== origin || sessionEpoch() !== originEpoch) return null;
  const handoff: RestoreHandoff = { origin, originEpoch };
  pending = handoff;
  const hasArrived = (userId = sessionUserId()) => Boolean(
    handoff.arrival && handoff.arrival.userId === userId &&
    sessionUserId() === userId && handoff.arrival.epoch === sessionEpoch(),
  );
  return {
    hasArrived,
    release() {
      if (pending !== handoff) return;
      pending = undefined;
      if (hasArrived()) handoff.arrival?.navigate();
    },
  };
}

/** The root still performs its full identity reset before handing off navigation. */
export function deferAccountRestoreNavigation(
  previousUserId: string | null | undefined,
  nextUserId: string,
  navigate: () => void,
): boolean {
  if (!pending || pending.arrival || pending.origin !== previousUserId ||
    pending.originEpoch + 1 !== sessionEpoch() || nextUserId === previousUserId) return false;
  pending.arrival = { userId: nextUserId, epoch: sessionEpoch(), navigate };
  return true;
}
