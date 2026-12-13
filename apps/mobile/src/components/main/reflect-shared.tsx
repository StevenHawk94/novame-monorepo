/** Shared palette/back control still used by the current Tap Your Day flow. */
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { BurrowBackButton } from '@/components/burrow/burrow-back-button';
import { OffsetCard } from '@/components/ui/offset-card';
import { AndroidCompactText as Text } from '@/components/ui/android-compact-typography';
import { haptics } from '@/lib/haptics';

export const RC = {
  yellow: '#F9C939', yellowDrop: '#E8A33C', orange: '#F0885C', orangeDrop: '#D96B3F',
  ink: '#2B2B2B', cream: '#FFF6E8', scrim: 'rgba(0,0,0,0.5)',
};

export function ReflectStepButton({ label, onPress, disabled = false, busy = false }: {
  label: string; onPress: () => void; disabled?: boolean; busy?: boolean;
}) {
  return <OffsetCard color={RC.yellowDrop} offset={4} radius={24} accessibilityLabel={label}
    onPress={onPress} disabled={disabled} style={disabled && styles.disabled} cardStyle={styles.button}>
    {busy ? <ActivityIndicator color={RC.ink}/> : <Text style={styles.buttonLabel}>{label}</Text>}
  </OffsetCard>;
}

export function ReflectTopBar({ onBack }: { onBack: () => void }) {
  return <View style={styles.topBar}>
    <BurrowBackButton onPress={() => { void haptics.pageClose(); onBack(); }} />
  </View>;
}
const styles = StyleSheet.create({
  button: { backgroundColor: RC.yellow, alignItems: 'center', paddingVertical: 17 },
  buttonLabel: { fontSize: 19, fontFamily: 'Inter_800ExtraBold', color: '#5A4419' },
  disabled: { opacity: 0.55 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
});
