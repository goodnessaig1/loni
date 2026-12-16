import { useCallback } from 'react';
import { BackHandler } from 'react-native';
import { useFocusEffect } from 'expo-router';

/**
 * Swallows Android's hardware back while this screen is focused. For steps after an irreversible action
 * (the account was just created), where going back would land on a form that no longer applies.
 * iOS swipe-back is turned off for the same screens in their layout (`gestureEnabled: false`).
 */
export function useBlockBack() {
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
      return () => sub.remove();
    }, [])
  );
}
