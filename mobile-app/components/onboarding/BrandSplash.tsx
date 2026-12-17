import React, { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { BRAND } from '../../lib/theme';

const CIRCLE_RATIO = 0.36; // circle width / screen width, as in the Figma splash frames
const LIFT_RATIO = 0.16; // how far the circle rises (share of screen height) while its string drops

interface Props {
  /** Called once, when the white wash has covered the screen. */
  onFinish: () => void;
}

/**
 * Animated launch screen (Figma "Splash Screen" 1-4): a white circle grows on brand pink, the LONI logo
 * fades in, the circle rises while a white string drops to the bottom edge, then white rises from the
 * bottom and hands over to the next (white) screen. About 2.3 s; with Reduce Motion it is a short fade.
 */
export function BrandSplash({ onFinish }: Props) {
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const circle = Math.round(width * CIRCLE_RATIO);
  const lift = height * LIFT_RATIO;

  const scale = useSharedValue(reduceMotion ? 1 : 0);
  const logo = useSharedValue(reduceMotion ? 1 : 0);
  const rise = useSharedValue(0); // 0 -> 1: circle lifts, string grows
  const wash = useSharedValue(0); // 0 -> 1: white covers the screen from the bottom

  useEffect(() => {
    const done = () => onFinish();
    if (reduceMotion) {
      wash.value = withDelay(
        600,
        withTiming(1, { duration: 250 }, (ok) => ok && runOnJS(done)())
      );
      return;
    }
    const ease = Easing.inOut(Easing.cubic);
    scale.value = withDelay(150, withSpring(1, { damping: 14, stiffness: 140 }));
    logo.value = withDelay(550, withTiming(1, { duration: 300 }));
    rise.value = withDelay(1000, withTiming(1, { duration: 650, easing: ease }));
    wash.value = withDelay(
      1750,
      withTiming(1, { duration: 520, easing: ease }, (ok) => ok && runOnJS(done)())
    );
    // Shared values and onFinish are stable for the life of this screen; run once.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const circleStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -lift * rise.value }, { scale: scale.value }],
  }));
  const logoStyle = useAnimatedStyle(() => ({ opacity: logo.value }));
  // The string hangs from the circle's centre down past the bottom edge.
  const stringStyle = useAnimatedStyle(() => ({
    height: (height / 2 + lift) * rise.value,
    transform: [{ translateY: -lift * rise.value }],
  }));
  const washStyle = useAnimatedStyle(() => ({ height: height * wash.value }));

  return (
    <View style={styles.container} accessibilityLabel="LONI" accessible>
      <StatusBar style="light" />
      <Animated.View style={[styles.string, { top: height / 2 }, stringStyle]} />
      <Animated.View
        style={[
          styles.circle,
          { width: circle, height: circle, borderRadius: circle / 2 },
          circleStyle,
        ]}>
        <Animated.View style={logoStyle}>
          <Image
            source={require('../../assets/splash-logo.webp')}
            style={{ width: circle * 0.62, height: circle * 0.5 }}
            contentFit="contain"
          />
        </Animated.View>
      </Animated.View>
      <Animated.View style={[styles.wash, washStyle]} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BRAND.pink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: { backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  string: {
    position: 'absolute',
    width: 3,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
    alignSelf: 'center',
  },
  wash: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#FFFFFF' },
});
