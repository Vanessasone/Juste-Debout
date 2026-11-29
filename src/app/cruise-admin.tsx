import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import { CruiseMediaTeam } from '@/components/CruiseMedia';
import { Card, PageHeader, Screen, T } from '@/components/ui';
import { Palette } from '@/constants/brand';
import { CruiseContent, CruiseEdition, CruiseKind, CruiseMembership, CruiseSegment, CruiseRole, cruiseDate, getCruise, isCruiseManager } from '@/lib/cruise';
import { supabase } from '@/lib/supabase';
import { useColors } from '@/lib/theme';

const LABELS: Record<CruiseKind, string> = { journey: 'Mon voyage', schedule: 'Programme', practical: 'Infos pratiques', announcement: 'Annonces' };
const SEGMENTS = { land: 'Terre', sea: 'Mer', both: 'Terre + Mer' };
const ROLES = { traveler: 'Client', guest: 'Invité', artist: 'Artiste', staff: 'Équipe', companion: 'Accompagnant' };
const blank = { segment: 'both' as CruiseSegment, title: '', title_en: '', body: '', body_en: '', starts_at: '', ends_at: '', location: '', kind: 'journey' as CruiseKind, published: false, pinned: false };

export default function CruiseAdmin() {
  const c = useColors();
  const router = useRouter();
  const scroll = useRef<ScrollView>(null);
  const [allowed, setAllowed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [editions, setEditions] = useState<CruiseEdition[]>([]);
  const [editionId, setEditionId] = useState('');
  const [editionDraft, setEditionDraft] = useState<CruiseEdition | null>(null);
  const [contents, setContents] = useState<CruiseContent[]>([]);
  const [companionHost, setCompanionHost] = useState<string | null>(null);
  const [companionEmail, setCompanionEmail] = useState('');
  const [reviews, setReviews] = useState<Record<string, string>>({});
  const [members, setMembers] = useState<CruiseMembership[]>([]);
  const [panel, setPanel] = useState<'content' | 'members' | 'edition' | 'media'>('content');
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState({ ...blank });
  const [memberSegment, setMemberSegment] = useState<CruiseSegment | null>(null);
  const [memberRole, setMemberRole] = useState<CruiseRole>('traveler');
  const [emails, setEmails] = useState('');
  const edition = editions.find(e => e.id === editionId);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const manager = await isCruiseManager(); setAllowed(manager);
      if (!manager) return;
      const [snapshot, membershipRows, reviewRows] = await Promise.all([getCruise(), supabase.from('cruise_memberships').select('*').order('created_at', { ascending: false }), supabase.rpc('cruise_traveler_review_status')]);
      if (membershipRows.error) throw membershipRows.error;
      if (reviewRows.error) throw reviewRows.error;
      setReviews(Object.fromEntries((reviewRows.data ?? []).map((row: { membership_id: string; review_status: string }) => [row.membership_id, row.review_status])));
      setEditions(snapshot.editions); setContents(snapshot.content); setMembers(membershipRows.data ?? []);
      setEditionId(previous => snapshot.editions.some(e => e.id === previous) ? previous : snapshot.editions[0]?.id ?? '');
    } catch { setMessage('Chargement impossible. Vérifiez votre connexion et réessayez.'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  async function run(task: () => Promise<void>, success: string) {
    setBusy(true); setMessage('');
    try { await task(); await load(); setMessage(success); }
    catch (error) { setMessage((error as { message?: string }).message || 'Enregistrement impossible. Réessayez.'); }
    finally { setBusy(false); }
  }
  function editContent(item: CruiseContent) {
    setEditing(item.id);
    setForm({ segment: item.segment, kind: item.kind, title: item.title, title_en: item.title_en, body: item.body, body_en: item.body_en, starts_at: item.starts_at ?? '', ends_at: item.ends_at ?? '', location: item.location, pinned: item.pinned, published: item.published });
    setMessage('Le contenu est ouvert dans le formulaire ci-dessus.');
    scroll.current?.scrollTo({ y: 0, animated: true });
  }
  async function saveContent() {
    if (!form.title.trim() || !edition) { setMessage('Indiquez un titre et sélectionnez une édition.'); return; }
    const validTimestamp = (value: string) => !value || (/T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value)));
    if (!validTimestamp(form.starts_at) || !validTimestamp(form.ends_at)) { setMessage('Chaque horaire doit inclure son fuseau. Exemple : 2026-12-06T14:00:00-03:00.'); return; }
    if (form.ends_at && (!form.starts_at || Date.parse(form.ends_at) < Date.parse(form.starts_at))) { setMessage('La fin doit être postérieure au début.'); return; }
    if (form.kind === 'schedule' && form.published && !form.starts_at) { setMessage('Ajoutez l’horaire de début avant de publier une activité.'); return; }
    await run(async () => {
      const payload = { ...form, title: form.title.trim(), edition_id: edition.id, starts_at: form.starts_at || null, ends_at: form.ends_at || null, updated_at: new Date().toISOString() };
      const result = editing ? await supabase.from('cruise_content').update(payload).eq('id', editing).select('id').single() : await supabase.from('cruise_content').insert(payload).select('id').single();
      if (result.error) throw result.error;
      setEditing(null); setForm({ ...blank });
    }, form.published ? 'Contenu publié dans l’espace des cruisers.' : 'Brouillon enregistré. Il est visible uniquement par l’équipe.');
  }
  async function saveEdition() {
    if (!editionDraft || !editionDraft.title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(editionDraft.starts_on) || !/^\d{4}-\d{2}-\d{2}$/.test(editionDraft.ends_on) || editionDraft.ends_on < editionDraft.starts_on) { setMessage('Vérifiez le titre et les dates du voyage.'); return; }
    try { new Intl.DateTimeFormat('fr', { timeZone: editionDraft.timezone }); } catch { setMessage('Fuseau horaire inconnu. Exemple : America/Sao_Paulo.'); return; }
    await run(async () => {
      const { id, ...fields } = editionDraft;
      const { error } = await supabase.from('cruise_editions').update(fields).eq('id', id).select('id').single();
      if (error) throw error;
    }, 'Informations du voyage enregistrées.');
  }
  async function addMembers() {
    if (!memberSegment) { setMessage('Sélectionnez le parcours confirmé.'); return; }
    const list = [...new Set(emails.split(/[\n;,]+/).map(email => email.trim().toLowerCase()).filter(Boolean))];
    if (!list.length || list.length > 500 || list.some(email => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) { setMessage('Indiquez des adresses e-mail valides, une par ligne (500 maximum).'); return; }
    await run(async () => {
      const { error } = await supabase.from('cruise_memberships').upsert(list.map(email => ({ edition_id: editionId, email, segment: memberSegment, participant_role: memberRole, status: 'confirmed' })), { onConflict: 'edition_id,email' });
      if (error) throw error;
      setEmails('');
    }, `${list.length} accès confirmé(s). Aucun e-mail d’invitation n’a été envoyé.`);
  }
  return <Screen scrollRef={scroll}><View style={{ maxWidth: 880, width: '100%', alignSelf: 'center', gap: 16 }}>
    <PageHeader title="CRUISE · ÉQUIPE" subtitle="GESTION DES VOYAGES ET DES ACCÈS" />
    {loading ? <ActivityIndicator color={c.accent} /> : !allowed ? <Card><T>Accès réservé aux responsables Cruise autorisés.</T><Button label="Réessayer" onPress={() => void load()} /></Card> : <>
      <Button label="Voir l’espace des cruisers" onPress={() => router.push('/cruise')} />
      <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>{editions.map(e => <Button key={e.id} label={e.title} active={editionId === e.id} onPress={() => { setEditionId(e.id); setEditionDraft(null); setEditing(null); setForm({ ...blank }); }} />)}</ScrollView>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{([['content','Contenus'],['members','Accès voyageurs'],['edition','Le voyage'],['media','Médias des voyageurs']] as const).map(([id,label]) => <Button key={id} label={label} active={panel === id} onPress={() => { setPanel(id); if (id === 'edition') setEditionDraft(edition ? { ...edition } : null); }} />)}</View>
      {panel === 'media' && edition && <CruiseMediaTeam key={edition.id} edition={edition.id} />}
      {panel === 'content' && <>
        <Card><T variant="h1">{editing ? 'Modifier le contenu' : 'Nouveau contenu'}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{(Object.keys(LABELS) as CruiseKind[]).map(kind => <Button key={kind} label={LABELS[kind]} active={form.kind === kind} onPress={() => setForm({ ...form, kind })} />)}</View>
          <T style={{marginTop: 16}}>Visibilité du contenu</T><View style={{flexDirection: 'row', flexWrap: 'wrap', gap: 8}}>{(Object.keys(SEGMENTS) as CruiseSegment[]).map(segment => <Button key={segment} label={segment === 'both' ? 'Commun aux parcours' : SEGMENTS[segment]} active={form.segment === segment} onPress={() => setForm({...form,segment})} />)}</View>
          <Field label="Titre en français" value={form.title} onChangeText={title => setForm({ ...form, title })} />
          <Field label="Texte en français" value={form.body} multiline onChangeText={body => setForm({ ...form, body })} />
          <Field label="Title in English (facultatif)" value={form.title_en} onChangeText={title_en => setForm({ ...form, title_en })} />
          <Field label="Text in English (facultatif)" value={form.body_en} multiline onChangeText={body_en => setForm({ ...form, body_en })} />
          <Field label="Lieu / salle / point de rendez-vous" value={form.location} onChangeText={location => setForm({ ...form, location })} />
          <Field label="Début avec fuseau · 2026-12-06T14:00:00-03:00" value={form.starts_at} onChangeText={starts_at => setForm({ ...form, starts_at })} />
          <Field label="Fin avec fuseau (facultatif)" value={form.ends_at} onChangeText={ends_at => setForm({ ...form, ends_at })} />
          <Toggle label="Mettre à la une" value={form.pinned} onValueChange={pinned => setForm({ ...form, pinned })} />
          <Toggle label="Publier pour les cruisers" value={form.published} onValueChange={published => setForm({ ...form, published })} />
          <Button label={busy ? 'Enregistrement…' : form.published ? 'Enregistrer et publier' : 'Enregistrer le brouillon'} disabled={busy} onPress={() => void saveContent()} />
          {editing && <Button label="Annuler la modification" onPress={() => { setEditing(null); setForm({ ...blank }); }} />}
        </Card>
        {contents.filter(i => i.edition_id === editionId).map(item => <Card key={item.id}><T color={c.accent}>{LABELS[item.kind]} · {item.segment === 'both' ? 'Commun' : SEGMENTS[item.segment]} · {item.published ? 'Publié' : 'Brouillon'}</T><T variant="h1" style={{ marginTop: 8 }}>{item.title}</T>{item.starts_at && <T>{cruiseDate(item.starts_at, edition?.timezone ?? 'America/Sao_Paulo', 'fr')}</T>}<T style={{ marginTop: 8 }} numberOfLines={3}>{item.body}</T><Button label="Modifier" onPress={() => editContent(item)} /><Button disabled={busy} label={item.published ? 'Repasser en brouillon' : 'Publier'} onPress={() => { if (!item.published && item.kind === 'schedule' && !item.starts_at) { setMessage('Ajoutez un horaire de début avant de publier cette activité.'); return; } void run(async () => { const { error } = await supabase.from('cruise_content').update({ published: !item.published, updated_at: new Date().toISOString() }).eq('id', item.id).select('id').single(); if (error) throw error; }, 'Visibilité mise à jour.'); }} /></Card>)}
      </>}
      {panel === 'members' && <>
        <Card><T variant="h1">Activer les accès confirmés</T><T style={{ fontSize: 16, lineHeight: 24, marginVertical: 12 }}>Ajoutez uniquement les voyageurs dont la réservation est confirmée. Chaque adresse correspond au compte personnel d’un voyageur. Le compte doit avoir une adresse e-mail vérifiée. Aucun achat Paris n’est nécessaire.</T>
          <T>Parcours confirmé</T><View style={{flexDirection: 'row', flexWrap: 'wrap', gap: 8}}>{(Object.keys(SEGMENTS) as CruiseSegment[]).map(segment => <Button key={segment} label={SEGMENTS[segment]} active={memberSegment === segment} onPress={() => setMemberSegment(segment)} />)}</View>
          <T style={{marginTop: 16}}>Rôle</T><View style={{flexDirection: 'row', flexWrap: 'wrap', gap: 8}}>{(Object.keys(ROLES) as CruiseRole[]).map(role => <Button key={role} label={ROLES[role]} active={memberRole === role} onPress={() => setMemberRole(role)} />)}</View>
          <Field label="Adresses e-mail · une par ligne" value={emails} multiline onChangeText={setEmails} />
          <Button label="Confirmer les accès de cette liste" disabled={busy || !editionId || !memberSegment} onPress={() => void addMembers()} />
          <T style={{ fontSize: 14, marginTop: 12 }} color={c.textDim}>Cette action active l’accès dans l’application. Elle n’envoie aucun message aux voyageurs.</T>
        </Card>
        <T variant="h2">{members.filter(m => m.edition_id === editionId && m.status === 'confirmed').length} accès confirmés</T>
        {members.filter(m => m.edition_id === editionId).map(member => <Card key={member.id}><T>{member.display_name || member.email}</T>{!!member.display_name && <T color={c.textDim}>{member.email}</T>}<T>{member.segment ? SEGMENTS[member.segment] : 'Parcours à attribuer'} · {ROLES[member.participant_role]}</T><T color={member.status === 'confirmed' ? c.accent : c.textDim}>{member.status === 'confirmed' ? 'Accès actif' : 'Accès désactivé'}</T><T color={c.textDim}>{reviews[member.id] === 'confirmed' ? 'Fiche validée' : reviews[member.id] === 'correction' ? 'Correction demandée' : reviews[member.id] === 'pending' ? 'En attente de validation' : 'Fiche non importée'}</T>{member.status === 'confirmed' && <Button label="Rattacher un accompagnant vérifié" onPress={() => { setCompanionHost(member.id); setCompanionEmail(''); }} />}
          {companionHost === member.id && <>
            <T>Utilise l’adresse individuelle confirmée pour cet occupant de la réservation. Son invitation lui donnera le même parcours que le titulaire.</T>
            <TextInput accessibilityLabel="E-mail de l’accompagnant" value={companionEmail} onChangeText={setCompanionEmail} autoCapitalize="none" keyboardType="email-address" style={{ color: c.text, borderWidth: 1, borderColor: c.border, padding: 12, marginVertical: 8 }} />
            <Button disabled={busy || !companionEmail.trim()} label="Préparer l’invitation obligatoire" onPress={() => void run(async () => {
              const {data, error} = await supabase.rpc('cruise_register_companion', {host_id: member.id, email_address: companionEmail});
              if (error || !data) throw new Error('Adresse invalide, identique à celle du titulaire ou déjà rattachée.');
              setCompanionHost(null); setCompanionEmail('');
            }, 'Accompagnant ajouté ; le titulaire peut envoyer son invitation depuis Mon voyage.')} />
          </>}<Button disabled={busy} label={member.status === 'confirmed' ? 'Désactiver l’accès' : 'Réactiver l’accès'} onPress={() => void run(async () => { const { error } = await supabase.from('cruise_memberships').update({ status: member.status === 'confirmed' ? 'cancelled' : 'confirmed' }).eq('id', member.id).select('id').single(); if (error) throw error; }, 'Accès mis à jour.')} /></Card>)}
      </>}
      {panel === 'edition' && editionDraft && <Card><T variant="h1">Informations du voyage</T>
        <Field label="Titre" value={editionDraft.title} onChangeText={title => setEditionDraft({ ...editionDraft, title })} />
        <Field label="Bateau" value={editionDraft.ship} onChangeText={ship => setEditionDraft({ ...editionDraft, ship })} />
        <Field label="Début · AAAA-MM-JJ" value={editionDraft.starts_on} onChangeText={starts_on => setEditionDraft({ ...editionDraft, starts_on })} />
        <Field label="Fin · AAAA-MM-JJ" value={editionDraft.ends_on} onChangeText={ends_on => setEditionDraft({ ...editionDraft, ends_on })} />
        <Field label="Fuseau horaire · America/Sao_Paulo" value={editionDraft.timezone} onChangeText={timezone => setEditionDraft({ ...editionDraft, timezone })} />
        <Field label="Accueil en français" value={editionDraft.introduction} multiline onChangeText={introduction => setEditionDraft({ ...editionDraft, introduction })} />
        <Field label="Welcome in English" value={editionDraft.introduction_en} multiline onChangeText={introduction_en => setEditionDraft({ ...editionDraft, introduction_en })} />
        <Toggle label="Édition visible pour ses voyageurs" value={editionDraft.published} onValueChange={published => setEditionDraft({ ...editionDraft, published })} />
        <Button label="Enregistrer les informations du voyage" disabled={busy} onPress={() => void saveEdition()} />
      </Card>}
    </>}
    {!!message && <Card style={{ borderColor: c.accent }}><T style={{ fontSize: 16, lineHeight: 24 }}>{message}</T></Card>}
  </View></Screen>;
}
function Button({ label, onPress, disabled = false, active = true }: { label: string; onPress: () => void; disabled?: boolean; active?: boolean }) {
  const c = useColors();
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={{ backgroundColor: active ? Palette.primary : c.surface, borderWidth: 1, borderColor: c.border, padding: 14, minHeight: 48, borderRadius: 10, marginTop: 10, opacity: disabled ? 0.5 : 1 }}><T color={active ? '#000' : c.text} style={{ fontSize: 16, fontWeight: '600' }}>{label}</T></Pressable>;
}
function Field({ label, value, onChangeText, multiline = false }: { label: string; value: string; onChangeText: (value: string) => void; multiline?: boolean }) {
  const c = useColors();
  return <View style={{ marginTop: 18 }}><T style={{ fontSize: 14, marginBottom: 8 }}>{label}</T><TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} multiline={multiline} autoCapitalize="none" style={{ color: c.text, backgroundColor: c.bg, borderColor: c.border, borderWidth: 1, padding: 14, minHeight: multiline ? 120 : 48, textAlignVertical: 'top', borderRadius: 10, fontSize: 16 }} /></View>;
}
function Toggle({ label, value, onValueChange }: { label: string; value: boolean; onValueChange: (value: boolean) => void }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginVertical: 16 }}><T style={{ flex: 1, fontSize: 16 }}>{label}</T><Switch accessibilityLabel={label} value={value} onValueChange={onValueChange} /></View>;
}
