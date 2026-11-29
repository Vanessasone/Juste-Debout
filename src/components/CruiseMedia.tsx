import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, Switch, View } from 'react-native';
import { Card, T } from '@/components/ui';
import type { CruiseSegment } from '@/lib/cruise';
import {
  cruiseMediaFile, finishCruiseMedia, listCruiseMedia, mediaCategories, uploadCruiseMedia, withdrawCruiseMedia,
  type CruiseMediaAsset, type CruiseMediaRow, type MediaCategory, type MediaSection,
} from '@/lib/cruiseMedia';
import { useColors } from '@/lib/theme';

const categories = Object.keys(mediaCategories) as MediaCategory[];
const cap = 5;
const rowStyle = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;
const sectionLabel = (section: MediaSection, fr: boolean) => section === 'land' ? (fr ? 'Terre' : 'Land') : (fr ? 'Mer' : 'Sea');

function Chip({ label, onPress, selected = false, disabled = false }: {
  label: string; onPress: () => void; selected?: boolean; disabled?: boolean;
}) {
  const c = useColors();
  return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress}
    style={{ paddingHorizontal: 14, paddingVertical: 11, minHeight: 44, borderWidth: 1, borderRadius: 14, borderColor: selected ? '#65E4DD' : c.border, backgroundColor: selected ? '#65E4DD' : c.surface, opacity: disabled ? 0.5 : 1 }}>
    <T color={selected ? '#141014' : c.text}>{label}</T>
  </Pressable>;
}

function useSubmissions(edition: string, owner?: string, category?: MediaCategory, section?: MediaSection) {
  const [rows, setRows] = useState<CruiseMediaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [more, setMore] = useState(false);
  const request = useRef(0);
  const load = useCallback(async (offset = 0) => {
    const token = ++request.current;
    setLoading(true); setError(false);
    if (!offset) { setRows([]); setMore(false); }
    try {
      const next = await listCruiseMedia(edition, { owner, category, section, offset });
      if (token === request.current) {
        setMore(next.length === 25);
        setRows(previous => offset ? [...previous, ...next] : next);
      }
    } catch {
      if (token === request.current) setError(true);
    } finally {
      if (token === request.current) setLoading(false);
    }
  }, [edition, owner, category, section]);
  useEffect(() => {
    const generation = request;
    // Defer the first request so a switch of filters can cancel the previous batch.
    const timer = setTimeout(() => { void load(); }, 0);
    return () => { clearTimeout(timer); generation.current++; };
  }, [load]);
  return { rows, more, loading, error, load };
}

