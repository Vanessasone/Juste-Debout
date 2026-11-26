import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { T } from '@/components/ui';
import { Radius, Space } from '@/constants/brand';
import { BrasilTicketClick, trackBrasilTicketClick } from '@/lib/brasilTicketClicks';
import { useI18n } from '@/lib/i18n';

const COMPETITION_URL = 'https://bileto.sympla.com.br/event/130827';
const WORKSHOPS_URL = 'https://bileto.sympla.com.br/event/130826';
const WORKSHOPS_END = Date.parse('2026-12-03T00:00:00-03:00');
const EVENT_DAY_END = Date.parse('2026-12-05T00:00:00-03:00');

const copy = {
  pt: {
    competitionDate: '4 de dezembro de 2026',
    workshopsDate: '1 e 2 de dezembro de 2026',
    format: 'Competição e workshops de street dance',
    competition: 'Competição',
    workshops: 'Workshops',
    details: 'A compra e a emissão dos ingressos são feitas pela Sympla.',
    explore: 'Ver ingressos',
    competitionBooking: 'Comprar ingressos da competição',
    workshopsBooking: 'Reservar workshops',
    ended: 'Evento encerrado',
  },
  fr: {
    competitionDate: '4 décembre 2026',
    workshopsDate: '1er et 2 décembre 2026',
    format: 'Compétition et workshops de street dance',
    competition: 'Compétition',
    workshops: 'Workshops',
    details: 'L’achat et l’émission des billets se font sur Sympla.',
    explore: 'Voir les billets',
    competitionBooking: 'Réserver la compétition',
    workshopsBooking: 'Réserver les workshops',
    ended: 'Événement terminé',
  },
  en: {
    competitionDate: '4 December 2026',
    workshopsDate: '1 and 2 December 2026',
    format: 'Street dance competition and workshops',
    competition: 'Competition',
    workshops: 'Workshops',
    details: 'Sympla handles purchases and issues tickets.',
    explore: 'View tickets',
    competitionBooking: 'Book competition tickets',
    workshopsBooking: 'Book workshops',
    ended: 'Event ended',
  },
};

type BrasilTicketsProps =
  | { details: true; source?: never }
  | { details?: false; source: Exclude<BrasilTicketClick, 'sympla' | 'sympla_workshops'> };

export function BrasilTickets(props: BrasilTicketsProps) {
  const { details } = props;
  const { locale } = useI18n();
  const language = locale.split('-')[0];
  const labels = language === 'pt' ? copy.pt : language === 'fr' ? copy.fr : copy.en;
  const now = Date.now();
  const ended = now >= EVENT_DAY_END;
  const bookings = [
    { source: 'sympla_workshops', title: labels.workshops, date: labels.workshopsDate, label: labels.workshopsBooking, url: WORKSHOPS_URL, ended: now >= WORKSHOPS_END },
    { source: 'sympla', title: labels.competition, date: labels.competitionDate, label: labels.competitionBooking, url: COMPETITION_URL, ended },
  ] as const;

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
          Rio de Janeiro · Arena Dicró
        </T>
      </View>
      {details ? (
        <>
          <T color="#E5E9DE" style={styles.description}>{labels.details}</T>
          <View style={styles.bookings}>
            {bookings.map((booking) => (
              <View key={booking.source} style={styles.booking}>
                <T variant="h3" color="#FFFFFF">{booking.title}</T>
                <T variant="small" color="#E5E9DE">{booking.date}</T>
                {booking.ended ? (
                  <T variant="small" color="#E5E9DE">{labels.ended}</T>
                ) : (
                  <Link href={booking.url} asChild onPress={() => trackBrasilTicketClick(booking.source)}>
                    <Pressable accessibilityRole="link" style={styles.button}>
                      <T variant="label" color="#152114" style={styles.buttonText}>{booking.label}</T>
                    </Pressable>
                  </Link>
                )}
              </View>
            ))}
          </View>
        </>
      ) : (
        <Link href="/brasil" asChild onPress={() => trackBrasilTicketClick(props.source)}>
          <Pressable accessibilityRole="link" style={styles.button}>
            <Ionicons name="ticket-outline" size={20} color="#152114" />
            <T variant="label" color="#152114" style={styles.buttonText}>{labels.explore}</T>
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
  bookings: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  booking: {
    flexGrow: 1,
    flexBasis: 250,
    borderWidth: 1,
    borderColor: '#486248',
    borderRadius: Radius.lg,
    padding: Space.md,
    gap: 8,
  },
  buttonText: { flexShrink: 1 },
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
