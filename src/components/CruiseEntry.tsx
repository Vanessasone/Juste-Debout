import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';
import { T } from '@/components/ui';
import { Palette } from '@/constants/brand';
import { useColors } from '@/lib/theme';

export function CruiseEntry() {
  const router = useRouter();
  const c = useColors();
  return <Pressable accessibilityRole="button" accessibilityLabel="Juste Debout Cruise" onPress={() => router.push('/cruise')}
    style={{ marginVertical: 16, backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: 18, padding: 20, flexDirection: 'row', alignItems: 'center', gap: 16 }}>
    <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: Palette.primary, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="boat" size={28} color="#000" />
    </View>
    <View style={{ flex: 1 }}><T variant="h2">Juste Debout Cruise</T><T color={c.textDim} style={{ marginTop: 4 }}>L’espace des cruisers · Your Cruise space</T></View>
    <Ionicons name="chevron-forward" size={20} color={c.textDim} />
  </Pressable>;
}