export function CruiseMediaDrop({ edition, user, access, initialSection, fr }: {
  edition: string; user: string; access: CruiseSegment; initialSection?: CruiseSegment; fr: boolean;
}) {
  const t = (f: string, e: string) => fr ? f : e;
  const c = useColors();
  const [section, setSection] = useState<MediaSection | undefined>(access === 'both' ? (initialSection === 'both' ? undefined : initialSection) : access);
  const [category, setCategory] = useState<MediaCategory>();
  const [assets, setAssets] = useState<CruiseMediaAsset[]>([]);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const webInput = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  const [confirm, setConfirm] = useState<string>();
  const { rows, more, loading, error, load } = useSubmissions(edition, user);

  function selectAssets(next: CruiseMediaAsset[]) {
    setMessage('');
    if (next.length > cap) { setMessage(t('Choisis jusqu’à 5 fichiers à la fois.', 'Choose up to 5 files at a time.')); return; }
    if (next.length) { setAssets(next); setConsent(false); }
  }
  async function pick() {
    if (lock.current) return;
    if (Platform.OS === 'web') { webInput.current?.click(); return; }
    lock.current = true;
    setBusy(true); setMessage('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, selectionLimit: cap, quality: 1, exif: false, videoExportPreset: ImagePicker.VideoExportPreset.Passthrough });
      if (!result.canceled) selectAssets(result.assets);
    } catch { setMessage(t('Impossible d’ouvrir la galerie. Réessaie.', 'Could not open the library. Please try again.')); }
    finally { lock.current = false; setBusy(false); }
  }
  async function upload() {
    if (lock.current || !section || !category || !consent || !assets.length) return;
    lock.current = true;
    setBusy(true); setMessage('');
    let success = 0;
    const failures = new Set<string>();
    try {
      for (const asset of assets) {
        try { await uploadCruiseMedia(asset, edition, section, category); success++; }
        catch (err) {
          const reason = (err as Error).message;
          failures.add(reason === 'size' || reason === 'format' ? reason : 'upload');
        }
      }
      setAssets([]); setConsent(false);
      const status = success ? t(`${success} fichier(s) envoyé(s). Merci !`, `${success} file(s) shared. Thank you!`) : '';
      setMessage([
        status,
        failures.has('size') && t('Un fichier dépasse 50 Mo.', 'A file is larger than 50 MB.'),
        failures.has('format') && t('Un format n’est pas pris en charge.', 'One file format is not supported.'),
        failures.has('upload') && t('Certains envois ont échoué. Vérifie « Mes envois » avant de réessayer.', 'Some uploads failed. Check “My uploads” before trying again.'),
      ].filter(Boolean).join(' '));
      await load();
    } finally { lock.current = false; setBusy(false); }
  }
  async function change(id: string, withdraw: boolean) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true); setMessage(''); setConfirm(undefined);
    try {
      if (withdraw) {
        const deleted = await withdrawCruiseMedia(id);
        setMessage(deleted ? t('Envoi retiré.', 'Upload withdrawn.') : t('Accès de l’équipe retiré. Le fichier n’a pas pu être effacé.', 'Team access revoked. The file could not be deleted.'));
      } else {
        await finishCruiseMedia(id);
        setMessage(t('Envoi finalisé.', 'Upload completed.'));
      }
      await load();
    } catch { setMessage(withdraw ? t('Retrait impossible. Réessaie.', 'Could not withdraw. Try again.') : t('Le fichier n’a pas été reçu en entier. Retire cet envoi et sélectionne à nouveau le fichier.', 'The file did not arrive in full. Withdraw this upload and select the file again.')); }
    finally { lock.current = false; setBusy(false); }
  }

  return <Card style={{ gap: 12, marginBottom: 16 }}>
    <T variant="h2">{t('Tes souvenirs du Cruise', 'Your Cruise memories')}</T>
    <T>{t('Partage tes photos et vidéos avec l’équipe Juste Debout. Tes fichiers ne sont pas visibles par les autres participants.', 'Share photos and videos with the Juste Debout team. Other participants cannot see your files.')}</T>
    {access === 'both' && <>
      <T>{t('Sur quelle partie du séjour ?', 'Which part of the trip?')}</T>
      <View style={rowStyle}>{(['land', 'sea'] as const).map(s => <Chip key={s} label={sectionLabel(s, fr)} selected={section === s} disabled={busy} onPress={() => setSection(s)} />)}</View>
    </>}
    <T>{t('Choisis une catégorie', 'Choose a category')}</T>
    <View style={rowStyle}>{categories.map(key => <Chip key={key} label={mediaCategories[key][fr ? 0 : 1]} selected={category === key} disabled={busy} onPress={() => setCategory(key)} />)}</View>
    <T color={c.textDim}>{t('Jusqu’à 5 fichiers par envoi, 50 Mo par fichier. Pour les vidéos, privilégie le Wi-Fi.', 'Up to 5 files per upload, 50 MB per file. We recommend Wi-Fi for videos.')}</T>
    {Platform.OS === 'web' && <input ref={webInput} type="file" accept="image/*,video/*,.heic,.heif,.mov" multiple hidden
      onChange={event => {
        selectAssets(Array.from(event.currentTarget.files ?? []));
        event.currentTarget.value = '';
      }} />}
    <View style={rowStyle}><Chip label={t('Choisir des photos ou vidéos', 'Choose photos or videos')} disabled={busy || !section || !category} onPress={() => void pick()} /></View>
    {!!assets.length && <>
      <T>{t(`${assets.length} fichier(s) sélectionné(s)`, `${assets.length} file(s) selected`)}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Switch accessibilityLabel={t('Autoriser l’utilisation des fichiers pour la communication', 'Allow use of the files for communications')} value={consent} disabled={busy} onValueChange={setConsent} />
        <T style={{ flex: 1 }}>{t('J’autorise Juste Debout à utiliser ces fichiers pour sa communication (réseaux sociaux, site et newsletters). Je partage uniquement des fichiers que j’ai le droit de transmettre, avec l’accord des personnes reconnaissables ou de leurs responsables légaux pour les mineurs.', 'I allow Juste Debout to use these files in its communications (social media, websites and newsletters). I only share files I have permission to submit, with the agreement of identifiable people or their legal guardians for minors.')}</T>
      </View>
      <View style={rowStyle}><Chip label={busy ? t('Envoi…', 'Uploading…') : t('Envoyer à l’équipe', 'Send to the team')} disabled={busy || !consent} selected={consent} onPress={() => void upload()} /></View>
    </>}
    {!!message && <View accessibilityLiveRegion="polite"><T>{message}</T></View>}
    <T variant="h2">{t('Mes envois', 'My uploads')}</T>
    <T color={c.textDim}>{t('Tu peux retirer un envoi ici. Pour un contenu déjà publié, contacte l’équipe Juste Debout.', 'You can withdraw an upload here. For content already published, contact the Juste Debout team.')}</T>
    {loading && <ActivityIndicator color={c.accent} />}
    {error && <Chip label={t('Recharger mes envois', 'Reload my uploads')} onPress={() => void load()} />}
    {!loading && !error && !rows.length && <T color={c.textDim}>{t('Aucun envoi pour le moment.', 'No uploads yet.')}</T>}
    {rows.map(item => <View key={item.id} style={{ borderTopWidth: 1, borderColor: c.border, paddingTop: 10, gap: 8 }}>
      <T>{item.file_name}</T>
      <T color={c.textDim}>{sectionLabel(item.segment, fr)} · {mediaCategories[item.category][fr ? 0 : 1]} · {item.ready_at ? t('Envoyé', 'Shared') : t('Envoi incomplet', 'Incomplete upload')}</T>
      <View style={rowStyle}>
        {!item.ready_at && <Chip disabled={busy} label={t('Finaliser', 'Complete upload')} onPress={() => void change(item.id, false)} />}
        <Chip disabled={busy} label={confirm === item.id ? t('Confirmer le retrait', 'Confirm withdrawal') : t('Retirer', 'Withdraw')} onPress={() => confirm === item.id ? void change(item.id, true) : setConfirm(item.id)} />
        {confirm === item.id && <Chip disabled={busy} label={t('Annuler', 'Cancel')} onPress={() => setConfirm(undefined)} />}
      </View>
    </View>)}
    {more && <Chip disabled={loading} label={t('Voir plus', 'Show more')} onPress={() => void load(rows.length)} />}
  </Card>;
}

