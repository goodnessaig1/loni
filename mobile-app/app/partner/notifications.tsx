import React, { useEffect, useMemo } from 'react';
import { View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { PressableScale, Reveal, RevealList } from '../../components/motion';
import { PartnerHeader } from '../../components/partner/PartnerHeader';
import { useTheme } from '../../context/ThemeContext';
import { useMarkNotificationsRead, useNotificationFeed, type AppNotification } from '../../hooks/useNotificationFeed';
import { partnerTargetFor } from '../../lib/partnerEvents';
import { relativeTime } from '../../lib/relativeTime';
import { BRAND, type Palette } from '../../lib/theme';

type Styles = ReturnType<typeof makeStyles>;

/** "4h · 9:02 AM" */
function whenLabel(iso: string | null): string {
  if (!iso) return '';
  const clock = new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return `${relativeTime(iso)} · ${clock}`;
}

function EventCard({ notification, styles }: { notification: AppNotification; styles: Styles }) {
  const target = partnerTargetFor(notification.type);
  return (
    <PressableScale style={styles.eventCard} disabled={!target} onPress={() => target && router.push(target as any)}>
      <CalText style={styles.eventTitle}>{notification.title}</CalText>
      <HelixaText style={styles.eventBody} weight="bold">{notification.body}</HelixaText>
      <HelixaText style={styles.eventTime} weight="bold">{whenLabel(notification.created_at)}</HelixaText>
    </PressableScale>
  );
}

/** Figma partner "Notification centre": her updates and sharing changes, newest first. */
export default function PartnerNotificationsScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { notifications, unread, isLoading, isError, refetch } = useNotificationFeed();
  const { mutate: markRead } = useMarkNotificationsRead();

  useEffect(() => {
    if (unread > 0) markRead();
  }, [unread, markRead]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Reveal index={0}>
        <PartnerHeader title="Notification centre" />
      </Reveal>

      {notifications.length === 0 ? (
        !isLoading && (
          <Reveal index={1} style={styles.flex}>
            <Pressable style={styles.empty} onPress={isError ? () => refetch() : undefined} disabled={!isError}>
              <View style={styles.emptyIconCircle}>
                <Feather name={isError ? 'wifi-off' : 'bell'} size={28} color={BRAND.pink} />
              </View>
              <CalText style={styles.emptyTitle}>{isError ? "Couldn't load notifications" : 'All quiet for now'}</CalText>
              <HelixaText style={styles.emptySubtext}>
                {isError ? 'Check your connection, then tap to try again.' : 'You’ll see it here the moment she shares something new with you.'}
              </HelixaText>
            </Pressable>
          </Reveal>
        )
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <Reveal index={1}>
            <HelixaText style={styles.sectionLabel} weight="bold">Recent</HelixaText>
          </Reveal>
          <View style={styles.list}>
            {notifications.map((n, i) => (
              <RevealList key={n.id} index={i}>
                <EventCard notification={n} styles={styles} />
              </RevealList>
            ))}
          </View>
          <Reveal index={2}>
            <View style={styles.caughtUp}>
              <Feather name="check" size={20} color={colors.text} />
              <HelixaText style={styles.caughtUpText} weight="bold">You’re all caught up</HelixaText>
            </View>
          </Reveal>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg },
    flex: { flex: 1 },
    scroll: { paddingHorizontal: 21, paddingTop: 16, paddingBottom: 60 },
    sectionLabel: { fontSize: 16, color: c.text, marginBottom: 22 },
    list: { gap: 11, marginBottom: 41 },
    eventCard: {
      backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 11, padding: 18, gap: 4,
      shadowColor: '#101828', shadowOpacity: 0.05, shadowOffset: { width: 0, height: 1 }, shadowRadius: 2, elevation: 1,
    },
    eventTitle: { fontSize: 16, color: c.text },
    eventBody: { fontSize: 15, color: '#848484', marginTop: 2 },
    eventTime: { fontSize: 13, color: '#848484', marginTop: 4 },
    caughtUp: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
    caughtUpText: { fontSize: 15, color: c.text },
    empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, paddingBottom: 80 },
    emptyIconCircle: { width: 76, height: 76, borderRadius: 38, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
    emptyTitle: { fontSize: 20, color: c.text, marginBottom: 10, textAlign: 'center' },
    emptySubtext: { fontSize: 14, color: c.textSecondary, textAlign: 'center', lineHeight: 21 },
  });
