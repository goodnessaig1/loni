import { Redirect, Stack } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../hooks/useAuth';
import { getPostAuthRoute } from '../../lib/postAuthRoute';

/** Support partner sub-screens (notifications, her updates, the baby, settings, support, first-run screens). */
export default function PartnerStackLayout() {
  const { colors } = useTheme();
  const { user, isLoading } = useAuth();
  if (!isLoading && user?.user_type !== 'partner') return <Redirect href={getPostAuthRoute(user)} />;
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'ios_from_right',
        gestureEnabled: true,
        contentStyle: { backgroundColor: colors.bg },
      }}>
      {/* First run after accepting the invitation: no going back to the code screen. */}
      <Stack.Screen name="connected" options={{ animation: 'fade', gestureEnabled: false }} />
      <Stack.Screen name="whats-shared" />
    </Stack>
  );
}
