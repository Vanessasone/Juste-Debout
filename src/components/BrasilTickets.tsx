import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { T } from '@/components/ui';
import { Radius, Space } from '@/constants/brand';
import { BrasilTicketClick, trackBrasilTicketClick } from '@/lib/brasilTicketClicks';
import { useI18n } from '@/lib/i18n';

const SYMPLA_URL = 'https://bileto.sympla.com.br/event/130827';
const EVENT_DAY_END = Date.parse('2026-12-05T00:00:00-03:00');

const copy = {
  pt: {
    date: '4 de dezembro de 2026',
    format: 'Seletiva oficial de street dance',
    details: 'Ingressos para a competição na Arena Dicró, no Rio de Janeiro. A Sympla gerencia a compra e a emissão dos ingressos.',
    explore: 'Ver ingressos',
    book: 'Comprar na Sympla',
    ended: 'Evento encerrado',
  },
  fr: {
    date: '4 décembre 2026',
    format: 'Présélection officielle de street dance',
    details: 'Billets pour la compétition à l’Arena Dicró à Rio de Janeiro. L’achat et l’émission des billets se font sur Sympla.',
    explore: 'Voir les billets',
    book: 'Réserver sur Sympla',
    ended: 'Événement terminé',
  },
  en: {
    date: '4 December 2026',
    format: 'Official street dance qualifier',
    details: 'Tickets for the competition at Arena Dicró in Rio de Janeiro. Sympla handles purchases and issues tickets.',
    explore: 'View tickets',
    book: 'Book on Sympla',
    ended: 'Event ended',
  },
};

type BrasilTicketsProps =
  | { details: true; source?: never }
  | { details?: false; source: Exclude<BrasilTicketClick, 'sympla'> };

export function BrasilTickets({ details = false, source }: BrasilTicketsProps) {
  const { locale } = useI18n();
  const language = locale.split('-')[0];
  const labels = language === 'pt' ? copy.pt : language === 'fr' ? copy.fr : copy.en;
  const ended = Date.now() >= EVENT_DAY_END;

  if (ended && !details) return null;

  return (
    <View style={[styles.card, details && styles.details]}>
      <View style={styles.posterFrame}>
        <Image
          source={require('../../assets/images/juste-debout-rio-2026.jpg')}
          accessible={false}
          resizeMode="contain"
          style={styles.poster}
        />
      </View>
      <T variant="label" color="#B5FC44">{labels.format}</T>
      <T variant={details ? 'title' : 'h2'} color="#FFFFFF" style={styles.title}>
        Juste Debout Brasil
      </T>
      <View style={styles.date}>
        <Ionicons name="location-outline" size={17} color="#B5FC44" />
        <T variant="small" color="#E5E9DE" style={styles.dateText}>
          Rio de Janeiro · Arena Dicró · {labels.date}
        </T>
      </View>
      {details && <T color="#E5E9DE" style={styles.description}>{labels.details}</T>}
      {ended ? (
        <T variant="label" color="#B5FC44">{labels.ended}</T>
      ) : (
        <Link href={details ? SYMPLA_URL : '/brasil'} asChild
          onPress={() => trackBrasilTicketClick(source ?? 'sympla')}>
          <Pressable accessibilityRole="link" style={styles.button}>
            <Ionicons name="ticket-outline" size={20} color="#152114" />
            <T variant="label" color="#152114">{details ? labels.book : labels.explore}</T>
          </Pressable>
        </Link>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#17291F',
    borderColor: '#486248',
    borderWidth: 1,
    borderRadius: Radius.xl,
    overflow: 'hidden',
    padding: Space.lg,
    marginVertical: Space.md,
    gap: 10,
  },
  details: {
    width: '100%',
    maxWidth: 740,
    alignSelf: 'center',
    paddingVertical: 32,
  },
  posterFrame: {
    width: '100%',
    aspectRatio: 1536 / 828,
    maxWidth: 740,
    alignSelf: 'center',
    borderRadius: Radius.md,
    overflow: 'hidden',
  },
  poster: { width: '100%', height: '100%' },
  title: { marginTop: 2 },
  date: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dateText: { flexShrink: 1 },
  description: { marginVertical: Space.sm, maxWidth: 500 },
  button: {
    backgroundColor: '#B5FC44',
    borderRadius: Radius.xl,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    minHeight: 48,
    gap: 8,
    marginTop: 6,
  },
});
