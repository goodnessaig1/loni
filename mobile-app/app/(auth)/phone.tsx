import React from 'react';
import { router } from 'expo-router';
import { Formik, type FormikHelpers } from 'formik';
import { Button } from '../../components/Button';
import { FormField } from '../../components/onboarding/FormField';
import { OnboardingLayout } from '../../components/onboarding/OnboardingLayout';
import { useAddPhone } from '../../hooks/useAuth';
import { useBlockBack } from '../../hooks/useBlockBack';
import {
  formatPhone,
  localPhoneDigits,
  ONBOARDING_ROUTES,
  PHONE_COUNTRY_CODE,
  toE164,
} from '../../lib/onboarding';
import { phoneSchema } from '../../lib/onboardingSchemas';

interface Values {
  /** National digits only ("8043456574"); shown formatted. */
  phone: string;
}

/**
 * Figma "Your Phone Number" (Entry & Onboarding, SCREEN 5). The account already exists at this point (the
 * profile step created it), so there is no way back to the sign-up form; the code is sent on Continue.
 */
export default function PhoneScreen() {
  useBlockBack();
  const { mutateAsync: addPhone } = useAddPhone();

  const onSubmit = async ({ phone }: Values, helpers: FormikHelpers<Values>) => {
    try {
      await addPhone(toE164(phone));
      router.push({ pathname: ONBOARDING_ROUTES.verifyPhone, params: { phone } });
    } catch (e: any) {
      helpers.setFieldError('phone', e?.message || "We couldn't send the code. Please try again.");
    } finally {
      helpers.setSubmitting(false);
    }
  };

  return (
    <Formik<Values>
      initialValues={{ phone: '' }}
      validationSchema={phoneSchema}
      onSubmit={onSubmit}>
      {({
        values,
        errors,
        touched,
        isValid,
        dirty,
        isSubmitting,
        handleSubmit,
        setFieldValue,
        handleBlur,
      }) => (
        <OnboardingLayout
          title="Your Phone Number"
          subtitle="We'll send you a verification code to confirm your number"
          onBack={null}
          footer={
            <Button
              title="Send Verification Code"
              onPress={() => handleSubmit()}
              disabled={!dirty || !isValid}
              isLoading={isSubmitting}
            />
          }>
          <FormField
            label="Your phone number"
            placeholder={`(${PHONE_COUNTRY_CODE}) 000-0000-000`}
            value={formatPhone(values.phone)}
            onChangeText={(t) => setFieldValue('phone', localPhoneDigits(t))}
            onBlur={handleBlur('phone')}
            error={touched.phone ? errors.phone : undefined}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            returnKeyType="done"
            onSubmitEditing={() => isValid && dirty && handleSubmit()}
          />
        </OnboardingLayout>
      )}
    </Formik>
  );
}
