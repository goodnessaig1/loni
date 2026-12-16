/**
 * Fill an emergency contact from the phone's address book (the "Emergency Contacts" permission on the
 * onboarding permissions screen). Uses the system picker: on iOS it needs no permission and shares only the
 * one contact chosen; on Android it needs READ_CONTACTS, which is asked for here if it was not granted.
 */
import * as Contacts from 'expo-contacts';
import { Platform } from 'react-native';
import Toast from 'react-native-toast-message';
import { requestContactsPermission } from './permissions';

export interface PickedContact {
  name: string;
  phone: string;
  email: string;
}

export async function pickContact(): Promise<PickedContact | null> {
  try {
    if (Platform.OS === 'android' && (await requestContactsPermission()) !== 'granted') {
      Toast.show({
        type: 'info',
        text1: 'Contacts access is off',
        text2: 'Allow it in Settings, or type the details in.',
      });
      return null;
    }
    const c = await Contacts.presentContactPickerAsync();
    if (!c) return null;
    const name = c.name || [c.firstName, c.lastName].filter(Boolean).join(' ');
    return {
      name: name.trim(),
      phone: (c.phoneNumbers?.[0]?.number ?? '').trim(),
      email: (c.emails?.[0]?.email ?? '').trim(),
    };
  } catch {
    Toast.show({ type: 'error', text1: "Couldn't open your contacts" });
    return null;
  }
}
