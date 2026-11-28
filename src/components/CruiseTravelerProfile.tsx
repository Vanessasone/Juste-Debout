import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Card, T } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useColors } from '@/lib/theme';

const fields = {
  first_name: ['Prénom', 'First name'], last_name: ['Nom', 'Last name'],
  birth_date: ['Date de naissance', 'Date of birth'], passport_number: ['Numéro de passeport', 'Passport number'],
  passport_expiry: ['Expiration du passeport', 'Passport expiry'], nationality: ['Nationalité', 'Nationality'],
  phone: ['Téléphone', 'Phone'], address: ['Adresse', 'Address'],
} as const;
type Profile = Record<keyof typeof fields, string | null> & {
  review_version: string; confirmed_at: string | null; correction_requested_at: string | null;
};

export function CruiseTravelerProfile({ edition, fr, sea }: { edition: string; fr: boolean; sea: boolean }) {
  const c = useColors();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const phrase = (f: string, e: string) => fr ? f : e;
  async function load() {
    const {data, error} = await supabase.rpc('cruise_my_traveler_profile', {edition});
    if (error) throw error;
    setProfile(data);
    if (!data) setMessage(phrase('Aucune fiche n’est encore reliée à ton compte.', 'No profile has been linked to your account yet.'));
  }
  async function act(accept?: boolean) {
    setBusy(true); setMessage('');
    try {
      if (accept !== undefined && profile) {
        const {data, error} = await supabase.rpc('cruise_review_traveler_profile', {edition, version: profile.review_version, accept});
        if (error || !data) throw error ?? new Error('outdated');
      }
      await load();
    } catch {
      setProfile(null);
      setMessage(phrase('Impossible de mettre à jour la fiche. Rouvre-la et réessaie.', 'Could not update the profile. Reopen it and try again.'));
    } finally { setBusy(false); }
  }
  const button = (label: string, onPress: () => void, disabled = false) =>
    <Pressable accessibilityRole="button" disabled={disabled || busy} onPress={onPress} style={{ paddingVertical: 12, opacity: disabled || busy ? 0.5 : 1 }}><T color={c.accent}>{label}</T></Pressable>;
  return <Card style={{ marginBottom: 16 }}>
    <T variant="h2">{phrase('Mes informations voyageur', 'My traveler details')}</T>
    {!profile ? button(phrase('Vérifier ma fiche privée', 'Review my private profile'), () => void act()) : <>
      {Object.entries(fields).map(([key, labels]) => <View key={key} style={{ marginTop: 10 }}>
        <T color={c.textDim}>{labels[fr ? 0 : 1]}</T>
        <T>{profile[key as keyof typeof fields] || '—'}</T>
      </View>)}
      <T style={{ marginTop: 14 }}>{profile.confirmed_at
        ? phrase('Informations confirmées pour ce voyage.', 'Details confirmed for this trip.')
        : profile.correction_requested_at
          ? phrase('Correction signalée à l’équipe.', 'Correction flagged for the team.')
          : phrase('Vérifie que ces informations correspondent à tes documents de voyage.', 'Check these details against your travel documents.')}</T>
      {!profile.confirmed_at && !profile.correction_requested_at && button(phrase('Je confirme mes informations', 'I confirm my details'), () => void act(true),
        !profile.first_name?.trim() || !profile.last_name?.trim() || !profile.birth_date || (sea && !profile.passport_number?.trim()))}
      {!profile.correction_requested_at && button(phrase('Signaler une erreur ou une information manquante', 'Flag an error or missing information'), () => void act(false))}
      {button(phrase('Masquer ma fiche', 'Hide my profile'), () => setProfile(null))}
    </>}
    {!!message && <View accessibilityRole="alert"><T>{message}</T></View>}
  </Card>;
}
