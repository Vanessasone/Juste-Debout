import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { Link, useFocusEffect, useRouter } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { CruiseGallery, CruiseMediaDrop } from '@/components/CruiseMedia';
import { CruiseShuttles } from '@/components/CruiseShuttles';
import { CruiseTravelerProfile } from '@/components/CruiseTravelerProfile';
import { Card, PageHeader, Screen, T } from '@/components/ui';
import { Wordmark } from '@/components/Logo';
import { Font } from '@/constants/brand';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { useThemeMode } from '@/lib/theme';
import { clearOfflineCruise, CruiseKind, CruiseSegment, CruiseSnapshot, cruiseDate, getCruise, getCruiseChoices, getOfflineCruise, isCruiseManager, isCruiseNetworkError, saveCruiseChoices, saveCruiseOffline } from '@/lib/cruise';
import { cruiseOfflineText, downloadCruiseOfflineFile, prepareCruiseOfflineShell } from '@/lib/cruiseOffline';

// Official Juste Debout artist portraits. Match the artist, never the date or discipline alone.
const turquoise = '#65E4DD';
const pink = '#FF91B8';
const artistPortraits: Record<string, string> = {
  candyman: 'candyman',
  orb: 'orb',
  ness: 'ness',
  'jean-michel cruel': 'jean-michel',
};
function ScheduleVisual({ title, color }: { title: string; color: string }) {
  const artist = title.includes('·') ? artistPortraits[title.split('·').at(-1)!.trim().toLowerCase()] : undefined;
  const rioEvent = /^(junior dance tour brazil|jd classic rio)$/i.test(title.trim());
  if (!artist && !rioEvent) return <View style={[s.eventImage, { alignItems: 'center', justifyContent: 'center', backgroundColor: '#28101F' }]}>
    <Ionicons name="calendar-outline" color={color} size={25} />
  </View>;
  return <Image accessible={false} style={s.eventImage} resizeMode={artist ? 'contain' : 'cover'}
    source={artist ? { uri: `https://www.juste-debout.com/assets/${artist}.jpg` } : require('../../assets/images/juste-debout-rio-2026.jpg')} />;
}

const COPY = {
  fr: {
    eyebrow: 'L’EXPÉRIENCE COMMENCE ICI', title: 'ON EMBARQUE\nENSEMBLE.', intro: 'Votre voyage. Votre programme. Votre communauté Juste Debout.',
    lockedTitle: 'Votre espace réservé aux cruisers', locked: 'Connectez-vous avec l’adresse e-mail enregistrée pour votre voyage. L’accès est activé après vérification de votre réservation par l’équipe.',
    login: 'Me connecter', noAccess: 'Votre réservation n’est pas encore reliée à ce compte.', noAccessBody: 'Si vous avez réservé pour plusieurs personnes, chaque voyageur doit avoir son propre accès. Communiquez à l’équipe l’adresse e-mail de votre compte, sans renvoyer vos documents de voyage.',
    journey: 'Mon voyage', schedule: 'Programme', practical: 'Infos pratiques', announcement: 'Annonces',
    download: 'Garder les infos hors connexion', downloaded: 'Informations enregistrées sur cet appareil.', offline: 'Version hors connexion', offlineHint: 'Les horaires peuvent avoir changé. Reconnectez-vous pour les actualiser.',
    saved: 'Dernière synchronisation', refresh: 'Actualiser', manage: 'Gérer l’espace Cruise', all: 'Tout le programme', favorites: 'Mes favoris',
    calendar: 'Calendrier', list: 'Liste', chooseDay: 'Choisissez une date', noDay: 'Aucune activité publiée à cette date.', activity: 'Activités au programme',
    empty: 'Les informations officielles arrivent ici dès leur publication par l’équipe.', emptyFavorites: 'Ajoutez une activité à vos favoris avec le cœur pour composer votre programme.',
    checklist: 'Avant de partir', checkHint: 'Votre checklist personnelle, enregistrée sur cet appareil.',
    checks: ['Vérifier mes documents de voyage', 'Transmettre les informations demandées par l’équipe', 'Consulter mes consignes d’embarquement', 'Enregistrer les informations hors connexion'],
    timezone: 'Horaires affichés dans le fuseau', draft: 'Aperçu équipe · les brouillons ne sont pas visibles ici.',
    error: 'Impossible de charger votre espace. Réessayez lorsque la connexion est rétablie.', saveError: 'L’enregistrement a échoué. Réessayez avec une connexion.', pending: 'Les détails du voyage seront publiés ici par l’équipe.', back: 'Retour à l’application',
  },
  en: {
    eyebrow: 'YOUR EXPERIENCE STARTS HERE', title: 'ALL ABOARD.\nTOGETHER.', intro: 'Your trip. Your programme. Your Juste Debout community.',
    lockedTitle: 'Your exclusive Cruiser space', locked: 'Sign in with the email address registered for your trip. Access is enabled once the team has verified your booking.',
    login: 'Sign in', noAccess: 'Your booking is not linked to this account yet.', noAccessBody: 'If one person booked for a group, each traveller needs their own access. Give the team your account email address; there is no need to resend your travel documents.',
    journey: 'My trip', schedule: 'Programme', practical: 'Practical info', announcement: 'Announcements',
    download: 'Save information for offline use', downloaded: 'Information saved on this device.', offline: 'Offline version', offlineHint: 'Schedules may have changed. Reconnect to get the latest updates.',
    saved: 'Last synced', refresh: 'Refresh', manage: 'Manage Cruise space', all: 'Full programme', favorites: 'My favourites',
    calendar: 'Calendar', list: 'List', chooseDay: 'Choose a date', noDay: 'No activities are published for this date.', activity: 'Scheduled activities',
    empty: 'Official information will appear here as soon as the team publishes it.', emptyFavorites: 'Tap the heart on an activity to build your own programme.',
    checklist: 'Before you leave', checkHint: 'Your personal checklist, saved on this device.',
    checks: ['Check my travel documents', 'Send the information requested by the team', 'Read my boarding instructions', 'Save information for offline use'],
    timezone: 'Times shown in', draft: 'Team preview · drafts are not displayed here.',
    error: 'We could not load your space. Please try again when your connection is restored.', saveError: 'Saving failed. Please try again with a connection.', pending: 'The team will publish your trip details here.', back: 'Back to the app',
  },
};
const KINDS: CruiseKind[] = ['practical', 'journey', 'schedule', 'announcement'];
const ICONS = { journey: 'compass-outline', schedule: 'calendar-outline', practical: 'information-circle-outline', announcement: 'megaphone-outline' } as const;
const RADISSON_HOTEL_TIPS_ID = 'bda4d5d0-3378-4864-aeee-202601000101';
const RADISSON_GYM_VIDEO_PATH = '/media/cruise-brasil-radisson-gym.mp4';

