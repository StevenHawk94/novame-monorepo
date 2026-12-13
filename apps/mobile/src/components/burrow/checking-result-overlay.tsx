import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

// Mounted only while the final choice is saved and the partner has finished.
export function CheckingResultOverlay() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 300);
    return () => clearTimeout(timer);
  }, []);
  if (!visible) return null;
  return <View pointerEvents="none" style={styles.overlay}>
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Checking the result"
      accessibilityLiveRegion="polite" style={styles.badge}>
      <ActivityIndicator color="#FFF9EF"/>
      <Text style={styles.label}>Checking the result</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  badge: { alignItems: 'center', backgroundColor: '#4A291B', borderRadius: 16,
    gap: 8, paddingHorizontal: 20, paddingVertical: 14, maxWidth: '90%' },
  label: { color: '#FFF9EF', fontSize: 16, fontWeight: '600', textAlign: 'center' },
});
