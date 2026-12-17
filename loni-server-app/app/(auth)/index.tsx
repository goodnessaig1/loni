import React, { useState } from 'react';
import { View, StyleSheet, StatusBar, LayoutChangeEvent } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { Reveal, PressableScale } from '../../components/motion';

// Built from the Figma frame "NURSE welcome page" (430 × 932).
// The two tilted cards are laid out on a 430-wide stage in Figma's own
// coordinates (stage top = frame y 330), then scaled to whatever room is
// left between the heading and the buttons, so they keep their overlap on
// every screen size. Like Figma, the cards bleed past both screen edges.
const STAGE_W = 430;
const STAGE_H = 380;

const PINK = '#D62D88';

export default function WelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [stageScale, setStageScale] = useState(0);

  const onStageLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setStageScale(Math.min(width / STAGE_W, height / STAGE_H));
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + 20 }]}>
      <StatusBar barStyle="dark-content" backgroundColor="#FDF0FB" />

      <View style={styles.header}>
        <Reveal index={0}>
          <Image source={require('../../assets/images/welcome/loni-logo.webp')} style={styles.logo} contentFit="contain" />
        </Reveal>
        <Reveal index={1}>
          <CalText style={styles.heading}>Support mothers through every urgent moment.</CalText>
        </Reveal>
      </View>

      <View style={styles.stageArea} onLayout={onStageLayout}>
        {stageScale > 0 && (
          <Reveal index={2}>
            <View style={[styles.stage, { transform: [{ scale: stageScale }] }]}>
              <View style={[styles.card, styles.motherCard]}>
                <Image
                  source={require('../../assets/images/welcome/mother-blossoms.webp')}
                  style={styles.cardImage}
                  contentFit="contain"
                />
              </View>
              <View style={[styles.card, styles.nurseCard]}>
                <Image
                  source={require('../../assets/images/welcome/nurse-on-phone.webp')}
                  style={styles.cardImage}
                  contentFit="cover"
                />
              </View>
            </View>
          </Reveal>
        )}
      </View>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) + 4 }]}>
        <Reveal index={3}>
          <View style={styles.buttons}>
            <PressableScale
              style={[styles.button, styles.primaryButton]}
              onPress={() => router.push('/(auth)/register')}
              accessibilityRole="button"
            >
              <HelixaText weight="bold" style={[styles.buttonLabel, styles.primaryLabel]}>
                Create Account
              </HelixaText>
            </PressableScale>
            <PressableScale
              style={[styles.button, styles.secondaryButton]}
              onPress={() => router.push('/(auth)/login')}
              accessibilityRole="button"
            >
              <HelixaText weight="bold" style={[styles.buttonLabel, styles.secondaryLabel]}>
                Sign In
              </HelixaText>
            </PressableScale>
          </View>
        </Reveal>

        <Reveal index={4}>
          <HelixaText weight="bold" style={styles.terms}>
            By continuing, you agree to our{' '}
            <HelixaText weight="bold" style={styles.termsLink} onPress={() => router.push('/legal/terms' as any)}>
              Terms of Service
            </HelixaText>
            {' '}and{' '}
            <HelixaText weight="bold" style={styles.termsLink} onPress={() => router.push('/legal/privacy' as any)}>
              Privacy Policy
            </HelixaText>
            .
          </HelixaText>
        </Reveal>
      </View>
    </View>
  );
}

const CARD_BORDER = 5;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FDF0FB',
  },
  header: {
    paddingHorizontal: 21,
  },
  logo: {
    width: 56,
    height: 46,
  },
  heading: {
    marginTop: 22,
    maxWidth: 320,
    color: '#000000',
    fontSize: 38,
    lineHeight: 48,
  },
  stageArea: {
    flex: 1,
    marginVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: {
    width: STAGE_W,
    height: STAGE_H,
  },
  // Figma draws a 5px black border outside each 37-radius card, so the
  // outer box is 10px bigger than the image and its radius 5px larger.
  // Figma's Top/Left are the rotated cards' bounding boxes; these are the
  // unrotated boxes with the same centres (RN rotates about the centre).
  card: {
    position: 'absolute',
    backgroundColor: '#FFFFFF',
    borderWidth: CARD_BORDER,
    borderColor: '#000000',
    borderRadius: 37 + CARD_BORDER,
    overflow: 'hidden',
  },
  motherCard: {
    left: -6,
    top: 52,
    width: 206 + CARD_BORDER * 2,
    height: 266 + CARD_BORDER * 2,
    transform: [{ rotate: '-12.53deg' }],
  },
  nurseCard: {
    left: 168,
    top: 17,
    width: 260 + CARD_BORDER * 2,
    height: 336 + CARD_BORDER * 2,
    transform: [{ rotate: '5.73deg' }],
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  footer: {
    paddingHorizontal: 22,
  },
  buttons: {
    gap: 12,
  },
  button: {
    height: 55,
    borderRadius: 62,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButton: {
    backgroundColor: PINK,
  },
  secondaryButton: {
    backgroundColor: '#FFFFFF',
  },
  buttonLabel: {
    fontSize: 14,
    letterSpacing: -0.28,
  },
  primaryLabel: {
    color: '#FFFFFF',
  },
  secondaryLabel: {
    color: '#000000',
  },
  terms: {
    marginTop: 26,
    alignSelf: 'center',
    maxWidth: 300,
    textAlign: 'center',
    color: '#6B7280',
    fontSize: 14,
    lineHeight: 17,
  },
  termsLink: {
    color: PINK,
    textDecorationLine: 'underline',
  },
});
