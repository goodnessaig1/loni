import { Redirect, Stack } from 'expo-router';
import { FEATURES } from '../../lib/features';

/** Emergency rides are off for the MVP: deep links and old notifications land on home instead. */
export default function RideLayout() {
  if (!FEATURES.rides) return <Redirect href="/(tabs)" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
