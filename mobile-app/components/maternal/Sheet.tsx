import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { HelixaText } from '../HelixaText';
import { ModalKeyboardAvoid } from '../KeyboardAvoid';
import { useTheme } from '../../context/ThemeContext';

interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  /** Pinned under the scrolling body (the Figma sheets keep their primary button at the bottom). */
  footer?: React.ReactNode;
  children?: React.ReactNode;
  /** Tap on the scrim closes the sheet unless a request is running. */
  dismissable?: boolean;
}

/** The bottom sheet used across the LONI frames: grabber, title + subtitle, × close, body, pinned footer. */
export function Sheet({ visible, onClose, title, subtitle, footer, children, dismissable = true }: SheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <ModalKeyboardAvoid style={{ flex: 1 }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} onPress={dismissable ? onClose : undefined}
          accessibilityRole="button" accessibilityLabel="Close" />
        <View style={{ flex: 1 }} pointerEvents="box-none" />
        <View style={[styles.sheet, { backgroundColor: colors.bg, paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <View style={[styles.grabber, { backgroundColor: colors.border }]} />
          {(title || subtitle) && (
            <View style={styles.header}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                {title && <HelixaText weight="bold" style={{ fontSize: 20, color: colors.text }}>{title}</HelixaText>}
                {subtitle && <HelixaText style={{ fontSize: 14, color: colors.textSecondary, marginTop: 6, lineHeight: 20 }}>{subtitle}</HelixaText>}
              </View>
              <TouchableOpacity onPress={onClose} hitSlop={12} accessibilityLabel="Close"
                style={[styles.close, { borderColor: colors.border }]}>
                <Feather name="x" size={18} color={colors.text} />
              </TouchableOpacity>
            </View>
          )}
          <ScrollView bounces={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}
            contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4 }}>
            {children}
          </ScrollView>
          {footer && <View style={{ paddingHorizontal: 20, paddingTop: 16 }}>{footer}</View>}
        </View>
      </ModalKeyboardAvoid>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '90%' },
  grabber: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, marginTop: 10, marginBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 20, paddingBottom: 16 },
  close: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