export function CruiseMediaTeam({ edition }: { edition: string }) {
  const c = useColors();
  const [category, setCategory] = useState<MediaCategory>();
  const [section, setSection] = useState<MediaSection>();
  const [file, setFile] = useState<{ id: string; url: string; download: boolean }>();
  const [errorFile, setErrorFile] = useState(false);
  const [busy, setBusy] = useState(false);
  const { rows, more, loading, error, load } = useSubmissions(edition, undefined, category, section);
  async function prepare(item: CruiseMediaRow, download: boolean) {
    setBusy(true); setFile(undefined); setErrorFile(false);
    try { setFile({ id: item.id, url: await cruiseMediaFile(item, download), download }); }
    catch { setErrorFile(true); }
    finally { setBusy(false); }
  }
  return <Card style={{ gap: 12 }}>
    <T variant="h1">Médias des voyageurs</T>
    <T>Retrouve les fichiers que les participants ont autorisés pour la communication Juste Debout.</T>
    <View style={rowStyle}>
      <Chip label="Terre + Mer" selected={!section} onPress={() => { setFile(undefined); setSection(undefined); }} />
      {(['land', 'sea'] as const).map(s => <Chip key={s} label={sectionLabel(s, true)} selected={section === s} onPress={() => { setFile(undefined); setSection(s); }} />)}
    </View>
    <View style={rowStyle}>
      <Chip label="Toutes les catégories" selected={!category} onPress={() => { setFile(undefined); setCategory(undefined); }} />
      {categories.map(key => <Chip key={key} label={mediaCategories[key][0]} selected={category === key} onPress={() => { setFile(undefined); setCategory(key); }} />)}
    </View>
    <View style={rowStyle}><Chip label="Actualiser" disabled={loading} onPress={() => { setFile(undefined); void load(); }} /></View>
    {loading && <ActivityIndicator color={c.accent} />}
    {error && <T>Chargement impossible. Actualise pour réessayer.</T>}
    {errorFile && <T>Le lien n’a pas pu être créé. Le fichier a peut-être été retiré.</T>}
    {!loading && !error && !rows.length && <T>Aucun média autorisé pour ces filtres.</T>}
    {rows.map(item => <View key={item.id} style={{ borderTopWidth: 1, borderColor: c.border, paddingTop: 10, gap: 8 }}>
      <T>{item.file_name}</T>
      <T color={c.textDim}>{sectionLabel(item.segment, true)} · {mediaCategories[item.category][0]} · {item.mime_type.startsWith('video/') ? 'Vidéo' : 'Photo'}</T>
      <View style={rowStyle}>
        <Chip label="Préparer l’aperçu" disabled={busy} onPress={() => void prepare(item, false)} />
        <Chip label="Préparer le téléchargement" disabled={busy} onPress={() => void prepare(item, true)} />
        {file?.id === item.id && <Chip selected label={file.download ? 'Télécharger maintenant' : 'Ouvrir maintenant'} onPress={() => {
          void Linking.openURL(file.url).catch(() => setErrorFile(true)); setFile(undefined);
        }} />}
      </View>
      {file?.id === item.id && <T color={c.textDim}>Le lien est valable une minute.</T>}
    </View>)}
    {more && <Chip disabled={loading} label="Voir plus" onPress={() => void load(rows.length)} />}
  </Card>;
}
