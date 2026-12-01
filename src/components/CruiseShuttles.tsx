import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Card, T } from '@/components/ui';
import { supabase } from '@/lib/supabase';

type Slot = {
  id: string; service_date: string; direction: 'outbound' | 'return'; departure: string;
  origin: string; destination: string; capacity: number | null; booked: number; mine: boolean;
};
type ManifestRow = { slot_id: string; passenger: string };

export function CruiseShuttles({ edition, fr, manager, offline, accent }: {
  edition: string; fr: boolean; manager: boolean; offline: boolean; accent: string;
}) {
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [passengers, setPassengers] = useState<ManifestRow[]>([]);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [showManifest, setShowManifest] = useState(false);
  const request = useRef(0);
  const inFlight = useRef(false);
  const t = (f: string, e: string) => fr ? f : e;

  const refresh = useCallback(async () => {
    const id = ++request.current;
    const [{ data, error }, manifest] = await Promise.all([
      supabase.rpc('cruise_shuttle_slots', { p_edition: edition }),
      manager && showManifest ? supabase.rpc('cruise_shuttle_manifest', { p_edition: edition }) : Promise.resolve(null),
    ]);
    if (id !== request.current) return;
    if (error || manifest?.error) { setFailed(true); return; }
    setFailed(false);
    setSlots((data ?? []) as Slot[]);
    setPassengers((manifest?.data ?? []) as ManifestRow[]);
  }, [edition, manager, showManifest]);

  useEffect(() => {
    if (!offline) {
      void refresh();
      const timer = setInterval(() => { if (!inFlight.current) void refresh(); }, 30000);
      return () => { request.current++; clearInterval(timer); };
    }
  }, [offline, refresh]);

  const clock = new Intl.DateTimeFormat(fr ? 'fr-FR' : 'en-GB', {
    timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  async function change(slot: Slot) {
    if (inFlight.current || offline) return;
    inFlight.current = true; setPending(true); setNotice('');
    try {
      const { data, error } = await supabase.rpc('cruise_set_shuttle', { p_slot: slot.id, p_book: !slot.mine });
      if (error) throw error;
      const time = clock.format(new Date(slot.departure));
      const messages: Record<string, string> = {
        booked: t('Place confirmée à ' + time + '.', 'Seat confirmed for ' + time + '.'),
        cancelled: t('Place annulée.', 'Seat cancelled.'),
        full: t('Ce départ est complet. Ton éventuelle autre réservation est conservée.', 'This departure is full. Any previous shuttle booking is kept.'),
        closed: t('Ce trajet ne peut plus être modifié.', 'This trip can no longer be changed.'),
      };
      setNotice(messages[String(data)] ?? t('Aucune modification enregistrée.', 'No changes were saved.'));
      await refresh();
    } catch { setNotice(t('Confirmation impossible. Actualise la liste pour vérifier ta réservation.', 'Could not confirm. Refresh the list to check your booking.')); }
    finally { inFlight.current = false; setPending(false); }
  }

  if (offline) return <Card style={{ marginBottom: 16 }}><T variant="h2" color={accent}>{t('Navettes', 'Shuttles')}</T><T>{t('Reconnecte-toi pour réserver ou modifier une place.', 'Reconnect to book or change a seat.')}</T></Card>;
  if (slots?.length === 0 && !failed) return null;
  function button(label: string, action: () => void, disabled = false) {
    return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} onPress={action} disabled={disabled}
      style={{ paddingVertical: 12, paddingHorizontal: 14, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: accent, alignSelf: 'flex-start', opacity: disabled ? 0.5 : 1, marginTop: 6 }}>
      <T color={accent} style={{ fontWeight: '700' }}>{label}</T>
    </Pressable>;
  }
  const dates = [...new Set((slots ?? []).map(slot => slot.service_date))];
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short' }).format(new Date());
  const activeDate = dates.includes(selectedDate) ? selectedDate : dates.find(date => date >= today) ?? dates.at(-1);
  return <Card style={{ marginBottom: 16, borderColor: accent }}>
    <T variant="h2" color={accent}>{t('🚌 Réserver ma navette', '🚌 Book my shuttle')}</T>
    <T style={{ marginTop: 8 }}>{t('Choisis une date, puis ton aller et ton retour. Un trajet dans chaque sens par jour et par personne. Heure de Rio.', 'Choose a date, then book your outbound and return trips. One trip each way per person per day. Rio local time.')}</T>
    {manager && button(showManifest ? t('Masquer les listes', 'Hide passenger lists') : t('Listes de départ · équipe', 'Passenger lists · team'), () => setShowManifest(v => !v), pending)}
    {button(t('Actualiser les places', 'Refresh availability'), () => void refresh(), pending)}
    {!!notice && <View accessibilityRole="alert" style={{ marginVertical: 10 }}><T color={accent}>{notice}</T></View>}
    {failed && <T style={{ marginVertical: 8 }}>{t('Impossible d’actualiser les places. Réessaie.', 'Could not refresh availability. Try again.')}</T>}
    {!slots && !failed && <ActivityIndicator color={accent} style={{ marginTop: 12 }} />}
    {dates.length > 1 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
      {dates.map(date => <Pressable key={date} accessibilityRole="button" accessibilityState={{ selected: date === activeDate }}
        onPress={() => { setSelectedDate(date); setNotice(''); }}
        style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderWidth: date === activeDate ? 2 : 1, borderColor: accent, borderRadius: 10 }}>
        <T color={accent} style={{ fontWeight: date === activeDate ? '800' : '400' }}>
          {new Intl.DateTimeFormat(fr ? 'fr-FR' : 'en-GB', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z'))}
        </T>
      </Pressable>)}
    </View>}
    {dates.filter(date => date === activeDate).map(date => <View key={date} style={{ marginTop: 18 }}>
      <T variant="h2">{new Intl.DateTimeFormat(fr ? 'fr-FR' : 'en-GB', { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z'))}</T>
      {(['outbound', 'return'] as const).map(direction => {
        const group = (slots ?? []).filter(s => s.service_date === date && s.direction === direction);
        const current = group.find(s => s.mine);
        const locked = !!current && Date.parse(current.departure) <= Date.now();
        if (!group.length) return null;
        return <View key={direction} style={{ gap: 8, marginTop: 12 }}>
          <T style={{ fontWeight: '700' }}>{direction === 'outbound' ? t('Aller', 'Outbound') : t('Retour', 'Return')} · {group[0].origin} → {group[0].destination}</T>
          {group.map(slot => {
            const time = clock.format(new Date(slot.departure));
            const closed = Date.parse(slot.departure) <= Date.now();
            const remaining = slot.capacity == null ? null : Math.max(0, slot.capacity - slot.booked);
            const list = passengers.filter(p => p.slot_id === slot.id);
            const label = slot.mine ? t('Annuler la place de ' + time, 'Cancel the ' + time + ' seat')
              : current ? t('Passer au départ de ' + time, 'Switch to ' + time) : t('Réserver à ' + time, 'Book ' + time);
            return <View key={slot.id} style={{ borderWidth: 1, borderColor: accent, borderRadius: 12, padding: 10 }}>
              <T style={{ fontWeight: '700' }}>{time} · {slot.mine ? t('✓ Ta place est confirmée', '✓ Your seat is confirmed') : closed ? t('Clos', 'Closed') : remaining === null ? t('Réservation ouverte', 'Booking open') : remaining ? t(remaining + ' place(s) libre(s)', remaining + ' seat(s) available') : t('Complet', 'Full')}</T>
              {manager && showManifest && <>
                <T>{slot.booked} {t('inscrit(s)', 'rider(s)')} · {Math.ceil(slot.booked / 4)} {t('véhicule(s) à prévoir', 'vehicle(s) needed')}</T>
                {!list.length && <T>{t('Aucun inscrit', 'No bookings')}</T>}
                {list.filter((_, i) => i % 4 === 0).map((_, i) =>
                  <T key={i}>{t('Groupe', 'Group')} {i + 1} · {list.slice(i * 4, i * 4 + 4).map(p => p.passenger).join(' · ')}</T>)}
              </>}
              {!closed && !locked && (slot.mine || remaining === null || remaining > 0) && button(label, () => void change(slot), pending || failed)}
            </View>;
          })}
        </View>;
      })}
    </View>)}
  </Card>;
}
