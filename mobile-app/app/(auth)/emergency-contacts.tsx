import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import { FieldArray, Formik, FormikErrors, FormikTouched } from 'formik';
import Toast from 'react-native-toast-message';
import { emergencyContactsApi } from '../../api/emergencyContacts';
import { Button } from '../../components/Button';
import { HelixaText } from '../../components/HelixaText';
import { RevealList } from '../../components/motion';
import { FormField } from '../../components/onboarding/FormField';
import { OnboardingLayout } from '../../components/onboarding/OnboardingLayout';
import { useEmergencyContacts } from '../../context/EmergencyContactsContext';
import { useTheme } from '../../context/ThemeContext';
import { useBlockBack } from '../../hooks/useBlockBack';
import { pickContact } from '../../lib/contactPicker';
import { ONBOARDING_ROUTES } from '../../lib/onboarding';
import { contactsSchema, EMPTY_CONTACT, type ContactDraft } from '../../lib/onboardingSchemas';
import { BRAND, type Palette } from '../../lib/theme';

/** The API's limit is generous; the form stops at a number that still fits a phone screen comfortably. */
const MAX_CONTACTS = 5;

type Values = { contacts: ContactDraft[] };

/**
 * Figma "Emergency Contacts". Each contact is saved as a support partner (POST /users/emergency-contacts),
 * who gets an email invitation, so the card also asks for their email (agreed with product).
 * Skippable: contacts can be added later from Profile.
 */
export default function OnboardingEmergencyContactsScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { refreshContacts } = useEmergencyContacts();
  useBlockBack();

  const goNext = () => router.replace(ONBOARDING_ROUTES.allSet);

  const onSubmit = async ({ contacts }: Values) => {
    try {
      await emergencyContactsApi.addContacts(
        contacts.map((c) => ({
          name: c.name.trim(),
          phone: c.phone.replace(/[\s-]/g, ''),
          email: c.email.trim().toLowerCase(),
          relationship: c.relationship.trim(),
        }))
      );
      refreshContacts().catch(() => {});
      goNext();
    } catch (e: any) {
      Toast.show({
        type: 'error',
        text1: "Couldn't save your contacts",
        text2: e?.message || 'Please check the details and try again.',
      });
    }
  };

  return (
    <Formik<Values>
      initialValues={{ contacts: [{ ...EMPTY_CONTACT }] }}
      validationSchema={contactsSchema}
      onSubmit={onSubmit}>
      {({
        values,
        errors,
        touched,
        submitCount,
        isValid,
        dirty,
        isSubmitting,
        handleChange,
        handleBlur,
        handleSubmit,
        setFieldValue,
      }) => {
        const rowErrors = (i: number) => (errors.contacts?.[i] ?? {}) as FormikErrors<ContactDraft>;
        const rowTouched = (i: number) =>
          (touched.contacts?.[i] ?? {}) as FormikTouched<ContactDraft>;
        const show = (i: number, f: keyof ContactDraft) =>
          (rowTouched(i)[f] || submitCount > 0) && rowErrors(i)[f];
        const listError = typeof errors.contacts === 'string' ? errors.contacts : undefined;
        const fillFromContacts = async (i: number) => {
          const picked = await pickContact();
          if (!picked) return;
          // Keep anything the picked contact has no value for (e.g. no email saved on the phone).
          const current = values.contacts[i];
          setFieldValue(`contacts.${i}`, {
            ...current,
            name: picked.name || current.name,
            phone: picked.phone || current.phone,
            email: picked.email || current.email,
          });
        };

        return (
          <OnboardingLayout
            title="Emergency Contacts"
            subtitle="We'll notify these people if you request emergency help"
            onBack={null}
            footer={
              <>
                <Button
                  title="Continue"
                  onPress={() => handleSubmit()}
                  disabled={!(dirty && isValid)}
                  isLoading={isSubmitting}
                />
                <Pressable
                  onPress={goNext}
                  disabled={isSubmitting}
                  style={styles.skip}
                  hitSlop={8}
                  accessibilityRole="button">
                  <HelixaText style={styles.skipText}>Skip for now</HelixaText>
                </Pressable>
              </>
            }>
            <FieldArray name="contacts">
              {({ push, remove }) => (
                <View style={styles.list}>
                  {values.contacts.map((c, i) => (
                    <RevealList key={i} index={i}>
                      <View style={styles.card} accessibilityLabel={`Contact ${i + 1}`}>
                        {i > 0 ? (
                          <Pressable
                            onPress={() => remove(i)}
                            style={styles.remove}
                            hitSlop={10}
                            accessibilityRole="button"
                            accessibilityLabel={`Remove contact ${i + 1}`}>
                            <Feather name="x" size={18} color={colors.textSecondary} />
                          </Pressable>
                        ) : null}
                        <Pressable
                          onPress={() => fillFromContacts(i)}
                          style={styles.pick}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={`Choose contact ${i + 1} from your contacts`}>
                          <Feather name="book" size={15} color={BRAND.pink} />
                          <HelixaText style={styles.pickText}>Choose from contacts</HelixaText>
                        </Pressable>
                        <FormField
                          variant="onSurface"
                          label="Name"
                          placeholder="Enter name"
                          value={c.name}
                          onChangeText={handleChange(`contacts.${i}.name`)}
                          onBlur={handleBlur(`contacts.${i}.name`)}
                          error={show(i, 'name')}
                          autoCapitalize="words"
                        />
                        <FormField
                          variant="onSurface"
                          label="Phone number"
                          placeholder="Enter phone number"
                          value={c.phone}
                          onChangeText={handleChange(`contacts.${i}.phone`)}
                          onBlur={handleBlur(`contacts.${i}.phone`)}
                          error={show(i, 'phone')}
                          keyboardType="phone-pad"
                          textContentType="telephoneNumber"
                        />
                        <FormField
                          variant="onSurface"
                          label="Email"
                          placeholder="Enter email address"
                          value={c.email}
                          onChangeText={handleChange(`contacts.${i}.email`)}
                          onBlur={handleBlur(`contacts.${i}.email`)}
                          error={show(i, 'email')}
                          keyboardType="email-address"
                          autoCapitalize="none"
                          autoCorrect={false}
                        />
                        <FormField
                          variant="onSurface"
                          label="Relationship"
                          placeholder="e.g., Partner, Mother"
                          value={c.relationship}
                          onChangeText={handleChange(`contacts.${i}.relationship`)}
                          onBlur={handleBlur(`contacts.${i}.relationship`)}
                          error={show(i, 'relationship')}
                          autoCapitalize="words"
                        />
                      </View>
                    </RevealList>
                  ))}

                  {listError ? <HelixaText style={styles.listError}>{listError}</HelixaText> : null}

                  {values.contacts.length < MAX_CONTACTS ? (
                    <Pressable
                      onPress={() => push({ ...EMPTY_CONTACT })}
                      style={styles.add}
                      hitSlop={8}
                      accessibilityRole="button">
                      <Feather name="plus" size={18} color={BRAND.pink} />
                      <HelixaText style={styles.addText}>Add another contact</HelixaText>
                    </Pressable>
                  ) : null}
                </View>
              )}
            </FieldArray>
          </OnboardingLayout>
        );
      }}
    </Formik>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    list: { gap: 20 },
    pick: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
    pickText: { color: BRAND.pink, fontSize: 14 },
    card: {
      backgroundColor: c.bgSoft,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 16,
      padding: 16,
      gap: 16,
    },
    remove: { position: 'absolute', top: 12, right: 12, zIndex: 1, padding: 4 },
    add: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' },
    addText: { color: BRAND.pink, fontSize: 16 },
    listError: { color: c.danger, fontSize: 13 },
    skip: { alignSelf: 'center', paddingVertical: 4 },
    skipText: { fontSize: 16, color: c.text },
  });
