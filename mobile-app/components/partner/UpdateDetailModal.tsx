import React, { useEffect, useMemo, useState } from 'react';
import { Modal, View, Pressable, ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, runOnJS, Easing } from 'react-native-reanimated';
import { HelixaText } from '../HelixaText';
import { CalText } from '../CalText';
import { useTheme } from '../../context/ThemeContext';
import { BRAND, type Palette } from '../../lib/theme';
import type { PartnerDashboardUpdate } from '../../api/partner';

interface Props {
  visible: boolean;
  onClose: () => void;
  update: PartnerDashboardUpdate | null;
  colors: { bg: string; pill: string };
}

/** One of "Her Latest Updates", opened from the partner home: what's happening and what to expect. */
export function UpdateDetailModal({ visible, onClose, update, colors: cardColors }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { height } = useWindowDimensions();
  const progress = useSharedValue(0);
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      progress.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) });
    } else if (mounted) {
      progress.value = withTiming(0, { duration: 200, easing: Easing.in(Easing.cubic) }, (finished) => {
        if (finished) runOnJS(setMounted)(false);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - progress.value) * height }] }));

  if (!mounted || !update) return null;

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdropWrap} onPress={onClose} accessibilityLabel="Close">
        <Animated.View style={[styles.backdrop, backdropStyle]} />
      </Pressable>
      <Animated.View style={[styles.sheet, sheetStyle]}>
        <View style={[styles.hero, { backgroundColor: cardColors.bg }]}>
          <Pressable style={styles.closeButton} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
            <Feather name="x" size={18} color="#000000" />
          </Pressable>
          <View style={[styles.weekPill, { backgroundColor: cardColors.pill }]}>
            <HelixaText style={styles.weekPillText} weight="bold">Week {update.week}</HelixaText>
          </View>
          <CalText style={styles.title}>{update.title}</CalText>
        </View>

        <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false}>
          <HelixaText style={styles.sectionLabel} weight="bold">What’s happening</HelixaText>
          <HelixaText style={styles.bodyText}>{update.body}</HelixaText>

          {!!update.expect.length && (
            <>
              <HelixaText style={[styles.sectionLabel, styles.sectionLabelSpaced]} weight="bold">What to expect</HelixaText>
              <View style={styles.expectList}>
                {update.expect.map((item, i) => (
                  <View key={i} style={styles.expectRow}>
                    <View style={styles.expectDot} />
                    <HelixaText style={styles.expectText}>{item}</HelixaText>
                  </View>
                ))}
              </View>
            </>
          )}

          <HelixaText style={styles.disclaimer}>
            General guidance to help you support her - not medical advice. For anything specific, her care team is the best source.
          </HelixaText>
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    backdropWrap: StyleSheet.absoluteFillObject,
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: c.overlay },
    sheet: {
      position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '90%',
      backgroundColor: c.bg, borderTopLeftRadius: 32, borderTopRightRadius: 32, overflow: 'hidden',
      shadowColor: c.shadow, shadowOpacity: 0.2, shadowOffset: { width: 0, height: -4 }, shadowRadius: 16, elevation: 12,
    },
    hero: { paddingTop: 20, paddingBottom: 24, paddingHorizontal: 24 },
    closeButton: {
      position: 'absolute', top: 16, right: 16, zIndex: 2, width: 32, height: 32, borderRadius: 16,
      backgroundColor: 'rgba(255,255,255,0.7)', alignItems: 'center', justifyContent: 'center',
    },
    weekPill: { alignSelf: 'flex-start', borderRadius: 62, paddingHorizontal: 13, paddingVertical: 7, marginBottom: 10 },
    weekPillText: { fontSize: 12, color: '#FFFFFF' },
    title: { fontSize: 24, color: '#000000' },
    body: { flexGrow: 0 },
    bodyContent: { padding: 24, paddingBottom: 48 },
    sectionLabel: { fontSize: 13, color: c.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 },
    sectionLabelSpaced: { marginTop: 24 },
    bodyText: { fontSize: 16, color: c.text, lineHeight: 24, marginTop: 10 },
    expectList: { gap: 12, marginTop: 12 },
    expectRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    expectDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: BRAND.pink, marginTop: 8 },
    expectText: { fontSize: 15, color: c.text, lineHeight: 21, flex: 1 },
    disclaimer: { fontSize: 12, color: c.textMuted, lineHeight: 17, marginTop: 28 },
  });
