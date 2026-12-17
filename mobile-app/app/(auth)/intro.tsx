import React, { useCallback, useMemo, useRef } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { PressableScale } from '../../components/motion';
import { useTheme } from '../../context/ThemeContext';
import { markIntroSeen, ONBOARDING_ROUTES } from '../../lib/onboarding';
import { BRAND, type Palette } from '../../lib/theme';

interface Slide {
  key: string;
  /** Heading in three parts; the middle one is pink. */
  title: [string, string, string];
  body: string;
  image: number;
}

const SLIDES: Slide[] = [
  {
    key: 'urgent',
    title: ['We provide ', 'support', ' that moves with urgency.'],
    body: 'Request urgent transport, notify loved ones, and stay connected when every second matters.',
    image: require('../../assets/images/onboarding/intro-urgent-support.webp'),
  },
  {
    key: 'nurse',
    title: ['Talk to a ', 'real', ' nurse anytime.'],
    body: 'Get calm, trusted support from trained maternal care nurses whenever you feel unsure or overwhelmed.',
    image: require('../../assets/images/onboarding/intro-nurse.webp'),
  },
  {
    key: 'recovery',
    title: ['Recovery support ', 'beyond', ' childbirth.'],
    body: 'Daily guidance, wellness check-ins, and simple recovery plans designed for new mothers.',
    image: require('../../assets/images/onboarding/intro-recovery.webp'),
  },
  {
    key: 'support-system',
    title: ['Your support ', 'system', ' stays connected.'],
    body: 'Partners and loved ones can stay informed, respond during emergencies, and support your recovery journey.',
    image: require('../../assets/images/onboarding/intro-support-system.webp'),
  },
];

const H_PADDING = 24;

/** First-launch intro (Figma "SCREEN 1-4"). Swipe or use the arrows; Skip or the last arrow goes to welcome. */
export default function IntroScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { width } = useWindowDimensions();
  const listRef = useRef<FlatList<Slide>>(null);
  const leaving = useRef(false);

  const finish = useCallback(async () => {
    if (leaving.current) return;
    leaving.current = true;
    await markIntroSeen();
    router.replace(ONBOARDING_ROUTES.welcome);
  }, []);

  const goTo = useCallback(
    (next: number) => {
      if (next >= SLIDES.length) return void finish();
      if (next < 0) return;
      listRef.current?.scrollToIndex({ index: next, animated: true });
    },
    [finish]
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <FlatList
        ref={listRef}
        data={SLIDES}
        keyExtractor={(s) => s.key}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        renderItem={({ item, index: i }) => (
          <View
            style={[styles.slide, { width }]}
            accessibilityLabel={`${i + 1} of ${SLIDES.length}`}>
            <CalText style={styles.title} accessibilityRole="header">
              {item.title[0]}
              <CalText style={styles.highlight}>{item.title[1]}</CalText>
              {item.title[2]}
            </CalText>
            <HelixaText style={styles.body}>{item.body}</HelixaText>
            <View style={styles.arrows}>
              {i > 0 ? (
                <ArrowButton
                  icon="arrow-left"
                  label="Previous"
                  onPress={() => goTo(i - 1)}
                  styles={styles}
                />
              ) : null}
              <ArrowButton
                icon="arrow-right"
                label={i === SLIDES.length - 1 ? 'Continue' : 'Next'}
                onPress={() => goTo(i + 1)}
                styles={styles}
              />
            </View>
            <Image source={item.image} style={styles.image} contentFit="cover" transition={150} />
          </View>
        )}
      />

      <View style={styles.footer}>
        <Image
          source={require('../../assets/splash-logo.webp')}
          style={styles.logo}
          contentFit="contain"
        />
        <PressableScale
          onPress={finish}
          style={styles.skip}
          accessibilityRole="button"
          accessibilityLabel="Skip introduction">
          <HelixaText style={styles.skipText} weight="bold">
            Skip
          </HelixaText>
          <Feather name="arrow-right" size={20} color={BRAND.pink} />
        </PressableScale>
      </View>
    </SafeAreaView>
  );
}

function ArrowButton({
  icon,
  label,
  onPress,
  styles,
}: {
  icon: 'arrow-left' | 'arrow-right';
  label: string;
  onPress: () => void;
  styles: ReturnType<typeof makeStyles>;
}) {
  const { colors } = useTheme();
  return (
    // PressableScale, not a Pressable style function: NativeWind's interop drops function styles.
    <PressableScale
      onPress={onPress}
      style={styles.arrow}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <Feather name={icon} size={20} color={colors.text} />
    </PressableScale>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg },
    slide: { flex: 1, paddingHorizontal: H_PADDING, paddingTop: 36 },
    title: { fontSize: 30, lineHeight: 38, color: c.text },
    highlight: { color: BRAND.pink },
    body: { fontSize: 15, lineHeight: 21, color: c.textSecondary, marginTop: 20, maxWidth: 340 },
    image: { flex: 1, borderRadius: 20, backgroundColor: c.placeholder, marginBottom: 16 },
    arrows: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 10,
      marginTop: 24,
      marginBottom: 24,
    },
    arrow: {
      width: 46,
      height: 46,
      borderRadius: 23,
      borderWidth: 1,
      borderColor: c.text,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.bg,
    },
    footer: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: H_PADDING,
      paddingBottom: 8,
    },
    logo: { width: 46, height: 38 },
    skip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: c.primarySoft,
      paddingHorizontal: 30,
      paddingVertical: 16,
      borderRadius: 999,
    },
    skipText: { color: BRAND.pink, fontSize: 16 },
  });
