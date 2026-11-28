import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';
import { T } from '@/components/ui';

export function CruiseEntry() {
  const router = useRouter();
  return <Pressable accessibilityRole="button" accessibilityLabel="Juste Debout Cruise" onPress={() => router.push('/cruise')}
    style={{ marginVertical: 16, backgroundColor: '#28101F', borderColor: '#FF1F6E', borderWidth: 1, borderRadius: 18, padding: 20, flexDirection: 'row', alignItems: 'center', gap: 16 }}>
    <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: '#AAFF00', alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="boat" size={28} color="#000" />
    </View>
    <View style={{ flex: 1 }}><T variant="h2" color="#FFFFFF">Juste Debout Cruise III</T><T color="#FF8DB4" style={{ marginTop: 4 }}>BRASIL 2026 · Terre / Mer</T></View>
    <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
  </Pressable>;
}
