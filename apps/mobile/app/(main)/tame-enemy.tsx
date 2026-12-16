import { useLocalSearchParams } from 'expo-router';
import { ReleaseRoomScreen } from '@/components/burrow/release-room-screen';
import { TameTogetherScreen } from '@/components/burrow/tame-together-screen';

export default function TameEnemyScreen() {
  const p = useLocalSearchParams<{
    monsterId?: string;
    friendVisitId?: string;
    friendAdventureId?: string;
    pairVersion?: string;
    sessionId?: string;
  }>();
  // Preserve the original completion protocol for historical friend snapshots.
  if (p.monsterId && (p.friendVisitId || p.friendAdventureId)) return <ReleaseRoomScreen />;
  return <TameTogetherScreen pair={p.pairVersion} requested={p.sessionId} />;
}
