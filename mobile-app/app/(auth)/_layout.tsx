import { Stack } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';

/**
 * Signed-out stack. Onboarding order lives in lib/onboarding.ts (ONBOARDING_ROUTES); this file only says
 * how each screen enters and whether it can be swiped back.
 */
export default function AuthLayout() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'ios_from_right',
        gestureEnabled: true,
        contentStyle: { backgroundColor: colors.bg },
      }}>
      {/* Splash and the screens it hands over to fade, so its white wash reads as one motion. */}
      <Stack.Screen name="index" options={{ animation: 'none', gestureEnabled: false }} />
      <Stack.Screen name="intro" options={{ animation: 'fade', gestureEnabled: false }} />
      <Stack.Screen name="welcome" options={{ animation: 'fade', gestureEnabled: false }} />
      <Stack.Screen name="setup-profile" />
      {/* The account exists from here on: going back to the sign-up form would try to create it again. */}
      <Stack.Screen name="phone" options={{ gestureEnabled: false }} />
      <Stack.Screen name="verify-phone" />
      <Stack.Screen name="permissions" options={{ gestureEnabled: false }} />
      <Stack.Screen name="emergency-contacts" options={{ gestureEnabled: false }} />
      <Stack.Screen name="all-set" options={{ animation: 'fade', gestureEnabled: false }} />
      <Stack.Screen name="login" />
    </Stack>
  );
}
