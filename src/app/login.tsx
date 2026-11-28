import { usePasswordResetText } from '@/lib/passwordResetText';
import { useCustomerText } from '@/lib/customerText';
import { LanguagePicker } from '@/components/LanguagePicker';
/**
 * Écran Connexion / Inscription — Juste Debout.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState, useMemo, useRef, type FormEvent } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Vitruve, Wordmark } from '@/components/Logo';
import { T } from '@/components/ui';
import { JD_TAGLINE, Radius, Space } from '@/constants/brand';
import { ThemeColors } from '@/constants/theme';
import { useT, useI18n, LANGUAGES } from '@/lib/i18n';
import { useColors } from '@/lib/theme';
import { supabase } from '@/lib/supabase';
import { readTicketDraft, TicketDraft } from '@/lib/ticketPurchase';

type Mode = 'signin' | 'signup';

export default function Login() {
  const { recover, lang, mode: requestedMode, returnTo } = useLocalSearchParams<{ recover?: string; lang?: string; mode?: string; returnTo?: string }>();
  const { locale, setLocale } = useI18n();
  const cruiseLogin = returnTo === 'cruise';
  const fr = locale === 'fr';
  const callback = cruiseLogin ? 'https://justedeboutapp.com/auth-callback?returnTo=cruise' : 'https://justedeboutapp.com/auth-callback';
  useEffect(() => { if (lang && LANGUAGES.some(l => l.code === lang)) void setLocale(lang); }, [lang, setLocale]);
  const purchase = recover === '1';
  const [draft, setDraft] = useState<TicketDraft | null>(null);
  useEffect(() => { if (purchase) void readTicketDraft().then(setDraft); }, [purchase]);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const ct = useCustomerText();
  const pr = usePasswordResetText();
  const styles = useMemo(() => makeStyles(c), [c]);
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode>(requestedMode === 'signin' ? 'signin' : 'signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const emailInput = useRef<TextInput>(null);
  const readEmail = () => readLoginField(emailInput.current, email).trim().toLowerCase();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const responseY = useRef(0);
  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    if (!error && !info) return;
    const frame = requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: Math.max(0, responseY.current - 24), animated: true }));
    return () => cancelAnimationFrame(frame);
  }, [error, info]);

  const [resendAfter, setResendAfter] = useState(0);
  const [cruiseLinkAfter, setCruiseLinkAfter] = useState(0);
  const sendCruiseLink = async () => {
    if (loading) return;
    const address = readEmail();
    setError(null); setInfo(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { setError(pr('invalidEmail')); return; }
    if (Date.now() < cruiseLinkAfter) { setError(pr('cooldown')); return; }
    setLoading(true);
    try {
      if (typeof window !== 'undefined') window.sessionStorage.setItem('jd_cruise_auth_pending', '1');
      const { error } = await supabase.auth.signInWithOtp({
        email: address,
        options: { shouldCreateUser: false, emailRedirectTo: 'https://justedeboutapp.com/auth-callback' },
      });
      if (error && error.code !== 'otp_disabled' && error.code !== 'user_not_found') throw error;
      // Même réponse pour un compte existant et une adresse inconnue.
      setCruiseLinkAfter(Date.now() + 60_000);
      setInfo(fr ? 'Si cette adresse correspond à un compte, tu vas recevoir un lien. Ouvre le dernier e-mail reçu pour accéder à Cruise.' : 'If this email matches an account, a sign-in link will arrive. Open the latest email to access Cruise.');
    } catch { setError(pr('error')); }
    finally { setLoading(false); }
  };

  const resendConfirmation = async () => {
    if (loading) return;
    const address = readEmail();
    setError(null); setInfo(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { setError(pr('invalidEmail')); return; }
    if (Date.now() < resendAfter) { setError(pr('cooldown')); return; }
    setLoading(true);
    try {
      if (cruiseLogin && typeof window !== 'undefined') window.sessionStorage.setItem('jd_cruise_auth_pending', '1');
      const { error } = await supabase.auth.resend({ type: 'signup', email: address, options: { emailRedirectTo: callback } });
      if (error) throw error;
      setResendAfter(Date.now() + 60000);
      setInfo(ct('resendInfo'));
    } catch { setError(pr('error')); }
    finally { setLoading(false); }
  };

  const submit = async (webFields?: FormData) => {
    if (loading) return;
    const address = webFields ? String(webFields.get("email") ?? "").trim().toLowerCase() : readEmail();
    const submittedPassword = webFields ? String(webFields.get("password") ?? "") : password;
    setError(null);
    setInfo(null);
    if (!address || !submittedPassword) {
      setError(t('auth.missingCreds'));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { setError(pr('invalidEmail')); return; }
    if (mode === 'signup' && purchase && !name.trim()) { setError(ct('invalidContact')); return; }
    setLoading(true);
    try {
      if (mode === 'signup') {
        if (cruiseLogin && typeof window !== 'undefined') window.sessionStorage.setItem('jd_cruise_auth_pending', '1');
        const { data, error } = await supabase.auth.signUp({
          email: address,
          password: submittedPassword,
          options: {
            data: { full_name: name.trim() },
            emailRedirectTo: callback,
          },
        });
        if (error) throw error;
        // Selon les réglages Supabase, l'email peut demander une confirmation.
        if (!data.session) {
          setInfo(ct('signupInfo'));
          setMode('signin');
        } else if (cruiseLogin) {
          router.replace('/cruise');
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: address,
          password: submittedPassword,
        });
        if (error) throw error;
        if (!data.session?.user) throw new Error('jd_session_missing');
        if (cruiseLogin) router.replace('/cruise');
      }
      // Le garde d’auth conserve la récupération des billets pour la connexion générale.
    } catch (e: any) {
      const message = e?.message ?? '';
      setError(message === 'jd_session_missing'
        ? (fr ? 'La session n’a pas pu être ouverte. Réessaie ou utilise la connexion par e-mail.' : 'We could not start your session. Try again or sign in by email.')
        : /failed to fetch|network|load failed|timeout/i.test(message)
          ? (fr ? 'La connexion au serveur a échoué. Vérifie ta connexion Internet et réessaie.' : 'Could not reach the server. Check your internet connection and try again.')
          : traduireErreur(message, t));
    } finally {
      setLoading(false);
    }
  };

  const submitLabel = mode === 'signup' ? t('auth.createAccount') : t('auth.doSignin');
  const fields = (
    <View style={{ marginTop: Space.md, gap: Space.md }}>
      {mode === 'signup' && (
        <Field
          icon="person"
          placeholder={t('auth.name')}
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
        />
      )}
      <Field
        icon="mail"
        placeholder={t('auth.email')}
        inputRef={emailInput}
        webName="email"
        value={Platform.OS === 'web' ? undefined : email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoComplete={mode === 'signin' ? 'username' : 'email'}
        autoCorrect={false}
        autoCapitalize="none"
      />
      <Field
        icon="lock-closed"
        placeholder={t('auth.password')}
        webName="password"
        value={Platform.OS === 'web' ? undefined : password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
        autoCapitalize="none"
      />
    </View>
  );

  return (
    <View style={styles.root}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            styles.scroll,
            { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 30 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <LanguagePicker />
          {/* Marque */}
          <View style={{ alignItems: 'center' }}>
            <Vitruve size={72} color={c.accent} />
            <View style={{ marginTop: Space.lg }}>
              <Wordmark height={30} color={c.text} />
            </View>
            <T variant="caption" color={c.accent} style={{ marginTop: 10, textAlign: 'center' }}>
              {JD_TAGLINE}
            </T>
          </View>


          {/* Titre */}
          <T variant="title" color={c.text} style={{ marginTop: Space.xxxl, fontSize: 30 }}>
            {purchase ? ct('recover') : mode === 'signup' ? t('auth.signupTitle') : t('auth.signinTitle')}
          </T>
          <T variant="small" color={c.textDim} style={{ marginTop: 6 }}>
            {purchase ? ct('guestLogin') : mode === 'signup' ? t('auth.signupSub') : t('auth.signinSub')}
          </T>

          {cruiseLogin ? <T variant="small" color={c.accent} style={{ marginTop: Space.md }}>Juste Debout Cruise · Brasil 2026</T> : <Pressable accessibilityRole="button" onPress={() => router.replace('/billetterie')} style={{ marginTop: Space.md }}><T variant="small" color={c.accent}>{purchase ? ct('edit') : ct('guestBuy')}</T></Pressable>}

          {/* Sélecteur */}
          <View style={styles.toggle}>
            {(['signup', 'signin'] as Mode[]).map((m) => (
              <Pressable
                key={m}
                onPress={() => {
                  setMode(m);
                  setError(null);
                  setInfo(null);
                }}
                style={[styles.toggleBtn, mode === m && styles.toggleActive]}>
                <T
                  variant="label"
                  color={mode === m ? c.black : c.textDim}>
                  {m === 'signup' ? t('auth.signup') : t('auth.signin')}
                </T>
              </Pressable>
            ))}
          </View>

          {Platform.OS === 'web' ? (
            <form method="post" noValidate onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              void submit(new FormData(event.currentTarget));
            }}>
              {fields}
              <button type="submit" disabled={loading} style={{
                width: '100%', minHeight: 52, marginTop: Space.xl, border: 0,
                borderRadius: Radius.pill, backgroundColor: c.primary, color: c.black,
                fontSize: 15, fontWeight: 700, cursor: loading ? 'wait' : 'pointer',
                opacity: loading ? 0.7 : 1,
              }}>
                {submitLabel}
              </button>
            </form>
          ) : fields}

          {cruiseLogin && mode === 'signin' && Platform.OS === 'web' && (
            <Pressable accessibilityRole="button" disabled={loading} onPress={() => void sendCruiseLink()} style={{ marginTop: 16, minHeight: 48, padding: 14, borderWidth: 1, borderColor: c.accent, borderRadius: 14, alignItems: 'center' }}>
              <T color={c.accent}>{fr ? 'Recevoir un lien de connexion par e-mail' : 'Email me a sign-in link'}</T>
            </Pressable>
          )}
          <Pressable accessibilityRole="button" onPress={() => router.push(cruiseLogin ? '/forgot-password?returnTo=cruise' : '/forgot-password')} style={{ paddingVertical: 16, alignItems: 'center' }}><T variant="small" color={c.accent}>{pr('forgot')}</T></Pressable>

          <Pressable accessibilityRole="button" disabled={loading} onPress={() => void resendConfirmation()} style={{ paddingVertical: 16, alignItems: 'center' }}><T variant="small" color={c.accent}>{ct('resendConfirmation')}</T></Pressable>

          <View onLayout={event => { responseY.current = event.nativeEvent.layout.y; }}>
          {error && (
            <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.alert}>
              <Ionicons name="alert-circle" size={16} color={c.danger} />
              <T variant="small" color={c.danger} style={{ flex: 1, marginLeft: 8 }}>
                {error}
              </T>
            </View>
          )}
          {info && (
            <View style={[styles.alert, { borderColor: c.primary }]}>
              <Ionicons name="checkmark-circle" size={16} color={c.accent} />
              <T variant="small" color={c.accent} style={{ flex: 1, marginLeft: 8 }}>
                {info}
              </T>
            </View>
          )}

          </View>

          {Platform.OS !== 'web' && <Pressable
            accessibilityRole="button"
            onPress={() => void submit()}
            disabled={loading}
            style={[styles.cta, loading && { opacity: 0.7 }]}>
            {loading ? (
              <ActivityIndicator color={c.black} />
            ) : (
              <T variant="label" color={c.black} style={{ fontSize: 15 }}>
                {submitLabel}
              </T>
            )}
          </Pressable>}

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4, marginTop: Space.xl }}>
            <T variant="caption" color={c.textMute}>
              {t('auth.terms1')}
            </T>
            <Pressable onPress={() => router.push('/legal/terms')}>
              <T variant="caption" color={c.accent}>
                {t('auth.termsCGU')}
              </T>
            </Pressable>
            <T variant="caption" color={c.textMute}>
              {t('auth.and')}
            </T>
            <Pressable onPress={() => router.push('/legal/privacy')}>
              <T variant="caption" color={c.accent}>
                {t('auth.privacy')}
              </T>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// The email-only actions also read the live field value after browser autofill.
