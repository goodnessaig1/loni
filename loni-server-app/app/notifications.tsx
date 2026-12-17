import React, { useEffect } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { formatDistanceToNow } from 'date-fns';
import { CalText } from '../components/CalText';
import { HelixaText } from '../components/HelixaText';
import { ScreenHeader } from '../components/ScreenHeader';
import { Reveal, RevealList } from '../components/motion';
import { useNotifications, useMarkNotificationsRead } from '../hooks/useNotifications';
import type { AppNotification } from '../api/notifications';

/** "about 2 hours ago · 11:24 AM" */
function whenLabel(iso: string | null | undefined): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return `${formatDistanceToNow(d, { addSuffix: true })} · ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  } catch {
    return '';
  }
}

function EventCard({ notification }: { notification: AppNotification }) {
  return (
    <View style={styles.eventCard}>
      <CalText style={styles.eventTitle}>{notification.title}</CalText>
      <HelixaText style={styles.eventBody} weight="bold">{notification.body}</HelixaText>
      <HelixaText style={styles.eventTime} weight="bold">{whenLabel(notification.created_at)}</HelixaText>
    </View>
  );
}

/** Notification Centre (GET /users/notifications). */
export default function NotificationsScreen() {
  const { data } = useNotifications();
  const { mutate: markRead } = useMarkNotificationsRead();
  const notifications = data?.notifications ?? [];

  useEffect(() => {
    if (data && data.unread_count > 0) markRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.unread_count]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Reveal index={0}>
        <ScreenHeader title="Notification centre" />
      </Reveal>

      {notifications.length === 0 ? (
        <Reveal index={1} style={{ flex: 1 }}>
          <View style={styles.empty}>
            <View style={styles.emptyIconCircle}>
              <Feather name="bell" size={28} color="#D62D88" />
            </View>
            <CalText style={styles.emptyTitle}>All quiet for now</CalText>
            <HelixaText style={styles.emptySubtext}>You&apos;ll see it here the moment something needs your attention.</HelixaText>
          </View>
        </Reveal>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <Reveal index={1}>
            <HelixaText style={styles.sectionLabel} weight="bold">Recent</HelixaText>
          </Reveal>
          <View style={styles.list}>
            {notifications.map((n, i) => (
              <RevealList key={n.id} index={i}>
                <EventCard notification={n} />
              </RevealList>
            ))}
          </View>
          <Reveal index={2}>
            <View style={styles.caughtUp}>
              <Feather name="check" size={20} color="#000000" />
              <HelixaText style={styles.caughtUpText} weight="bold">You&apos;re all caught up</HelixaText>
            </View>
          </Reveal>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  scroll: { paddingHorizontal: 21, paddingTop: 24, paddingBottom: 60 },
  sectionLabel: { fontSize: 16, color: '#000000', marginBottom: 22 },
  list: { gap: 11, marginBottom: 41 },
  eventCard: {
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#EDEFF2', borderRadius: 11,
    padding: 18, gap: 4,
    shadowColor: '#101828', shadowOpacity: 0.05, shadowOffset: { width: 0, height: 1 }, shadowRadius: 2, elevation: 1,
  },
  eventTitle: { fontSize: 16, color: '#000000' },
  eventBody: { fontSize: 15, color: '#848484', marginTop: 2 },
  eventTime: { fontSize: 13, color: '#848484', marginTop: 4 },
  caughtUp: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  caughtUpText: { fontSize: 15, color: '#000000' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, paddingBottom: 80 },
  emptyIconCircle: {
    width: 76, height: 76, borderRadius: 38, backgroundColor: '#FDF2F8',
    alignItems: 'center', justifyContent: 'center', marginBottom: 20,
  },
  emptyTitle: { fontSize: 20, color: '#000000', marginBottom: 10, textAlign: 'center' },
  emptySubtext: { fontSize: 14, color: '#6B7280', textAlign: 'center', lineHeight: 21 },
});
