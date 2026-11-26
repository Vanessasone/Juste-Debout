import { Platform } from 'react-native';

export type BrasilTicketClick = 'home' | 'boxoffice' | 'tour' | 'sympla' | 'sympla_workshops';

export function trackBrasilTicketClick(source: BrasilTicketClick) {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return;

  // The click must never delay navigation or attach the visitor's session.
  void fetch(new URL('/rest/v1/brasil_ticket_clicks', url).toString(), {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ source }),
    credentials: 'omit',
    ...(Platform.OS === 'web' ? { keepalive: true, referrerPolicy: 'no-referrer' as const } : {}),
  }).catch(() => {});
}
