import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import { HelixaText } from '../HelixaText';
import { KeyboardScrollView } from '../KeyboardAvoid';
import { useTheme } from '../../context/ThemeContext';

/** Back button + title + scrolling body, the frame every profile sub-page uses. */
export function SubScreen({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  const router = useRouter();
  const { colors } = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 }}>
        <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back"
          style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
          <Feather name="arrow-left" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>
      <KeyboardScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <HelixaText weight="bold" style={{ fontSize: 26, color: colors.text }}>{title}</HelixaText>
        {subtitle && <HelixaText style={{ fontSize: 15, color: colors.textSecondary, marginTop: 6, marginBottom: 8 }}>{subtitle}</HelixaText>}
        <View style={{ marginTop: 20 }}>{children}</View>
      </KeyboardScrollView>
      {footer && <View style={{ paddingHorizontal: 20, paddingBottom: 16 }}>{footer}</View>}
    </SafeAreaView>
  );
}
