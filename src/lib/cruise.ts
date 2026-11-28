import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/lib/supabase';

export type CruiseEdition = {
  id: string; title: string; ship: string; starts_on: string; ends_on: string;
  timezone: string; introduction: string; introduction_en: string; published: boolean;
};
export type CruiseSegment = 'land' | 'sea' | 'both';
export type CruiseRole = 'traveler' | 'guest' | 'artist' | 'staff' | 'companion';
export type CruiseKind = 'journey' | 'schedule' | 'practical' | 'announcement';
export type CruiseContent = {
  id: string; edition_id: string; kind: CruiseKind; segment: CruiseSegment; title: string; body: string; title_en: string; body_en: string;
  starts_at: string | null; ends_at: string | null; location: string;
  pinned: boolean; published: boolean; updated_at: string;
};
export type CruiseMembership = {
  id: string; edition_id: string; email: string; display_name: string;
  user_id: string | null; segment: CruiseSegment | null; participant_role: CruiseRole; status: 'confirmed' | 'cancelled';
};
export type CruiseSnapshot = { editions: CruiseEdition[]; content: CruiseContent[]; segments?: Record<string, CruiseSegment>; savedAt: string };
const cacheKey = (userId: string) => `jd_cruise_offline_v2:${userId}`;
const preferenceKey = (userId: string, editionId: string) => `jd_cruise_choices_v1:${userId}:${editionId}`;

export async function getCruise(): Promise<CruiseSnapshot> {
  const [editions, content, segments] = await Promise.all([
    supabase.from('cruise_editions').select('*').order('starts_on', { ascending: false }),
    supabase.from('cruise_content').select('*').order('pinned', { ascending: false }).order('starts_at', { ascending: true, nullsFirst: false }).order('updated_at', { ascending: false }),
    supabase.rpc('cruise_my_segments'),
  ]);
  if (editions.error) throw editions.error;
  if (content.error) throw content.error;
  if (segments.error) throw segments.error;
  const access: Record<string, CruiseSegment> = {};
  for (const entry of (segments.data ?? []) as {edition_id: string; segment: CruiseSegment}[]) {
    const previous = access[entry.edition_id];
    access[entry.edition_id] = previous && previous !== entry.segment ? 'both' : entry.segment;
  }
  return { segments: access, editions: editions.data ?? [], content: content.data ?? [], savedAt: new Date().toISOString() };
}
export async function isCruiseManager(): Promise<boolean> {
  const { data, error } = await supabase.rpc('cruise_is_manager');
  if (error) throw error;
  return data === true;
}
export async function saveCruiseOffline(userId: string, snapshot: CruiseSnapshot) {
  // Published, non-personal information only. Never cache manager drafts or passenger lists.
  const editions = snapshot.editions.filter(e => e.published);
  await AsyncStorage.setItem(cacheKey(userId), JSON.stringify({ ...snapshot, editions,
    content: snapshot.content.filter(c => c.published && editions.some(e => e.id === c.edition_id)),
  }));
}
export async function getOfflineCruise(userId: string): Promise<CruiseSnapshot | null> {
  const raw = await AsyncStorage.getItem(cacheKey(userId));
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as CruiseSnapshot;
    // A downloaded travel pack lasts 14 days; reconnect before the next trip.
    const age = Date.now() - Date.parse(data.savedAt);
    return age >= 0 && age < 14 * 86400000 && Array.isArray(data.editions) && Array.isArray(data.content) ? data : null;
  } catch { return null; }
}
export const clearOfflineCruise = (userId: string) => AsyncStorage.removeItem(cacheKey(userId));
export function isCruiseNetworkError(error: unknown) {
  return /failed to fetch|network request failed|networkerror|load failed|fetch failed/i.test(String((error as { message?: string })?.message ?? error));
}
export async function getCruiseChoices(userId: string, editionId: string): Promise<{ favorites: string[]; checklist: string[] }> {
  const raw = await AsyncStorage.getItem(preferenceKey(userId, editionId));
  try {
    const data = raw ? JSON.parse(raw) : {};
    return { favorites: Array.isArray(data.favorites) ? data.favorites : [], checklist: Array.isArray(data.checklist) ? data.checklist : [] };
  } catch { return { favorites: [], checklist: [] }; }
}
export async function saveCruiseChoices(userId: string, editionId: string, value: { favorites: string[]; checklist: string[] }) {
  await AsyncStorage.setItem(preferenceKey(userId, editionId), JSON.stringify(value));
}
export function cruiseDate(value: string, timezone: string, lang: string, withTime = true) {
  return new Intl.DateTimeFormat(lang, { timeZone: timezone, day: 'numeric', month: 'short',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } as const : { year: 'numeric' } as const),
  }).format(new Date(withTime ? value : `${value}T12:00:00Z`));
}