function readLoginField(input: TextInput | null, fallback: string): string {
  if (Platform.OS !== 'web') return fallback;
  const value = (input as unknown as { value?: unknown } | null)?.value;
  return typeof value === 'string' ? value : fallback;
}

function Field(props: React.ComponentProps<typeof TextInput> & { icon: keyof typeof Ionicons.glyphMap; inputRef?: React.Ref<TextInput>; webName?: string }) {
  const { icon, inputRef, webName, ...rest } = props;
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  return (
    <View style={styles.field}>
      <Ionicons name={icon} size={18} color={c.textMute} />
      {Platform.OS === 'web' && webName ? (
        <input
          ref={inputRef as unknown as React.Ref<HTMLInputElement>}
          name={webName}
          type={rest.secureTextEntry ? 'password' : 'email'}
          autoComplete={rest.autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint={rest.secureTextEntry ? 'go' : 'next'}
          placeholder={rest.placeholder}
          aria-label={rest.placeholder}
          style={{ flex: 1, minWidth: 0, marginLeft: 10, padding: '15px 0', fontSize: 16, color: c.text, background: 'transparent', border: 0 }}
        />
      ) : <TextInput
        ref={inputRef}
        {...rest}
        placeholderTextColor={c.textMute}
        style={styles.input}
      />}
    </View>
  );
}

function traduireErreur(msg: string, t: (k: string) => string): string {
  const m = msg.toLowerCase();
  if (m.includes('invalid login')) return t('auth.errInvalid');
  if (m.includes('already registered') || m.includes('already been registered')) return t('auth.errExists');
  if (m.includes('password') && m.includes('6')) return t('auth.errPwd');
  if (m.includes('email') && m.includes('confirm')) return t('auth.errConfirm');
  return msg || t('auth.genericError');
}

const makeStyles = (c: ThemeColors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  scroll: { paddingHorizontal: Space.xl },
  toggle: {
    flexDirection: 'row',
    backgroundColor: c.surface,
    borderRadius: Radius.pill,
    padding: 4,
    marginTop: Space.xl,
    borderWidth: 1,
    borderColor: c.border,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: 11,
    alignItems: 'center',
    borderRadius: Radius.pill,
  },
  toggleActive: { backgroundColor: c.primary },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
  },
  input: {
    flex: 1,
    color: c.text,
    fontSize: 16,
    paddingVertical: 15,
    marginLeft: 10,
  },
  alert: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.danger,
    borderRadius: Radius.md,
    padding: 12,
    marginTop: Space.lg,
  },
  cta: {
    backgroundColor: c.primary,
    borderRadius: Radius.pill,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Space.xl,
    minHeight: 52,
  },
});
