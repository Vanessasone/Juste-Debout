import { useState } from 'react';
import { Linking, Pressable, TextInput, View } from 'react-native';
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

export function CruiseTravelerProfile({ edition, fr }: { edition: string; fr: boolean }) {
  const c = useColors();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [draft, setDraft] = useState<Partial<Record<keyof typeof fields, string>> | null>(null);
  const [slots, setSlots] = useState<{id: string; email: string; status: string}[]>([]);
  const [complete, setComplete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const phrase = (f: string, e: string) => fr ? f : e;
  async function load() {
    const [{data, error}, companions, dossier] = await Promise.all([
      supabase.rpc('cruise_my_traveler_profile', {edition}),
      supabase.rpc('cruise_my_companion_slots', {edition}),
      supabase.rpc('cruise_my_dossier_complete', {edition}),
    ]);
    if (error || companions.error || dossier.error) throw error ?? companions.error ?? dossier.error;
    setSlots(companions.data ?? []);
    setComplete(dossier.data === true);
    setProfile(data);
    if (!data) setDraft({});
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
  async function save() {
    if (!draft) return;
    setBusy(true); setMessage('');
    try {
      const result = await supabase.rpc('cruise_save_my_traveler_profile', {edition, details: draft});
      if (result.error || !result.data) throw result.error ?? new Error('incomplete');
      setDraft(null); await load();
    } catch {
      setMessage(phrase('Vérifie le prénom, le nom, le passeport et les dates (AAAA-MM-JJ), puis réessaie.', 'Check your first and last names, passport and dates (YYYY-MM-DD), then try again.'));
    } finally { setBusy(false); }
  }
  async function invite(slot: typeof slots[number]) {
    setBusy(true); setMessage('');
    try {
      const r = await supabase.rpc('cruise_prepare_companion_invite', {slot: slot.id});
      if (r.error || !r.data) throw r.error ?? new Error('invite');
      const link = 'https://justedeboutapp.com/cruise';
      const body = phrase(
        `Rejoins Juste Debout Cruise : ${link}. Crée ton compte ou connecte-toi avec cette adresse, puis complète et valide ta fiche dans Mon voyage.`,
        `Join Juste Debout Cruise: ${link}. Create an account or sign in using this email, then complete and confirm your details under My trip.`,
      );
      await Linking.openURL(`mailto:${encodeURIComponent(slot.email)}?subject=${encodeURIComponent('Juste Debout Cruise · Invitation')}&body=${encodeURIComponent(body)}`);
      await load();
    } catch { setMessage(phrase('Impossible d’ouvrir la messagerie. Réessaie.', 'Could not open your email app. Please try again.')); }
    finally { setBusy(false); }
  }
  const button = (label: string, onPress: () => void, disabled = false) =>
    <Pressable accessibilityRole="button" disabled={disabled || busy} onPress={onPress} style={{ paddingVertical: 12, opacity: disabled || busy ? 0.5 : 1 }}><T color={c.accent}>{label}</T></Pressable>;
  return <Card style={{ marginBottom: 16 }}>
    <T variant="h2">{phrase('Mes informations voyageur', 'My traveler details')}</T>
    <T color={complete ? c.accent : c.textDim} style={{ marginTop: 8 }}>{complete
      ? phrase('Dossier complet', 'Dossier complete')
      : phrase('Étape obligatoire : complète et valide ta fiche. Pour un dossier à plusieurs, chaque accompagnant doit aussi valider la sienne.', 'Required: complete and confirm your details. For group bookings, each companion must confirm their own details.')}</T>
    {draft ? <>
      {Object.entries(fields).map(([raw, labels]) => {
        const key = raw as keyof typeof fields;
        const date = key === 'birth_date' || key === 'passport_expiry';
        const required = ['first_name', 'last_name', 'birth_date', 'passport_number'].includes(key);
        return <View key={key} style={{ marginTop: 10 }}>
          <T color={c.textDim}>{labels[fr ? 0 : 1]}{required ? ' *' : ''}</T>
          <TextInput accessibilityLabel={labels[fr ? 0 : 1]} autoCorrect={false} value={draft[key] ?? ''}
            placeholder={date ? phrase('AAAA-MM-JJ', 'YYYY-MM-DD') : undefined} placeholderTextColor={c.textDim}
            onChangeText={value => setDraft(current => current && ({ ...current, [key]: value }))}
            style={{ color: c.text, borderWidth: 1, borderColor: c.border, padding: 10, borderRadius: 8, fontSize: 16 }} />
        </View>;
      })}
      {button(phrase('Enregistrer puis vérifier', 'Save and review'), () => void save())}
      {button(phrase('Annuler', 'Cancel'), () => setDraft(null))}
    </> : !profile ? button(phrase('Vérifier ma fiche privée', 'Review my private profile'), () => void act()) : <>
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
        !profile.first_name?.trim() || !profile.last_name?.trim() || !profile.birth_date || !profile.passport_number?.trim())}
      {!profile.correction_requested_at && button(phrase('Signaler une erreur ou une information manquante', 'Flag an error or missing information'), () => void act(false))}
      {button(phrase('Compléter ou corriger ma fiche', 'Complete or edit my details'), () => setDraft(Object.fromEntries(
        Object.keys(fields).map(raw => [raw, profile[raw as keyof typeof fields] ?? '']),
      )))}
      {button(phrase('Masquer ma fiche', 'Hide my profile'), () => setProfile(null))}
    </>}
    {slots.length > 0 && <View style={{ marginTop: 12 }}>
      <T variant="h3">{phrase('Mes accompagnants', 'My companions')}</T>
      {slots.map(slot => <View key={slot.id} style={{ marginTop: 8 }}>
        <T>{slot.email} · {slot.status === 'confirmed' ? phrase('Fiche validée', 'Details confirmed') : phrase('En attente de validation', 'Awaiting confirmation')}</T>
        {slot.status !== 'confirmed' && button(phrase('Ouvrir l’e-mail d’invitation', 'Open invitation email'), () => void invite(slot))}
      </View>)}
    </View>}
    {!!message && <View accessibilityRole="alert"><T>{message}</T></View>}
  </Card>;
}
