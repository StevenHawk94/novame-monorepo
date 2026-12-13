import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Pressable } from '@/components/ui/feedback-pressable';
import { PLUSHIE_SKIN_TONES } from '@/lib/plushie-appearance';

export function PlushieSkinTones({ tone, exposed, onChange, onClose }: {
  tone: number | null;
  exposed: boolean;
  onChange: (tone: number | null) => void;
  onClose: () => void;
}) {
  return <View style={styles.card}>
    <View style={styles.header}>
      <Text accessibilityRole="header" style={styles.title}>Skin tone</Text>
      {tone !== null && <Pressable accessibilityRole="button" accessibilityLabel="Restore original skin tone"
        onPress={() => onChange(null)} style={styles.action}>
        <Text style={styles.reset}>Reset</Text>
      </Pressable>}
      <Pressable accessibilityRole="button" accessibilityLabel="Close skin tone picker"
        onPress={onClose} style={styles.action}>
        <Feather name="x" size={20} color="#4C2B22" />
      </Pressable>
    </View>
    {!exposed&&<Text style={styles.note}>This outfit covers the plushie’s skin.</Text>}
    <ScrollView horizontal directionalLockEnabled contentContainerStyle={styles.swatches}>
      {PLUSHIE_SKIN_TONES.map((color, index) =>
        <Pressable key={color} accessibilityRole="button" accessibilityLabel={`Skin tone ${index + 1} of ${PLUSHIE_SKIN_TONES.length}`}
          accessibilityState={{ selected: tone === index }} testID={`gym-bro-tone-${index + 1}`}
          onPress={() => onChange(index)} style={styles.swatchTarget}>
          <View style={[styles.swatchBorder, tone === index && styles.selected]}>
            <View style={[styles.swatch, { backgroundColor: color }]}>
              {tone === index && <Feather name="check" color={index >= 5 ? '#FFF9EF' : '#402219'} size={14} />}
            </View>
          </View>
        </Pressable>)}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFAF2', borderRadius: 18, borderWidth: 1, borderColor: '#E9DED2', paddingBottom: 6 },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 14 },
  title: { flex: 1, fontSize: 16, fontWeight: '700', color: '#4C2B22' },
  note: { paddingHorizontal: 14, paddingBottom: 4, fontSize: 13, color: '#694733' },
  action: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  reset: { fontSize: 14, fontWeight: '600', color: '#694733' },
  swatches: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 8, paddingBottom: 4 },
  swatchTarget: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  swatchBorder: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: 'transparent', padding: 2 },
  selected: { borderColor: '#4C2B22' },
  swatch: { flex: 1, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: '#4C2B2240', alignItems: 'center', justifyContent: 'center' },
});
