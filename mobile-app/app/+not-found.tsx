import { Link, Stack } from 'expo-router';
import { View } from 'react-native';
import { CalText } from '../components/CalText';
import { HelixaText } from '../components/HelixaText';
import { useTheme } from '../context/ThemeContext';

export default function NotFoundScreen() {
  const { colors } = useTheme();
  return (
    <>
      <Stack.Screen options={{ title: 'Oops!' }} />
      <View className="flex-1 items-center justify-center p-5" style={{ backgroundColor: colors.bg }}>
        <CalText className="text-2xl font-bold mb-4 text-primary">This screen doesn&apos;t exist.</CalText>
        <Link href="/" className="mt-4 pt-4">
          <HelixaText className="text-blue-500">Go to home screen!</HelixaText>
        </Link>
      </View>
    </>
  );
}
