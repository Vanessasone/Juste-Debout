import { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Card, PageHeader, Screen, T } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useColors } from '@/lib/theme';

const fields = ['first_name', 'last_name', 'email', 'alias', 'instagram'] as const;
type Field = (typeof fields)[number];
type Dancer = Record<Field, string>;
type Step = { id: string; label: string; disciplines: string[]; junior_age_on: string | null };
const blank = (): Dancer => ({ first_name: '', last_name: '', email: '', alias: '', instagram: '' });
const labels = { first_name: 'Prénom', last_name: 'Nom', email: 'Adresse e-mail', alias: 'Blaze / pseudo', instagram: 'Instagram (@pseudo)' };

export default function DancerPreentry() {
  const c = useColors();
  const [steps, setSteps] = useState<Step[]>([]);
  const [stepId, setStepId] = useState('');
  const [category, setCategory] = useState('');
  const [dancers, setDancers] = useState([blank(), blank()]);
  const [birth, setBirth] = useState('');
  const [noInstagram, setNoInstagram] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [done, setDone] = useState(false);
  const step = steps.find(s => s.id === stepId);
  const junior = category === 'Junior Dance Tour';
  const visible = dancers.slice(0, junior ? 1 : 2);
  const ready = !!step && !!category && visible.every(d => fields.every(f =>
    f === 'instagram' && junior && noInstagram || !!d[f].trim()
  )) && (!junior || /^\d{4}-\d{2}-\d{2}$/.test(birth));
  useEffect(() => { void (async () => {
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { setMessage('Connecte-toi pour accéder à la préinscription.'); return; }
      const { data, error } = await supabase.from('dancer_preentry_steps').select('id,label,disciplines,junior_age_on');
      if (error) throw error;
      setSteps(data ?? []);
    } catch { setMessage('Impossible de charger les étapes. Réessaie dans un instant.'); }
    finally { setLoading(false); }
  })(); }, []);

  async function submit() {
    if (!ready || busy) return;
    setBusy(true); setMessage('');
    try {
      const { error } = await supabase.rpc('submit_dancer_preentry', {
        p_step: stepId, p_category: category, p_birth: junior ? birth : null,
        p_dancers: visible.map(d => ({ ...d, instagram: junior && noInstagram ? 'none' : d.instagram })),
      });
      if (error) {
        setMessage(error.code === '23505' ? 'Une préinscription existe déjà pour cette catégorie et cette étape.'
          : error.message === 'junior_age_ineligible' ? 'Date de naissance hors de la tranche d’âge du Junior Dance Tour.'
          : error.message === 'registration_closed' ? 'Cette préinscription est fermée.'
          : 'Vérifie les champs, les adresses e-mail et les pseudos Instagram, puis réessaie.');
        return;
      }
      setDone(true); setDancers([blank(), blank()]); setBirth('');
      setMessage('Préinscription enregistrée. Elle ne constitue pas une confirmation de participation.');
    } catch { setMessage('Envoi impossible. Réessaie dans un instant.'); }
    finally { setBusy(false); }
  }

  const button = (label: string, action: () => void, selected = false, disabled = false) => (
    <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected, disabled }} onPress={action}
      disabled={disabled} style={{ padding: 12, borderWidth: 1, borderRadius: 10, marginVertical: 4, borderColor: selected ? c.accent : c.border }}>
      <T color={selected ? c.accent : c.text}>{label}</T>
    </Pressable>
  );
  return <Screen>
    <PageHeader title="Préinscription danseurs" subtitle="Juste Debout" />
    {loading && <T>Chargement…</T>}
    {!!message && <View accessibilityLiveRegion="polite"><T>{message}</T></View>}
    {!loading && !message && !steps.length && <T>Aucune étape n’est ouverte pour le moment.</T>}
    {!done && !!steps.length && <>
      <T variant="h2">Choisis ton étape</T>
      {steps.map(s => button(s.label, () => { setStepId(s.id); setCategory(''); setMessage(''); }, stepId === s.id))}
      {step && <><T variant="h2">Choisis ta catégorie</T>
        {step.disciplines.map(d => button(d, () => { setCategory(d); setMessage(''); }, category === d))}
      </>}
      {!!category && <>
        <T>{junior ? 'Solo · 1 contre 1 · tous styles. Pour un enfant, le parent ou responsable renseigne son e-mail de contact.' : 'Duo · 2 contre 2. Tous les champs des deux danseurs sont obligatoires.'}</T>
        {visible.map((d, i) => <Card key={i} style={{ marginVertical: 8 }}>
          <T variant="h2">{junior ? 'Jeune danseur ou danseuse' : 'Danseur ' + (i + 1)}</T>
          {fields.filter(f => !(junior && noInstagram && f === 'instagram')).map(f => <View key={f} style={{ marginTop: 8 }}>
            <T>{junior && f === 'email' ? 'E-mail du parent ou responsable' : labels[f]}</T>
            <TextInput accessibilityLabel={labels[f]} value={d[f]} maxLength={254}
              autoCapitalize={f === 'email' || f === 'instagram' ? 'none' : 'words'}
              keyboardType={f === 'email' ? 'email-address' : 'default'}
              style={{ color: c.text, padding: 10, borderWidth: 1, borderColor: c.border, borderRadius: 8 }}
              onChangeText={value => setDancers(prev => prev.map((p, j) => i === j ? { ...p, [f]: value } : p))} />
          </View>)}
          {junior && <>
            {button('Pas de compte Instagram', () => setNoInstagram(v => !v), noInstagram)}
            <T>Date de naissance (AAAA-MM-JJ)</T>
            <TextInput accessibilityLabel="Date de naissance (AAAA-MM-JJ)" value={birth} maxLength={10} onChangeText={setBirth}
              style={{ color: c.text, padding: 10, borderWidth: 1, borderColor: c.border, borderRadius: 8 }} />
            <T>6 à 14 ans inclus au {step?.junior_age_on?.split('-').reverse().join('/')}.</T>
          </>}
        </Card>)}
        {button(busy ? 'Envoi…' : 'Envoyer la préinscription', () => void submit(), false, !ready || busy)}
      </>}
    </>}
  </Screen>;
}
