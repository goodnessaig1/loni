import React from 'react';
import { View, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { Image } from 'expo-image';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { useAuth } from '../../hooks/useAuth';
import { useRouter } from 'expo-router';
import { PressableScale, Reveal } from '../../components/motion';
import { InvitePartnerModal } from '../../components/profile/InvitePartnerModal';
import { useTheme } from '../../context/ThemeContext';
import { PostpartumHero, PregnantHero, RecoveryProgress, SetupHero } from '../../components/home/JourneyHero';
import { NurseTile, JournalTile, Tile } from '../../components/home/HomeTiles';
import { TodaysTip } from '../../components/home/TodaysTip';
import { PlusBanner } from '../../components/home/PlusBanner';
import { PremiumSections } from '../../components/home/PremiumSections';
import { useSubscription } from '../../hooks/useSubscription';
import { useNotificationFeed } from '../../hooks/useNotificationFeed';
import { babySize, getPregnancyProgress, tipOfTheDay } from '../../lib/pregnancy';
import { experienceOf } from '../../lib/experience';
import { useHospitals, usePostpartum, usePregnancy } from '../../hooks/useMaternal';
import { AddHospitalsPrompt } from '../../components/hospitals/AddHospitalsPrompt';
import * as SecureStore from 'expo-secure-store';
import { BRAND } from '../../lib/theme';
import { cdnImage } from '../../lib/cdnImage';

const HOSPITALS_ASKED_KEY = 'home.hospitalsAsked';

export default function HomeTab() {
  const { user } = useAuth();
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const [isInviteModalVisible, setIsInviteModalVisible] = React.useState(false);

  const { hasAccess, isLoading: subLoading } = useSubscription();
  const { unread } = useNotificationFeed();
  const experience = experienceOf(user);
  const progress = React.useMemo(() => getPregnancyProgress(user), [user]);
  const tip = React.useMemo(() => tipOfTheDay(progress?.kind), [progress?.kind]);
  // The server owns the clock maths (due date, day of recovery); the profile snapshot covers the first paint.
  const pregnancy = usePregnancy(experience === 'pregnant');
  const postpartum = usePostpartum(experience === 'postpartum');
  const heroWeek = pregnancy.data?.week ?? progress?.week ?? null;
  // Figma: the Recovery Plan tile and the support-partner pill belong to the pregnancy home only.
  const showRecoveryPlan = experience === 'pregnant' || experience === 'pregnant-setup';
  const showPartnerPill = showRecoveryPlan;
  // Once her pregnancy is set up, ask once for the hospital LONI should use in an emergency.
  const hospitals = useHospitals(experience === 'pregnant');
  const [askHospitals, setAskHospitals] = React.useState(false);
  React.useEffect(() => {
    if (experience !== 'pregnant' || !hospitals.data || hospitals.data.hospitals.length > 0) return;
    let live = true;
    SecureStore.getItemAsync(HOSPITALS_ASKED_KEY).then((v) => { if (live && !v) setAskHospitals(true); }).catch(() => {});
    return () => { live = false; };
  }, [experience, hospitals.data]);
  const closeHospitalsPrompt = () => {
    setAskHospitals(false);
    SecureStore.setItemAsync(HOSPITALS_ASKED_KEY, '1').catch(() => {});
  };
  // Never gated: the safety screens send her here too, and the server doesn't gate calls.
  const talkToNurse = () => router.push('/nurse/connecting');

  const firstName = user?.name ? user.name.split(' ')[0] : 'User';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      
      {/* Room at the end so the last card scrolls clear of the floating buttons and the tab bar. */}
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 32, paddingBottom: 260 }}>

        <Reveal index={0}>
        {/* Header: avatar (→ profile) left, notifications right */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 30 }}>
          <TouchableOpacity onPress={() => router.push('/(tabs)/profile')} accessibilityRole="button" accessibilityLabel="Your profile">
            <Image
              source={user?.profilePicture ? { uri: cdnImage(user.profilePicture, 52) } : require('../../assets/images/default-avatar.webp')}
              style={{ width: 52, height: 52, borderRadius: 26 }}
              contentFit="cover"
            />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push('/notifications')} accessibilityRole="button"
            accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
            style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="bell" size={24} color={colors.text} />
            {unread > 0 && <View style={{ position: 'absolute', top: 13, right: 14, width: 10, height: 10, backgroundColor: BRAND.pink, borderRadius: 5 }} />}
          </TouchableOpacity>
        </View>

        </Reveal>
        <Reveal index={1}>
        <View style={{ marginBottom: 30 }}>
          <CalText style={{ color: BRAND.pink, fontSize: 32, marginBottom: 4 }}>Hello</CalText>
          <HelixaText style={{ fontSize: 32, color: colors.text, marginBottom: 8 }}>{firstName} ☀️</HelixaText>
          <HelixaText style={{ fontSize: 16, color: colors.textSecondary }}>How are you feeling today?</HelixaText>
        </View>

        </Reveal>
        <Reveal index={2}>
        {experience === 'pregnant-setup' && (
          <View style={{ marginBottom: 28 }}>
            <SetupHero onPress={() => router.push('/pregnancy/setup')} />
          </View>
        )}
        {experience === 'pregnant' && heroWeek != null && (
          <View style={{ marginBottom: 28 }}>
            <PregnantHero week={heroWeek} size={pregnancy.data?.fetal?.size ?? babySize(heroWeek).replace(/^an? /, '').toLowerCase()}
              edd={pregnancy.data?.edd ?? user?.edd ?? null} onPress={() => router.push('/pregnancy-status')} />
          </View>
        )}
        {experience === 'postpartum' && (
          <View style={{ marginBottom: 28 }}>
            <PostpartumHero day={postpartum.data?.day ?? (progress?.week ?? 0) * 7} weeks={postpartum.data?.weeks ?? progress?.week ?? 0}
              onPress={() => router.push('/postpartum')} />
            {postpartum.data && (
              <RecoveryProgress day={postpartum.data.recovery_day} total={postpartum.data.recovery_total} colors={colors} />
            )}
          </View>
        )}

        </Reveal>
        <Reveal index={3}>
        <TodaysTip tip={tip} />

        </Reveal>
        <Reveal index={4}>
        <HelixaText style={{ fontSize: 16, color: colors.textSecondary, fontWeight: 'bold', marginBottom: 16 }}>What do you need?</HelixaText>

        {showRecoveryPlan ? (
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <View style={{ flex: 1, gap: 16 }}>
              <JournalTile onPress={() => router.push('/journal')} />
              <Tile title="Recovery Plan" color={BRAND.recoveryPink} art={require('../../assets/images/plan.webp')} onPress={() => router.push('/recovery')} />
            </View>
            <View style={{ flex: 1 }}>
              <NurseTile tall onPress={talkToNurse} />
            </View>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <View style={{ flex: 1 }}><JournalTile onPress={() => router.push('/journal')} /></View>
            <View style={{ flex: 1 }}><NurseTile onPress={talkToNurse} /></View>
          </View>
        )}

        </Reveal>
        <Reveal index={5}>
        {/* Free mothers are offered the trial; members get their care tools right here. */}
        {!subLoading && (hasAccess ? <PremiumSections /> : (
          <View style={{ marginTop: 24 }}>
            <PlusBanner onPress={() => router.push('/subscribe')} />
          </View>
        ))}

        </Reveal>
      </ScrollView>
      
      {/* Always on screen: floats above the tab bar (bottom 40 + height 87) instead of scrolling away. */}
      <Reveal index={6} delay={120} pointerEvents="box-none" style={{ position: 'absolute', right: 20, bottom: 140, alignItems: 'flex-end', gap: 10, zIndex: 10 }}>

        {showPartnerPill && <PressableScale
          onPress={() => setIsInviteModalVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Add Support Partner"
          style={{ backgroundColor: '#00C300', borderRadius: 25, paddingVertical: 14, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 5, elevation: 5 }}>
          <HelixaText weight="bold" style={{ color: '#FFF', fontSize: 14 }}>Add Support Partner</HelixaText>
          <Feather name="plus" size={18} color="#FFF" />
        </PressableScale>}
      </Reveal>

      <AddHospitalsPrompt visible={askHospitals && !isInviteModalVisible} onClose={closeHospitalsPrompt} />
      <InvitePartnerModal 
        visible={isInviteModalVisible} 
        onClose={() => setIsInviteModalVisible(false)} 
      />
    </SafeAreaView>
  );
}
