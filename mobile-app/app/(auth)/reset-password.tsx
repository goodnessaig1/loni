import React from 'react';
import { router } from 'expo-router';
import { Formik, type FormikHelpers } from 'formik';
import { Button } from '../../components/Button';
import { FormField } from '../../components/onboarding/FormField';
import { OnboardingLayout } from '../../components/onboarding/OnboardingLayout';
import { useForgotPassword } from '../../hooks/useAuth';
import { forgotPasswordSchema } from '../../lib/onboardingSchemas';

interface Values {
  email: string;
}

/** Figma "Reset Password": step 1 of 3. Sends the reset code, then asks for it on Verify Your Identity. */
export default function ResetPasswordScreen() {
  const { mutateAsync: forgotPassword } = useForgotPassword();

  const onSubmit = async (values: Values, helpers: FormikHelpers<Values>) => {
    const email = values.email.trim().toLowerCase();
    try {
      await forgotPassword({ email });
      router.push({ pathname: '/(auth)/verify', params: { email } });
    } catch (e: any) {
      helpers.setFieldError('email', e?.message || "We couldn't send the code. Please try again.");
    } finally {
      helpers.setSubmitting(false);
    }
  };

  return (
    <Formik<Values>
      initialValues={{ email: '' }}
      validationSchema={forgotPasswordSchema}
      onSubmit={onSubmit}>
      {({
        values,
        errors,
        touched,
        isValid,
        dirty,
        isSubmitting,
        handleChange,
        handleBlur,
        handleSubmit,
      }) => (
        <OnboardingLayout
          title="Reset Password"
          subtitle="Enter your email address and we'll send you a verification code."
          footer={
            <Button
              title="Send Reset Code"
              onPress={() => handleSubmit()}
              disabled={!dirty || !isValid}
              isLoading={isSubmitting}
            />
          }>
          <FormField
            label="Email"
            placeholder="Sarahchen@example.com"
            value={values.email}
            onChangeText={handleChange('email')}
            onBlur={handleBlur('email')}
            error={touched.email ? errors.email : undefined}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="send"
            onSubmitEditing={() => handleSubmit()}
          />
        </OnboardingLayout>
      )}
    </Formik>
  );
}
