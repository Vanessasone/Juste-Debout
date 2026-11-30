import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';
import { Stack, useGlobalSearchParams, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Platform } from 'react-native';

import { ArrivalAnimation } from '@/components/ArrivalAnimation';
import { TicketVisitAnalytics } from '@/components/TicketVisitAnalytics';
import { WELCOME_FLAG } from '@/app/welcome';
import { AuthProvider, useAuth } from '@/lib/auth';
import { I18nProvider } from '@/lib/i18n';
import { configureNotifications, registerPushToken } from '@/lib/push';
import { ThemeProvider, useThemeMode } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { session, initializing } = useAuth();
  const { scheme, colors } = useThemeMode();
  const segments = useSegments();
  const { recover, returnTo } = useGlobalSearchParams<{ recover?: string; returnTo?: string }>();
  const router = useRouter();

  const cruisePage = segments[0] === 'cruise';
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    for (const [rel, href] of [
      ['manifest', cruisePage ? '/cruise.webmanifest' : '/manifest.webmanifest'],
      ['apple-touch-icon', cruisePage ? '/media/cruise-brasil-icon-180.png' : '/app-icon.png'],
    ]) {
      const link = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`) ?? document.createElement('link');
      link.rel = rel;
      if (link.getAttribute('href') !== href) link.href = href;
      if (rel === 'apple-touch-icon') {
        if (cruisePage) link.sizes.value = '180x180';
        else link.removeAttribute('sizes');
      }
      if (!link.isConnected) document.head.appendChild(link);
    }
    const title = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]')
      ?? document.createElement('meta');
    title.name = 'apple-mobile-web-app-title';
    title.content = cruisePage ? 'JD Brasil' : 'Juste Debout';
    if (!title.isConnected) document.head.appendChild(title);
  }, [cruisePage]);

  useEffect(() => {
    if (initializing) return;
    let cancelled = false;
    (async () => {
      // auth-callback doit rester accessible sans session : c'est précisément
      // cette route qui crée la session après le retour Google.
      const publicRoutes = ['login', 'forgot-password', 'reset-password', 'legal', 'auth-callback', 'claim-ticket', 'shop-success', 'ticket-success', 'ticket-cancel', 'brasil', 'billetterie', 'ticket-details', 'seating-plan', 'cruise'];
      const inPublic = publicRoutes.includes(segments[0]);
      if (!session && !inPublic) {
        router.replace(segments[0] === '(tabs)' ? '/billetterie' : '/login');
        return;
      }
      if (session) {
        if (['auth-callback', 'forgot-password', 'reset-password'].includes(segments[0])) return;
        if (segments[0] === 'recover-tickets') return;
        if (segments[0] === 'login' && returnTo === 'cruise') {
          if (!cancelled) router.replace('/cruise');
          return;
        }
        if (segments[0] === 'login') {
          if (recover === '1') await AsyncStorage.setItem(WELCOME_FLAG,'1').catch(()=>{});
          if (!cancelled) router.replace('/recover-tickets');
          return;
        }
        if (['cruise','brasil','billetterie','ticket-details','tickets', 'seating-plan', 'ticket-success', 'ticket-cancel', 'shop-success'].includes(segments[0])) return;
        const pendingClaim = await AsyncStorage.getItem('jd_pending_claim_token').catch(() => null);
        if (cancelled) return;
        if (pendingClaim && segments[0] !== 'claim-ticket') {
          router.replace({ pathname: '/claim-ticket', params: { token: pendingClaim } });
          return;
        }
        // Cérémonie d'accueil une seule fois (première connexion sur l'appareil).
        const welcomed = await AsyncStorage.getItem(WELCOME_FLAG).catch(() => '1');
        if (cancelled) return;
        if (welcomed !== '1' && segments[0] !== 'welcome') {
          router.replace('/welcome');
        } else if (welcomed === '1' && (segments[0] === 'login' || segments[0] === 'welcome')) {
          router.replace('/(tabs)');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session, initializing, segments, router, recover, returnTo]);

  // PWA/web : si une nouvelle version a été déployée pendant que l'app était ouverte,
  // recharge au retour dans l'app pour éviter de conserver un ancien bundle.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        // Let Supabase finish sign-in / confirmation instead of reloading when
        // a volunteer switches between Mail and the installed web app.
        if (/^\/(?:cruise(?:-admin)?|login|auth-callback|forgot-password|reset-password)\/?$/.test(window.location.pathname)) return;
        const key = 'jd_last_refresh';
        const last = Number(sessionStorage.getItem(key) || '0');
        if (Date.now() - last > 30 * 60 * 1000) {
          sessionStorage.setItem(key, String(Date.now()));
          window.location.reload();
        }
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // Notifications : configuration + enregistrement du token à la connexion.
  useEffect(() => {
    configureNotifications();
    if (session) registerPushToken().catch(() => {});
  }, [session]);

  // Tap sur une notification de message → ouvre la conversation.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      const data = resp.notification.request.content.data as { conversationId?: string };
      if (data?.conversationId) {
        router.push({ pathname: '/chat/[id]', params: { id: data.conversationId } } as never);
      }
    });
    return () => sub.remove();
  }, [router]);

  return (
    <>
      <StatusBar style={scheme === 'light' ? 'dark' : 'light'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: 'slide_from_right',
        }}>
        <Stack.Screen name="login" />
        <Stack.Screen name="welcome" options={{ animation: 'fade' }} />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="register" />
        <Stack.Screen name="edit-profile" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="wallet" />
        <Stack.Screen name="black-card" />
        <Stack.Screen name="cruise" />
        <Stack.Screen name="cruise-admin" />
        <Stack.Screen name="scanner" />
        <Stack.Screen name="scanner-simulation" />
        <Stack.Screen name="entry-dashboard" />
        <Stack.Screen name="school" />
        <Stack.Screen name="organizer" />
        <Stack.Screen name="create-event" />
        <Stack.Screen name="legal/privacy" />
        <Stack.Screen name="legal/terms" />
        <Stack.Screen name="legal/notice" />
        <Stack.Screen name="ranking" />
        <Stack.Screen name="tour" />
        <Stack.Screen name="video" />
        <Stack.Screen name="direct" />
        <Stack.Screen name="commentator" />
        <Stack.Screen name="pronostics" />
        <Stack.Screen name="regie" />
        <Stack.Screen name="judge" />
        <Stack.Screen name="live" />
        <Stack.Screen name="bracket" />
        <Stack.Screen name="bracket-live" />
        <Stack.Screen name="companion" options={{ presentation: 'modal' }} />
        <Stack.Screen name="learning" />
        <Stack.Screen name="jobs" />
        <Stack.Screen name="hall-of-fame" />
        <Stack.Screen name="fantasy" />
        <Stack.Screen name="checkout" />
        <Stack.Screen name="shop-success" />
        <Stack.Screen name="my-orders" />
        <Stack.Screen name="seating-plan" />
        <Stack.Screen name="family-tickets" />
        <Stack.Screen name="admin-orders" />
        <Stack.Screen name="passport" />
        <Stack.Screen name="dancer/[id]" />
        <Stack.Screen name="admin-certs" />
        <Stack.Screen name="admin-events" />
        <Stack.Screen name="messages" />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="nearby" />
        <Stack.Screen name="watch" />
        <Stack.Screen name="coins" />
        <Stack.Screen name="earnings" />
        <Stack.Screen name="live-admin" />
      </Stack>
      <ArrivalAnimation />
    </>
  );
}

export default function RootLayout() {
  const [loaded, fontError] = useFonts({
    // Police d'icônes Ionicons — indispensable sur web (sinon icônes = carrés vides).
    ...Ionicons.font,
    FKScreamer: require('@/assets/fonts/FKScreamer.ttf'),
    Ticketing: require('@/assets/fonts/Ticketing.ttf'),
    AirportDot: require('@/assets/fonts/AirportDot.ttf'),
  });

  useEffect(() => {
    if (loaded || fontError || Platform.OS === 'web') SplashScreen.hideAsync();
  }, [loaded, fontError]);

  // Show the web app even if cached fonts are missing on an offline restart.
  if (!loaded && !fontError && Platform.OS !== 'web') return null;

  return (
    <SafeAreaProvider>
      <I18nProvider>
        <ThemeProvider>
          <AuthProvider>
            <RootNavigator />
            <TicketVisitAnalytics />
          </AuthProvider>
        </ThemeProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