function RadissonGymVideo({ fr }: { fr: boolean }) {
  const [open, setOpen] = useState(false);
  return <View style={{ alignItems: 'flex-start' }}>
    <Action
      label={open
        ? (fr ? 'Fermer la vidéo' : 'Close video')
        : (fr ? 'Voir la salle de sport' : 'See the gym')}
      onPress={() => setOpen(value => !value)}
    />
    {open && <RadissonGymPlayer />}
  </View>;
}

function RadissonGymPlayer() {
  const source = Platform.OS === 'web'
    ? RADISSON_GYM_VIDEO_PATH
    : `https://justedeboutapp.com${RADISSON_GYM_VIDEO_PATH}`;
  const player = useVideoPlayer(source);
  return <VideoView
    player={player}
    nativeControls
    contentFit="contain"
    style={{ width: '100%', maxWidth: 260, aspectRatio: 384 / 682, marginTop: 8, backgroundColor: '#000' }}
  />;
}

type CruiseInstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export default function Cruise() {
  const { colors: c, scheme } = useThemeMode();
  const light = scheme === 'light';
  const accent = light ? '#07665F' : turquoise;
  const rose = light ? '#962752' : pink;
  const titleColor = (part: CruiseSegment) => part === 'sea' ? rose : accent;
  const segmentCard = (part: CruiseSegment) => part === 'both' ? {} : {
    backgroundColor: part === 'land' ? (light ? '#ECF9F7' : '#142020') : (light ? '#FFF0F6' : '#251923'),
    borderColor: part === 'land' ? (light ? '#9ECFC9' : '#30504D') : (light ? '#E5B4CA' : '#583546'),
  };
  const router = useRouter();
  const { session, initializing, signOut } = useAuth();
  const { locale } = useI18n();
  const [language, setLanguage] = useState<'fr' | 'en'>(locale === 'fr' ? 'fr' : 'en');
  const copy = COPY[language];
  const [snapshot, setSnapshot] = useState<CruiseSnapshot | null>(null);
  const [editionId, setEditionId] = useState('');
  const [segment, setSegment] = useState<CruiseSegment>('both');
  const [kind, setKind] = useState<CruiseKind>('practical');
  const [posterWidth, setPosterWidth] = useState(0);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [announcementReads, setAnnouncementReads] = useState<{ key: string; ids: string[] } | null>(null);
  const [mediaOpen, setMediaOpen] = useState<'drop' | 'gallery' | null>(null);
  const [manager, setManager] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [choices, setChoices] = useState<{ favorites: string[]; checklist: string[] }>({ favorites: [], checklist: [] });
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [calendar, setCalendar] = useState(false);
  const [selectedDay, setSelectedDay] = useState('');
  const [workshops, setWorkshops] = useState<Record<string, { registered: boolean; open: boolean }>>({});
  const [workshopBusy, setWorkshopBusy] = useState<string | null>(null);
  const [workshopError, setWorkshopError] = useState('');
  const [choicesReady, setChoicesReady] = useState(false);
  const requestId = useRef(0);
  const inFlight = useRef(false);
  const [installPrompt, setInstallPrompt] = useState<CruiseInstallPrompt | null>(null);
  const [installGuide, setInstallGuide] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState('');
  const reloading = useRef(false);
  const userId = session?.user.id;
  const edition = snapshot?.editions.find(e => e.id === editionId);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    setInstalled(window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true);
    const offer = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as CruiseInstallPrompt);
    };
    const done = () => { setInstalled(true); setInstallPrompt(null); setInstallGuide(false); };
    window.addEventListener('beforeinstallprompt', offer);
    window.addEventListener('appinstalled', done);
    return () => {
      window.removeEventListener('beforeinstallprompt', offer);
      window.removeEventListener('appinstalled', done);
    };
  }, []);

  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const current = document.querySelector<HTMLMetaElement>('meta[name="jd-web-release"]')?.content;
    if (!current) return;
    const stop = new AbortController();
    async function checkRelease() {
      if (document.visibilityState === 'hidden' || navigator.onLine === false) return;
      try {
        const result = await fetch('/cruise-release.json', { cache: 'no-store', signal: stop.signal });
        if (!result.ok) return;
        const { release } = await result.json();
        if (!stop.signal.aborted && typeof release === 'string' && /^[a-f0-9]{64}$/.test(release) && release !== current) setUpdateAvailable(release);
      } catch { /* Keep the downloaded edition available when the connection drops. */ }
    }
    void checkRelease();
    const timer = setInterval(checkRelease, 60000);
    document.addEventListener('visibilitychange', checkRelease);
    window.addEventListener('pageshow', checkRelease);
    window.addEventListener('online', checkRelease);
    return () => {
      stop.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', checkRelease);
      window.removeEventListener('pageshow', checkRelease);
      window.removeEventListener('online', checkRelease);
    };
  }, []));

  useEffect(() => {
    if (Platform.OS !== 'web' || !updateAvailable || kind !== 'practical' || mediaOpen || saving || installGuide || !edition || offline || reloading.current) return;
    if (document.visibilityState === 'hidden' || !navigator.onLine) return;
    // Other tabs may contain forms. Offer a reload there without interrupting edits.
    try {
      const key = 'jd-cruise-auto-reload';
      if (window.sessionStorage.getItem(key) === updateAvailable) return;
      window.sessionStorage.setItem(key, updateAvailable);
    } catch { return; }
    reloading.current = true;
    window.location.reload();
  }, [updateAvailable, kind, mediaOpen, saving, installGuide, edition, offline]);

  async function installCruise() {
    if (!installPrompt) { setInstallGuide(value => !value); return; }
    const prompt = installPrompt;
    setInstallPrompt(null);
    try {
      await prompt.prompt();
      if ((await prompt.userChoice).outcome === 'accepted') { setInstalled(true); return; }
    } catch { /* The browser menu is always available as a fallback. */ }
    setInstallGuide(true);
  }

  const load = useCallback(async (mode: 'initial' | 'background' | 'manual' = 'initial') => {
    if (mode !== 'initial' && inFlight.current) return;
    const request = ++requestId.current;
    inFlight.current = true;
    if (mode === 'initial') { setLoading(true); setRefreshing(false); setNotice(''); }
    if (mode === 'manual') setRefreshing(true);
    if (!userId) {
      inFlight.current = false;
      setSnapshot(null); setManager(false); setLoading(false); setRefreshing(false); setError(false); setOffline(false);
      return;
    }
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error('network request failed: offline');
      }
      const claim = await supabase.rpc('cruise_claim_my_companion_access');
      const [data, canManage] = await Promise.all([getCruise(), isCruiseManager()]);
      // An invitation lookup failure must not block a participant who already has access.
      if (claim.error && !data.editions.length) throw claim.error;
      if (request !== requestId.current) return;
      setSnapshot(data); setManager(canManage); setOffline(false); setError(false);
      setEditionId(previous => data.editions.some(e => e.id === previous) ? previous : data.editions[0]?.id ?? '');
      // Keep an existing, explicitly downloaded copy current without opting anyone in.
      const saved = await getOfflineCruise(userId).catch(() => null);
      if (request !== requestId.current) return;
      if (!data.editions.length) void clearOfflineCruise(userId).catch(() => {});
      else if (saved) void saveCruiseOffline(userId, data).catch(() => {});
    } catch (err) {
      if (request !== requestId.current) return;
      const saved = isCruiseNetworkError(err) ? await getOfflineCruise(userId).catch(() => null) : null;
      if (request !== requestId.current) return;
      setManager(false);
      if (saved) {
        setSnapshot(saved); setEditionId(previous => saved.editions.some(e => e.id === previous) ? previous : saved.editions[0]?.id ?? '');
        setOffline(true); setError(false);
      } else { setSnapshot(null); setOffline(false); setError(true); }
    } finally {
      if (request === requestId.current) { inFlight.current = false; setLoading(false); setRefreshing(false); }
    }
  }, [userId]);
  useFocusEffect(useCallback(() => {
    void load();
    const web = Platform.OS === 'web' && typeof window !== 'undefined';
    const refresh = () => {
      if (web ? document.visibilityState === 'hidden' : AppState.currentState !== 'active') return;
      void load('background');
    };
    const timer = userId ? setInterval(refresh, 60000) : undefined;
    const appState = !web && userId ? AppState.addEventListener('change', state => { if (state === 'active') refresh(); }) : undefined;
    if (web && userId) {
      document.addEventListener('visibilitychange', refresh);
      window.addEventListener('online', refresh);
      window.addEventListener('pageshow', refresh);
    }
    return () => {
      requestId.current++;
      inFlight.current = false;
      clearInterval(timer);
      appState?.remove();
      if (web && userId) {
        document.removeEventListener('visibilitychange', refresh);
        window.removeEventListener('online', refresh);
        window.removeEventListener('pageshow', refresh);
      }
    };
  }, [load, userId]));
  useEffect(() => {
    let active = true;
    setChoicesReady(false); setChoices({ favorites: [], checklist: [] });
    if (userId && editionId) getCruiseChoices(userId, editionId).then(data => { if (active) { setChoices(data); setChoicesReady(true); } }).catch(() => { if (active) setChoicesReady(true); });
    return () => { active = false; };
  }, [userId, editionId]);

  async function toggleChoice(field: 'favorites' | 'checklist', id: string) {
    if (!userId || !editionId || !choicesReady) return;
    const next = { ...choices, [field]: choices[field].includes(id) ? choices[field].filter(x => x !== id) : [...choices[field], id] };
    setChoices(next);
    try { await saveCruiseChoices(userId, editionId, next); } catch { setNotice(copy.saveError); }
  }
  async function download() {
    if (!userId || !snapshot) return;
    setSaving(true); setNotice('');
    try {
      await saveCruiseOffline(userId, snapshot);
      if (Platform.OS === 'web') {
        try { await prepareCruiseOfflineShell(); }
        catch {
          setNotice(language === 'fr'
            ? 'Le programme est enregistré, mais le navigateur n’a pas pu préparer la réouverture de l’appli sans réseau. Télécharge le fichier du programme ci-dessous.'
            : 'The programme is saved, but your browser could not prepare the app to reopen offline. Download the programme file below.');
          return;
        }
      }
      setNotice(copy.downloaded);
    } catch { setNotice(copy.saveError); }
    finally { setSaving(false); }
  }
  const access = manager ? 'both' : snapshot?.segments?.[editionId];
  // Brasil participants can browse both itineraries without changing their booking or entitlements.
  const browseAccess = access && editionId === 'bda4d5d0-3378-4864-aeee-202600000001' ? 'both' : access;
  const selectedSegment = browseAccess === 'both' ? segment : browseAccess;
  const segments = language === 'fr' ? { land: 'Terre · Rio', sea: 'Mer · Santos', both: 'Terre + Mer' } : { land: 'Land · Rio', sea: 'Sea · Santos', both: 'Land + Sea' };
  const visibleItems = (snapshot?.content ?? []).filter(item => item.edition_id === editionId && item.published && (selectedSegment === 'both' || item.segment === 'both' || item.segment === selectedSegment));
  const announcements = visibleItems.filter(item => item.kind === 'announcement');
  const announcementKey = userId && editionId ? `cruise.announcementReads:${userId}:${editionId}` : '';
  const activeAnnouncementIds = JSON.stringify(announcements.filter(item => item.pinned).map(item => item.id));
  const unreadCount = announcementReads?.key === announcementKey
    ? announcements.filter(item => item.pinned && !announcementReads.ids.includes(item.id)).length : 0;
  useEffect(() => {
    if (!announcementKey) return;
    let active = true;
    void AsyncStorage.getItem(announcementKey).then(value => {
      const ids: unknown = value ? JSON.parse(value) : [];
      if (active) setAnnouncementReads({ key: announcementKey, ids: Array.isArray(ids) ? ids : [] });
    }).catch(() => { if (active) setAnnouncementReads({ key: announcementKey, ids: [] }); });
    return () => { active = false; };
  }, [announcementKey]);
  useEffect(() => {
    if (kind !== 'announcement' || archiveOpen || !announcementReads || announcementReads.key !== announcementKey) return;
    const ids = [...new Set([...announcementReads.ids, ...(JSON.parse(activeAnnouncementIds) as string[])])];
    if (ids.length === announcementReads.ids.length) return;
    setAnnouncementReads({ key: announcementKey, ids });
    void AsyncStorage.setItem(announcementKey, JSON.stringify(ids)).catch(() => {});
  }, [kind, archiveOpen, announcementKey, announcementReads, activeAnnouncementIds]);
  const sectionItems = kind === 'announcement'
    ? announcements.filter(item => archiveOpen ? !item.pinned : item.pinned)
    : visibleItems.filter(item => item.kind === kind);
  useEffect(() => {
    let active = true;
    setWorkshops({});
    setWorkshopError('');
    if (userId && editionId && !offline && kind === 'schedule') {
      void supabase.rpc('cruise_my_workshops', { edition: editionId }).then(({ data, error }) => {
        if (!active) return;
        if (error) { setWorkshopError('load'); return; }
        setWorkshops(Object.fromEntries((data ?? []).map((row: { event_id: string; registered: boolean; open: boolean }) => [row.event_id, row])));
      });
    }
    return () => { active = false; };
  }, [userId, editionId, offline, kind, snapshot?.savedAt]);
  async function setWorkshop(eventId: string, attending: boolean) {
    if (workshopBusy || offline) return;
    setWorkshopBusy(eventId);
    setWorkshopError('');
    try {
      const { data, error } = await supabase.rpc('cruise_set_my_workshop', { event: eventId, attending });
      if (error || data !== true) { setWorkshopError('save'); return; }
      setWorkshops(before => before[eventId] ? { ...before, [eventId]: { ...before[eventId], registered: attending } } : before);
    } catch { setWorkshopError('save'); }
    finally { setWorkshopBusy(null); }
  }
  const fr = language === 'fr';
  const text = (f: string, e: string) => fr ? f : e;
  const maps = (location: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location.replace(' · ', ', '))}` as const;
  const alerts = kind === 'announcement' ? [] : announcements.filter(item => item.pinned);
  const transfers = visibleItems.filter(item => item.kind === 'practical' && /navette|transfert|shuttle|transfer|pick-up/i.test(item.title));
  const dayFormatter = edition && kind === 'schedule' ? new Intl.DateTimeFormat('en-CA', {
    timeZone: edition.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }) : null;
  const itemDay = (startsAt: string | null) => {
    if (!startsAt || !dayFormatter) return '';
    const parts = dayFormatter.formatToParts(new Date(startsAt));
    return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-');
  };
  const now = Date.now();
  const today = itemDay(new Date(now).toISOString());
  const next = kind === 'schedule' ? sectionItems.filter(item => !!item.starts_at && Date.parse(item.starts_at) >= now)
    .sort((a, b) => Date.parse(a.starts_at!) - Date.parse(b.starts_at!))[0] : undefined;
  const scheduleDays = new Set(sectionItems.map(item => itemDay(item.starts_at)).filter(Boolean));
  const upcomingToday = next && itemDay(next.starts_at) === today ? next : undefined;
  const upcomingLater = next && !upcomingToday ? next : undefined;
  const days = new Set(scheduleDays);
  if (edition && dayFormatter) {
    const end = Date.parse(edition.ends_on);
    for (let day = Date.parse(edition.starts_on); day <= end; day += 86_400_000) {
      days.add(new Date(day).toISOString().slice(0, 10));
    }
  }
  const dates = [...days].sort();
  const activeDay = dates.includes(selectedDay) ? selectedDay : (dates.includes(today) ? today : dates.find(day => day >= today && scheduleDays.has(day)) ?? dates.find(day => scheduleDays.has(day)) ?? dates[0]);
  const dateLabel = (day: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC' }).format(new Date(day));
  const items = kind !== 'schedule' ? sectionItems : sectionItems.filter(item =>
    (!favoritesOnly || choices.favorites.includes(item.id)) &&
    (!calendar || !activeDay || itemDay(item.starts_at) === activeDay));
  const renderUpcoming = (item: (typeof sectionItems)[number]) => edition && item.starts_at && <>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6 }}>
      <ScheduleVisual title={item.title} color={turquoise} />
      <View style={{ flex: 1 }}><T variant="h2">{fr ? item.title : item.title_en || item.title}</T></View>
    </View>
    <T style={s.meta}>{cruiseDate(item.starts_at, edition.timezone, language)}</T>
    {!!item.location.trim() && <><T>{item.location}</T><Link href={maps(item.location)} style={{ color: accent, paddingVertical: 10 }}>{text('Itinéraire', 'Directions')}</Link></>}
  </>;
  const downloadCard = (
      <Card style={{ marginBottom: 16 }}>
        <T variant="h2" color={accent}>{text('Emporter le programme', 'Take the programme with you')}</T>
        <T style={s.meta} color={c.textDim}>{text(
          'Avant de couper Internet, enregistre le programme. Tu peux aussi télécharger un fichier à retrouver dans Fichiers sur iPhone, même sans ouvrir l’appli.',
          'Save the programme before you disconnect. You can also download a file to open in Files on iPhone without opening the app.',
        )}</T>
        {!offline && <Action label={saving ? '…' : copy.download} onPress={() => void download()} disabled={saving} />}
        {Platform.OS === 'web' && snapshot && selectedSegment && edition?.published && <Action
          label={text('Télécharger le fichier du programme', 'Download the programme file')}
          onPress={() => downloadCruiseOfflineFile(cruiseOfflineText(snapshot, edition, selectedSegment, language))} />}
        {!!notice && <T style={{ marginTop: 12 }} color={accent}>{notice}</T>}
      </Card>
  );
  return <Screen><View style={s.container}>
    <PageHeader title="JUSTE DEBOUT CRUISE III" />
    <View style={s.languages}>{(['fr', 'en'] as const).map(lang => <Pressable key={lang} accessibilityRole="button" accessibilityState={{ selected: language === lang }} onPress={() => setLanguage(lang)} style={[s.pill, { borderColor: c.border, backgroundColor: language === lang ? turquoise : c.surface }]}><T color={language === lang ? '#000' : c.text}>{lang.toUpperCase()}</T></Pressable>)}</View>
    <View style={s.hero}>
      <Wordmark height={24} color="#fff" />
      <T color={turquoise} style={{ marginTop: 18, fontWeight: '800', letterSpacing: 2 }}>BRASIL 2026</T>
      <View style={s.heroMeta}><T style={s.eyebrow} color={pink}>{copy.eyebrow}</T><Ionicons name="boat-outline" size={40} color={turquoise} /></View>
      <T style={s.headline} color="#fff">{copy.title}</T>
      <T style={s.intro} color="#ddd">{copy.intro}</T>
    </View>
    <View style={s.navigation}>{(['land', 'sea'] as const).filter(v => !edition || browseAccess === 'both' || browseAccess === v).map(v => <View key={v} style={[s.nav, { backgroundColor: v === 'land' ? turquoise : pink, borderColor: '#28101F' }]}><Ionicons name={v === 'land' ? 'earth-outline' : 'boat-outline'} size={22} color="#141014" /><View><T color="#141014" style={{fontWeight: '800'}}>{segments[v]}</T><T color="#241322">{v === 'land' ? (language === 'fr' ? '30 nov. – 5 déc.' : '30 Nov – 5 Dec') : (language === 'fr' ? '5 – 12 déc.' : '5 – 12 Dec')}</T></View></View>)}</View>
    {Platform.OS === 'web' && updateAvailable && <Card style={{ borderColor: accent, marginBottom: 14 }}>
      <T variant="h2" color={accent}>{text('Nouvelle version disponible', 'New version available')}</T>
      <Action label={text('Ouvrir la dernière version', 'Open the latest version')} onPress={() => window.location.reload()} />
    </Card>}
    {(initializing || loading) ? <ActivityIndicator style={{ margin: 32 }} color={accent} /> : error ? <Card><T>{copy.error}</T><Action label={copy.refresh} onPress={() => void load()} /></Card> : !edition ? <Card>
      <Ionicons name="lock-closed-outline" size={30} color={accent} />
      <T variant="h1" style={{ marginTop: 16 }}>{session ? copy.noAccess : copy.lockedTitle}</T>
      <T style={s.body} color={c.textDim}>{session ? copy.noAccessBody : copy.locked}</T>
      {!session ? <>
        <Action label={copy.login} onPress={() => router.push('/login?mode=signin&returnTo=cruise')} />
        <Pressable accessibilityRole="button" onPress={() => router.push('/login?mode=signup&returnTo=cruise')} style={{ padding: 14, alignItems: 'center' }}><T color={accent}>{language === 'fr' ? 'Créer mon compte Juste Debout' : 'Create my Juste Debout account'}</T></Pressable>
      </> : <>
        <T style={s.meta} color={c.textDim}>{language === 'fr' ? 'Compte connecté' : 'Signed in as'} : {session.user.email}</T>
        <Action label={copy.refresh} onPress={() => void load()} />
        <Pressable accessibilityRole="button" onPress={async () => { try { await signOut(); router.replace('/login?mode=signin&returnTo=cruise'); } catch { setNotice(copy.error); } }} style={{ padding: 14, alignItems: 'center' }}><T color={accent}>{language === 'fr' ? 'Utiliser un autre compte' : 'Use a different account'}</T></Pressable>
      </>}
    </Card> : <>
      {snapshot && snapshot.editions.length > 1 && <ScrollView horizontal contentContainerStyle={s.row}>{snapshot.editions.map(e => <Pressable key={e.id} style={[s.pill, { borderColor: c.border, backgroundColor: e.id === editionId ? turquoise : c.surface }]} onPress={() => { setEditionId(e.id); setSelectedDay(''); }}><T color={e.id === editionId ? '#000' : c.text}>{e.title}</T></Pressable>)}</ScrollView>}
      <View style={{ marginVertical: 20 }}><T variant="title">{edition.title}</T><T color={c.textDim} style={{ marginTop: 6 }}>{edition.ship} · {cruiseDate(edition.starts_on, edition.timezone, language, false)} — {cruiseDate(edition.ends_on, edition.timezone, language, false)}</T></View>
      {offline && <Card style={{ borderColor: accent }}><T variant="h2">{copy.offline}</T><T style={s.body}>{copy.offlineHint}</T></Card>}
      {browseAccess && <View style={s.row}>{(browseAccess === 'both' ? (['both','land','sea'] as const) : [browseAccess]).map(v => <Pressable key={v} accessibilityRole="button" accessibilityState={{selected: selectedSegment === v}} onPress={() => { setSegment(v); setSelectedDay(''); }} style={[s.pill,{ backgroundColor: selectedSegment === v ? (v === 'sea' ? pink : turquoise) : c.surface, borderColor: c.border }]}><T color={selectedSegment === v ? '#141014' : c.text}>{segments[v]}</T></Pressable>)}</View>}
      <View style={s.navigation}>{KINDS.map(k => {
        const selected = kind === k;
        const highlighted = k === 'practical';
        const foreground = highlighted ? '#141014' : selected ? accent : c.text;
        return <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => { setKind(k); setArchiveOpen(false); }}
          style={[s.nav, {
            borderColor: highlighted ? (selected ? '#141014' : turquoise) : selected ? accent : c.border,
            backgroundColor: highlighted ? turquoise : selected ? c.surface2 : c.surface,
            borderWidth: highlighted && selected ? 2 : 1,
          }]}>
          <Ionicons name={ICONS[k]} size={23} color={highlighted || selected ? foreground : c.textDim} />
          <T style={{ fontSize: 15, fontWeight: highlighted ? '800' : '400' }} color={foreground}>{copy[k]}</T>
          {k === 'announcement' && unreadCount > 0 && <View accessible accessibilityLabel={text(`${unreadCount} annonces non lues`, `${unreadCount} unread announcements`)}
            style={{ backgroundColor: pink, minWidth: 24, borderRadius: 12, paddingHorizontal: 6, alignItems: 'center' }}>
            <T color="#141014" style={{ fontWeight: '800' }}>{unreadCount}</T>
          </View>}
        </Pressable>;
      })}</View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <T style={s.meta} color={c.textDim}>{offline ? copy.offline : copy.saved} · {snapshot && cruiseDate(snapshot.savedAt, edition.timezone, language)}</T>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: refreshing, busy: refreshing }} disabled={refreshing}
          onPress={() => void load('manual')} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10 }}>
          <Ionicons name="refresh-outline" size={18} color={accent} />
          <T color={accent} style={{ fontWeight: '700' }}>{refreshing ? text('Actualisation…', 'Refreshing…') : copy.refresh}</T>
        </Pressable>
      </View>
      {kind !== 'practical' && downloadCard}
      {!offline && userId && edition.published && snapshot?.segments?.[edition.id] && <>
        <View style={[s.row, { marginTop: 0, gap: 10 }]}>
          <Action label={mediaOpen === 'drop' ? text('Fermer les souvenirs', 'Close memories') : text('Partager mes photos et vidéos', 'Share my photos and videos')} onPress={() => setMediaOpen(open => open === 'drop' ? null : 'drop')} />
          <Action label={mediaOpen === 'gallery' ? text('Fermer la galerie', 'Close gallery') : text('Galerie du Cruise', 'Cruise gallery')} tone="pink" onPress={() => setMediaOpen(open => open === 'gallery' ? null : 'gallery')} />
        </View>
        {mediaOpen === 'drop' && <CruiseMediaDrop key={`${userId}:${edition.id}`} edition={edition.id} user={userId}
          access={snapshot.segments[edition.id]} initialSection={selectedSegment} fr={fr} />}
        {mediaOpen === 'gallery' && <CruiseGallery key={`${userId}:${edition.id}`} edition={edition.id} fr={fr} titleColor={accent} seaColor={rose} />}
      </>}
      {alerts.map(item => <Card key={item.id} style={{ borderColor: pink, marginBottom: 16 }}>
        <T color={accent}>{text('CHANGEMENT IMPORTANT', 'IMPORTANT UPDATE')}</T>
        <T variant="h2">{fr ? item.title : item.title_en || item.title}</T>
        <T style={s.body}>{fr ? item.body : item.body_en || item.body}</T>
      </Card>)}
      {kind === 'journey' && !offline && userId && <CruiseTravelerProfile key={`${userId}:${edition.id}`} edition={edition.id} fr={fr} />}
      {kind === 'schedule' && <>
        <Card style={{ marginBottom: 16, borderColor: pink }}>
          <T variant="label">{text('Programme susceptible de changer', 'Schedule subject to change')}</T>
          <T style={s.body}>{text(
            'Certains horaires, lieux ou activités peuvent changer en raison de circonstances indépendantes de notre volonté, notamment la météo, le nombre de participants ou la disponibilité des salles. Consultez le programme et les annonces dans l’application pour les dernières mises à jour.',
            'Some times, venues or activities may change due to circumstances beyond our control, including weather, participant numbers or venue availability. Check the programme and announcements in the app for the latest updates.',
          )}</T>
        </Card>
        <Card style={{ marginBottom: 16 }}>
          <T variant="h2">{text('Aujourd’hui', 'Today')}</T>
          <T style={s.meta} color={c.textDim}>{dateLabel(today, { dateStyle: 'full' })}</T>
          {upcomingToday ? renderUpcoming(upcomingToday) : <T>{scheduleDays.has(today)
            ? text('Plus d’activité à venir aujourd’hui.', 'No more activities today.')
            : text('Aucune activité programmée aujourd’hui.', 'No activities scheduled today.')}</T>}
        </Card>
        {upcomingLater && <Card style={{ marginBottom: 16 }}>
          <T variant="label" color={accent}>{text('Prochain rendez-vous', 'Next up')}</T>
          {renderUpcoming(upcomingLater)}
        </Card>}
      </>}
      {kind === 'schedule' && transfers.length > 0 && <Card style={{ marginBottom: 16 }}>
        <T variant="h2">{text('Pick-up et transferts', 'Pick-ups and transfers')}</T>
        {transfers.map(item => <View key={item.id} style={{ marginTop: 12 }}>
          <T style={{ fontWeight: '700' }}>{fr ? item.title : item.title_en || item.title}</T>
          <T style={s.meta}>{item.starts_at ? cruiseDate(item.starts_at, edition.timezone, language) : text('Horaire à venir', 'Time to be announced')}</T>
          <T>{fr ? item.body : item.body_en || item.body}</T>
          {!!item.location.trim() && <Link href={maps(item.location)} style={{ color: accent, paddingVertical: 10 }}>{text('Point de rendez-vous', 'Meeting point')}</Link>}
        </View>)}
      </Card>}
      {kind === 'journey' && <Card style={{ marginBottom: 16 }}><T style={s.body}>{(language === 'en' ? edition.introduction_en || edition.introduction : edition.introduction) || copy.pending}</T></Card>}
      {kind === 'schedule' && <>
        <View style={s.row}>{[false, true].map(value => (
          <Pressable key={String(value)} accessibilityRole="button" accessibilityState={{ selected: calendar === value }}
            style={[s.pill, { backgroundColor: calendar === value ? turquoise : c.surface, borderColor: c.border }]}
            onPress={() => setCalendar(value)}>
            <T color={calendar === value ? '#000' : c.text}>{value ? copy.calendar : copy.list}</T>
          </Pressable>
        ))}</View>
        {calendar && dates.length > 0 && <Card>
          <T variant="h2">{copy.chooseDay}</T>
          <View style={s.row}>{dates.map(day => {
            const active = day === activeDay;
            return <Pressable key={day} accessibilityRole="button" accessibilityState={{ selected: active }}
              accessibilityLabel={dateLabel(day, { dateStyle: 'full' }) + (scheduleDays.has(day) ? ` · ${copy.activity}` : '')}
              onPress={() => setSelectedDay(day)}
              style={[s.dateButton, { borderColor: active ? turquoise : c.border, backgroundColor: active ? turquoise : c.surface }]}>
              <T color={active ? '#000' : c.textDim} style={{ fontSize: 12 }}>{dateLabel(day, { weekday: 'short' })}</T>
              <T color={active ? '#000' : c.text} style={{ fontWeight: '700' }}>{dateLabel(day, { month: 'short', day: 'numeric' })}</T>
              <View style={[s.dayDot, { backgroundColor: scheduleDays.has(day) ? (active ? '#000' : accent) : 'transparent' }]} />
            </Pressable>;
          })}</View>
        </Card>}
        <View style={s.row}>{[false, true].map(value => <Pressable key={String(value)} accessibilityRole="button" accessibilityState={{ selected: favoritesOnly === value }} style={[s.pill, { backgroundColor: favoritesOnly === value ? pink : c.surface, borderColor: c.border }]} onPress={() => setFavoritesOnly(value)}><T color={favoritesOnly === value ? '#000' : c.text}>{value ? copy.favorites : copy.all}</T></Pressable>)}</View>
        {calendar && activeDay && <T variant="h2">{dateLabel(activeDay, { weekday: 'long', month: 'long', day: 'numeric' })}</T>}
        <T style={s.meta} color={c.textDim}>{copy.timezone} {edition.timezone}</T>
        {Object.keys(workshops).length > 0 && <T style={s.meta} color={accent}>
          {text('Full Out · Choisis les cours auxquels tu souhaites participer. Tu peux modifier tes choix jusqu’au début de chaque cours.', 'Full Out · Pick the classes you’d like to attend. You can change your choices until each class starts.')}
        </T>}
        {!!workshopError && <View accessibilityRole="alert"><T color={accent}>{workshopError === 'load'
          ? text('Impossible de charger les préinscriptions. Actualise le programme pour réessayer.', 'Unable to load workshop sign-ups. Refresh the programme to try again.')
          : text('La préinscription n’a pas pu être modifiée. Actualise le programme pour réessayer.', 'Your sign-up could not be updated. Refresh the programme to try again.')}</T></View>}
      </>}
      {kind === 'announcement' && <View accessibilityRole="tablist" style={s.row}>
        {([false, true] as const).map(archived => {
          const selected = archiveOpen === archived;
          return <Pressable key={String(archived)} accessibilityRole="tab" accessibilityState={{ selected }}
            onPress={() => setArchiveOpen(archived)}
            style={[s.pill, { backgroundColor: selected ? turquoise : c.surface, borderColor: selected ? turquoise : c.border }]}>
            <T color={selected ? '#000' : c.text}>{archived ? text('Archives', 'Archive') : text('En cours', 'Current')}</T>
          </Pressable>;
        })}
      </View>}
      {items.length === 0 ? <Card><T color={c.textDim} style={s.body}>{kind === 'announcement' && archiveOpen ? text('Aucune ancienne annonce.', 'No past announcements.') : kind === 'schedule' && favoritesOnly ? copy.emptyFavorites : kind === 'schedule' && calendar ? copy.noDay : copy.empty}</T></Card> : items.map(item => <Card key={item.id} style={{ marginBottom: 14, ...(kind === 'journey' || kind === 'practical' ? segmentCard(item.segment) : {}) }}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>{kind === 'schedule' && <ScheduleVisual title={item.title} color={turquoise} />}<View style={{ flex: 1 }}>{item.pinned && <T style={s.meta} color={accent}>● {language === 'fr' ? 'À LA UNE' : 'PINNED'}</T>}<T variant="h1" color={titleColor(item.segment)}>{language === 'en' ? item.title_en || item.title : item.title}</T></View>{kind === 'schedule' && <Pressable accessibilityRole="button" accessibilityLabel={choices.favorites.includes(item.id) ? (language === 'fr' ? 'Retirer des favoris' : 'Remove favourite') : (language === 'fr' ? 'Ajouter aux favoris' : 'Add favourite')} disabled={!choicesReady} onPress={() => void toggleChoice('favorites', item.id)} style={{ padding: 10 }}><Ionicons name={choices.favorites.includes(item.id) ? 'heart' : 'heart-outline'} color={accent} size={25} /></Pressable>}</View>
        {item.starts_at && <T style={s.meta} color={accent}>{cruiseDate(item.starts_at, edition.timezone, language)}{item.ends_at ? ` — ${cruiseDate(item.ends_at, edition.timezone, language)}` : ''}</T>}
        {!!item.location && <T style={s.meta} color={c.textDim}>{item.location}</T>}
        {item.kind === 'practical' && !!item.location.trim() && (
          <Link href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.location.replace(' · ', ', '))}`} style={[s.meta, { color: accent, textDecorationLine: 'underline', alignSelf: 'flex-start', paddingVertical: 8 }]}>
            {language === 'fr' ? 'Voir le plan dans Google Maps' : 'Open map in Google Maps'}
          </Link>
        )}
        {item.id === '57732481-ec94-4708-8878-723c4eb2383e' && <View style={{ alignSelf: 'stretch', marginVertical: 6 }}
          onLayout={event => setPosterWidth(event.nativeEvent.layout.width)}>
          {posterWidth > 0 && <Image
            source={require('../../assets/images/juste-debout-rio-programme-4-dec-2026.webp')}
            resizeMode="contain" accessible accessibilityLabel={text('Affiche du programme Juste Debout Rio du 4 décembre', 'Juste Debout Rio December 4 programme poster')}
            style={{ width: posterWidth, height: posterWidth * 1402 / 1122, borderRadius: 10 }} />}
        </View>}
        {!!(item.body || item.body_en) && <T style={s.body}>{language === 'en' ? item.body_en || item.body : item.body}</T>}
        {item.kind === 'practical' && item.segment === 'land' && item.id === RADISSON_HOTEL_TIPS_ID && !offline &&
          <RadissonGymVideo fr={fr} />}
        {!offline && workshops[item.id] && <>
          {workshops[item.id].registered && <T style={s.meta} color={accent}>{text('Préinscription enregistrée', 'Sign-up recorded')}</T>}
          {workshops[item.id].open && item.starts_at && Date.parse(item.starts_at) > now &&
            <Action disabled={!!workshopBusy} label={workshopBusy === item.id ? '…' : workshops[item.id].registered
              ? text('Retirer ma préinscription', 'Withdraw my sign-up')
              : text('Me préinscrire à ce cours', 'Sign up for this class')} onPress={() => void setWorkshop(item.id, !workshops[item.id].registered)} />}
        </>}
      </Card>)}
      {(kind === 'practical' || kind === 'schedule') && (manager || access === 'land' || access === 'both') &&
        edition.id === 'bda4d5d0-3378-4864-aeee-202600000001' && selectedSegment !== 'sea' &&
        <CruiseShuttles key={userId + ':' + edition.id} edition={edition.id} fr={fr} manager={manager} offline={offline} accent={accent} />}
      {kind === 'practical' && <Card style={{ marginBottom: 16 }}>
        <T variant="h2">{text('Besoin d’aide ?', 'Need help?')}</T>
        <T style={s.body}>{text('Retrouve l’adresse de l’hôtel et les points de rendez-vous dans les fiches ci-dessous. Enregistre les infos hors connexion avant de partir.', 'Find the hotel address and meeting points below. Save the information for offline use before leaving.')}</T>
      </Card>}
      {kind === 'practical' && downloadCard}
      {kind === 'journey' && <View style={{ marginTop: 24 }}><T variant="h1" color={rose}>{copy.checklist}</T><T style={s.meta} color={c.textDim}>{copy.checkHint}</T><Card>{copy.checks.map((label, index) => <Pressable key={index} accessibilityRole="checkbox" accessibilityState={{ checked: choices.checklist.includes(String(index)) }} disabled={!choicesReady} onPress={() => void toggleChoice('checklist', String(index))} style={[s.check, { borderColor: c.border }]}><Ionicons name={choices.checklist.includes(String(index)) ? 'checkbox' : 'square-outline'} size={24} color={accent} /><T style={{ flex: 1, fontSize: 16 }}>{label}</T></Pressable>)}</Card></View>}
    </>}
    {Platform.OS === 'web' && !installed && <Card style={{ borderColor: accent, marginTop: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Image source={{ uri: '/media/cruise-brasil-icon-180.png' }} accessible={false} style={{ width: 48, height: 48, borderRadius: 10, backgroundColor: '#fff' }} />
        <T variant="h2" color={accent}>{text('Cruise sur ton écran d’accueil', 'Cruise on your home screen')}</T>
      </View>
      <Action label={text('Installer l’appli JD Brasil', 'Install the JD Brasil app')} onPress={() => void installCruise()} />
      {installGuide && <>
        <T style={s.body}>{text('iPhone ou iPad : ouvre cette page dans Safari, puis touche Partager → Sur l’écran d’accueil. Active « Ouvrir comme app web » si l’option apparaît, puis touche Ajouter.', 'iPhone or iPad: open this page in Safari, then tap Share → Add to Home Screen. Turn on Open as Web App if offered, then tap Add.')}</T>
        <T style={s.body}>{text('Android : ouvre cette page dans Chrome, puis touche ⋮ → Installer l’application ou Ajouter à l’écran d’accueil.', 'Android: open this page in Chrome, then tap ⋮ → Install app or Add to Home Screen.')}</T>
      </>}
    </Card>}
    {!edition && !!notice && <T style={{ marginTop: 16, fontSize: 16 }} color={accent}>{notice}</T>}
    {manager && <Action label={copy.manage} onPress={() => router.push('/cruise-admin')} />}
    <Pressable onPress={() => router.replace('/(tabs)')} style={{ marginVertical: 28, padding: 12 }}><T style={{ textAlign: 'center' }} color={c.textDim}>{copy.back}</T></Pressable>
  </View></Screen>;
}
function Action({ label, onPress, disabled = false, tone }: { label: string; onPress: () => void; disabled?: boolean; tone?: 'pink' }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.action, tone === 'pink' && { backgroundColor: pink }, { opacity: disabled ? 0.5 : 1 }]}><T color="#000" style={{ fontSize: 16, fontWeight: '700', textAlign: 'center' }}>{label}</T></Pressable>;
}
const s = StyleSheet.create({
  eventImage: { width: 72, height: 78, borderRadius: 10, backgroundColor: '#28101F' },
  container: { maxWidth: 880, width: '100%', alignSelf: 'center' }, languages: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginBottom: 12 },
  hero: { backgroundColor: '#28101F', borderRadius: 24, padding: 26, marginBottom: 20, overflow: 'hidden', borderWidth: 1, borderColor: pink },
  heroMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 28 },
  eyebrow: { fontSize: 14, letterSpacing: 1, flex: 1 }, headline: { fontFamily: Font.screamer, fontSize: 64, lineHeight: 64, marginTop: 8 }, intro: { fontSize: 17, lineHeight: 25, marginTop: 16 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 12 }, pill: { borderRadius: 24, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 12 },
  dateButton: { minWidth: 66, minHeight: 60, borderWidth: 1, borderRadius: 12, paddingHorizontal: 6, paddingVertical: 6, alignItems: 'center', justifyContent: 'center' },
  dayDot: { height: 5, width: 5, borderRadius: 3, marginTop: 4 },
  navigation: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 20 }, nav: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 14, padding: 16, minWidth: '45%', flexGrow: 1 },
  body: { fontSize: 16, lineHeight: 25, marginTop: 12 }, meta: { fontSize: 14, lineHeight: 22, marginVertical: 6 },
  action: { minHeight: 48, justifyContent: 'center', padding: 16, borderRadius: 12, backgroundColor: turquoise, marginTop: 12 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth },
});
