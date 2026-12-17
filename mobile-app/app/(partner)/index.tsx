import React, { useMemo, useState } from 'react';
import { View, Image, Pressable, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Feather from '@expo/vector-icons/Feather';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { Avatar } from '../../components/Avatar';
import { PressableScale, Reveal } from '../../components/motion';
import { UpdateDetailModal } from '../../components/partner/UpdateDetailModal';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../hooks/useAuth';
import { usePartnerDashboard } from '../../hooks/usePartner';
import { useNotificationFeed } from '../../hooks/useNotificationFeed';
import { BRAND, type Palette } from '../../lib/theme';
import type { PartnerDashboard, PartnerDashboardUpdate } from '../../api/partner';

/** Figma "Her Latest Updates" card colours, in order. */
const CARD_COLORS = [
  { bg: '#FBD9F1', pill: '#CF7DAD' },
  { bg: '#FDE791', pill: '#C9A23D' },
  { bg: '#C7F0EC', pill: '#4FA89D' },
  { bg: '#B4C0FC', pill: '#5E6FD1' },
];

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

/** Figma "Her Fetal Development": week track (16W..24W around her week) with the current knob and a next arrow. */
function JourneyCard({ status, week, styles }: { status: PartnerDashboard['inviter']['status']; week: number; styles: Styles }) {
  const recovering = status === 'newMom';
  const base = Math.max(week - 6, 0);
  const labels = [0, 1, 2, 3, 4].map((i) => base + i * 2);
  const span = labels[4] - base || 1;
  const progress = Math.min(Math.max((week - base) / span, 0), 1);
  // Pregnant: the baby this week. After birth: her recovery timeline.
  const open = () => router.push((recovering ? '/partner/pregnancy-updates' : '/partner/baby') as any);

  return (
    <PressableScale style={styles.journeyCard} onPress={open} accessibilityRole="button"
      accessibilityLabel={recovering ? 'Her recovery journey' : `Her fetal development, week ${week}`}>
      <Image source={require('../../assets/images/partner-pregnant.webp')} style={StyleSheet.absoluteFill} resizeMode="cover" />
      <LinearGradient colors={['rgba(0,0,0,0.05)', 'rgba(0,0,0,0.55)']} locations={[0.25, 0.95]} style={StyleSheet.absoluteFill} />
      <View style={styles.journeyTopic}>
        <View style={styles.journeyIconCircle}>
          <Feather name="heart" size={16} color="#000000" />
        </View>
        <HelixaText style={styles.journeyTitle} weight="black">
          {recovering ? 'Her Recovery Journey' : 'Her Fetal Development'}
        </HelixaText>
      </View>

      <View style={styles.journeyTrackSection}>
        <View style={styles.journeyLabelsRow}>
          {labels.map((w) => (
            <HelixaText key={w} style={styles.journeyLabel} weight="bold">{w}W</HelixaText>
          ))}
        </View>
        <View style={styles.journeyTrack}>
          <View style={[styles.journeyFill, { width: `${progress * 100}%` }]} />
          <View style={[styles.journeyDot, { left: `${progress * 100}%` }]}>
            <View style={styles.journeyDotInner} />
          </View>
          <View style={styles.journeyNextButton}>
            <Feather name="chevron-right" size={12} color="#FFFFFF" />
          </View>
        </View>
      </View>
    </PressableScale>
  );
}

export default function PartnerHome() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { user } = useAuth();
  const { data, error, refetch, isRefetching } = usePartnerDashboard();
  const { unread } = useNotificationFeed();
  const firstName = (user?.name || '').split(' ')[0] || 'there';
  const herName = data?.inviter.name?.split(' ')[0] ?? 'She';
  const [selected, setSelected] = useState<{ update: PartnerDashboardUpdate; colors: { bg: string; pill: string } } | null>(null);
  // Her week is part of the updates she chooses to share.
  const tracking = !!data?.sharing.updates && data.inviter.week != null && (data.inviter.status === 'pregnant' || data.inviter.status === 'newMom');

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={BRAND.pink} />}>
        <Reveal index={0}>
          <View style={styles.header}>
            <Pressable onPress={() => router.push('/(partner)/profile' as any)} accessibilityLabel="Your account">
              <Avatar uri={user?.profilePicture || null} name={user?.name || 'You'} style={styles.avatar} />
            </Pressable>
            <Pressable style={styles.bellButton} onPress={() => router.push('/partner/notifications' as any)}
              accessibilityRole="button" accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
              <Feather name="bell" size={18} color={colors.text} />
              {!!unread && <View style={styles.bellBadge} />}
            </Pressable>
          </View>
        </Reveal>

        <Reveal index={1}>
          <CalText style={styles.greeting}>{greeting()}, {firstName}</CalText>
          <HelixaText style={styles.subGreeting}>Stay connected to her journey.</HelixaText>
        </Reveal>

        {error ? (
          <Reveal index={2}>
            <View style={styles.notice}>
              <Feather name="wifi-off" size={18} color={colors.textSecondary} />
              <HelixaText style={styles.noticeText}>
                {(error as any)?.response?.status === 404
                  ? "You're not connected to anyone right now. She can invite you again from her LONI app."
                  : "Couldn't load her journey. Pull down to try again."}
              </HelixaText>
            </View>
          </Reveal>
        ) : null}

        {tracking && (
          <Reveal index={2}>
            <JourneyCard status={data!.inviter.status} week={data!.inviter.week!} styles={styles} />
          </Reveal>
        )}

        {data && !data.sharing.updates && (
          <Reveal index={3}>
            <View style={styles.notice}>
              <Feather name="lock" size={18} color={colors.textSecondary} />
              <HelixaText style={styles.noticeText}>{herName} isn’t sharing pregnancy updates with you right now.</HelixaText>
            </View>
          </Reveal>
        )}

        {!!data?.updates.length && (
          <Reveal index={4}>
            <View style={styles.updatesSection}>
              <View style={styles.updatesHeader}>
                <CalText style={styles.updatesHeading}>Her Latest Updates</CalText>
                <Pressable hitSlop={8} onPress={() => router.push('/partner/pregnancy-updates' as any)}>
                  <HelixaText weight="bold" style={styles.seeAll}>See all</HelixaText>
                </Pressable>
              </View>
              <View style={styles.updatesGrid}>
                {data.updates.map((u, i) => {
                  const cardColors = CARD_COLORS[i % CARD_COLORS.length];
                  return (
                    <PressableScale
                      key={u.week}
                      style={[styles.updateCard, { backgroundColor: cardColors.bg }]}
                      onPress={() => setSelected({ update: u, colors: cardColors })}
                      accessibilityRole="button"
                      accessibilityLabel={`Week ${u.week}: ${u.title}`}>
                      <Image source={require('../../assets/images/partner-fetus.webp')} style={styles.updateFetus} />
                      <View style={[styles.updatePill, { backgroundColor: cardColors.pill }]}>
                        <HelixaText style={styles.updatePillText} weight="bold">Week {u.week}</HelixaText>
                      </View>
                      <HelixaText style={styles.updateTitle} weight="black">{u.title}</HelixaText>
                      <View style={styles.updateExpand}>
                        <Feather name="arrow-right" size={14} color="#000" style={styles.updateExpandIcon} />
                      </View>
                    </PressableScale>
                  );
                })}
              </View>
            </View>
          </Reveal>
        )}
      </ScrollView>

      <UpdateDetailModal
        visible={!!selected}
        update={selected?.update ?? null}
        colors={selected?.colors ?? CARD_COLORS[0]}
        onClose={() => setSelected(null)}
      />
    </SafeAreaView>
  );
}

type Styles = ReturnType<typeof makeStyles>;

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg },
    scroll: { paddingHorizontal: 21, paddingTop: 8, paddingBottom: 140 },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
    avatar: { width: 43, height: 43, borderRadius: 22 },
    bellButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' },
    bellBadge: {
      position: 'absolute', top: 10, right: 11, width: 9, height: 9, borderRadius: 4.5,
      backgroundColor: '#FA3532', borderWidth: 1.5, borderColor: c.surface,
    },
    greeting: { fontSize: 24, lineHeight: 30, color: c.text, marginBottom: 6 },
    subGreeting: { fontSize: 15, color: c.textSecondary, marginBottom: 20 },

    notice: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: c.surface, borderRadius: 14, padding: 16, marginBottom: 16 },
    noticeText: { flex: 1, fontSize: 14, color: c.textSecondary, lineHeight: 20 },

    journeyCard: { height: 232, borderRadius: 23, overflow: 'hidden', marginBottom: 24, justifyContent: 'space-between' },
    journeyTopic: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingTop: 20 },
    journeyTrackSection: { paddingHorizontal: 18, paddingBottom: 18 },
    journeyIconCircle: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
    journeyTitle: { fontSize: 16, color: '#FFFFFF', flex: 1, maxWidth: 160 },
    journeyLabelsRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
    journeyLabel: { fontSize: 12, color: '#FFFFFF' },
    journeyTrack: { height: 24, borderRadius: 64, backgroundColor: 'rgba(255,255,255,0.52)', justifyContent: 'center', overflow: 'visible' },
    journeyFill: { height: 24, borderRadius: 64, backgroundColor: BRAND.pink },
    journeyDot: {
      position: 'absolute', top: 0.5, width: 23, height: 23, borderRadius: 11.5,
      backgroundColor: '#FFFFFF', marginLeft: -11.5, alignItems: 'center', justifyContent: 'center',
    },
    journeyDotInner: { width: 6, height: 6, borderRadius: 3, backgroundColor: BRAND.pink },
    journeyNextButton: {
      position: 'absolute', top: 1.5, right: 1, width: 21, height: 21, borderRadius: 10.5,
      backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center',
    },

    updatesSection: { marginBottom: 24 },
    updatesHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
    updatesHeading: { fontSize: 19, color: c.text },
    seeAll: { color: BRAND.pink, fontSize: 13 },
    updatesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    updateCard: { width: '48%', height: 161, borderRadius: 28, padding: 18, justifyContent: 'flex-end', overflow: 'hidden' },
    updateFetus: { position: 'absolute', top: -12, right: -26, width: 152, height: 152, resizeMode: 'contain' },
    updatePill: { alignSelf: 'flex-start', borderRadius: 62, paddingHorizontal: 11, paddingVertical: 7, marginBottom: 12 },
    updatePillText: { fontSize: 11, color: '#FFFFFF' },
    updateTitle: { fontSize: 16, color: '#000000', lineHeight: 20 },
    updateExpand: {
      position: 'absolute', top: 16, right: 16, width: 36, height: 36, borderRadius: 18,
      backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
      shadowColor: '#000', shadowOpacity: 0.13, shadowOffset: { width: 0, height: 4 }, shadowRadius: 2, elevation: 3,
    },
    updateExpandIcon: { transform: [{ rotate: '-45deg' }] },
  });
