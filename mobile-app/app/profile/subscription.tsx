import React, { useState } from 'react';
import { CancelPrompt } from '../../components/subscription/CancelPrompt';
import { ActivityIndicator, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import Toast from 'react-native-toast-message';
import { SubScreen } from '../../components/profile/SubScreen';
import { HelixaText } from '../../components/HelixaText';
import { Button } from '../../components/Button';
import { ProfileMenuItem } from '../../components/profile/ProfileMenuItem';
import { ProfileSection } from '../../components/profile/ProfileSection';
import { useResumeSubscription, useSubscription } from '../../hooks/useSubscription';
import { useTheme } from '../../context/ThemeContext';
import { longDate, naira, planName, shortDate } from '../../lib/format';
import { BRAND } from '../../lib/theme';

/** My Subscription: the LoniPlus plan she is on, its trial / renewal date, and the way out. */
export default function MySubscriptionScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { subscription: sub, isLoading, isError, refetch } = useSubscription();
  const resume = useResumeSubscription();
  const [confirming, setConfirming] = useState(false);

  if (isLoading) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}><ActivityIndicator color={BRAND.pink} /></View>;
  if (isError || !sub) {
    return (
      <SubScreen title="LoniPlus">
        <HelixaText style={{ color: colors.textSecondary, marginBottom: 16 }}>We couldn&apos;t load your subscription.</HelixaText>
        <Button title="Try Again" onPress={() => refetch()} />
      </SubScreen>
    );
  }
  // Never subscribed, or it ran out: the offer screen is the right place.
  if (sub.state === 'none' || sub.state === 'expired') return <Redirect href="/subscribe" />;

  const cancelled = sub.state === 'cancelled';
  const trialing = sub.state === 'trialing';
  const monthly = sub.plan !== 'annual';

  return (
    <SubScreen title="LoniPlus" subtitle="Extra support when you need it most, from nurses who care.">
      <View style={{ borderRadius: 24, padding: 20, backgroundColor: cancelled ? colors.surface : colors.primarySoft, marginBottom: 24 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <HelixaText weight="bold" style={{ fontSize: 16, color: colors.text }}>{planName(sub.plan)}</HelixaText>
          {trialing && (
            <View style={{ backgroundColor: BRAND.pink, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
              <HelixaText weight="bold" style={{ color: '#FFF', fontSize: 12 }}>+ Trial</HelixaText>
            </View>
          )}
          {cancelled && (
            <View style={{ backgroundColor: colors.dangerSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
              <HelixaText weight="bold" style={{ color: colors.dangerText, fontSize: 12 }}>Cancelled</HelixaText>
            </View>
          )}
        </View>
        {sub.price != null && (
          <HelixaText style={{ marginTop: 12, color: colors.text }}>
            <HelixaText weight="bold" style={{ fontSize: 30, color: colors.text }}>{naira(sub.price)}</HelixaText>
            <HelixaText style={{ color: colors.textSecondary }}> / {monthly ? 'monthly' : 'yearly'}</HelixaText>
          </HelixaText>
        )}
        <HelixaText style={{ color: colors.textSecondary, marginTop: 6 }}>Cancel anytime • No commitments</HelixaText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14 }}>
          <Feather name="clock" size={14} color={BRAND.pink} />
          <HelixaText style={{ color: colors.text, fontSize: 14 }}>
            {cancelled ? `Access ends ${longDate(sub.access_ends_at)}`
              : trialing ? `Trial ends ${shortDate(sub.trial_ends_at)}`
              : `Renews ${longDate(sub.access_ends_at)}`}
          </HelixaText>
        </View>
      </View>

      {cancelled ? (
        <Button title="Resubscribe" isLoading={resume.isPending} onPress={() => resume.mutate(undefined, {
          onSuccess: () => Toast.show({ type: 'success', text1: 'Welcome back to LoniPlus' }),
          onError: () => Toast.show({ type: 'error', text1: 'Could not resubscribe', text2: 'Please try again.' }),
        })} />
      ) : (
        <>
          <HelixaText weight="bold" style={{ fontSize: 16, color: colors.text, marginBottom: 12 }}>Manage</HelixaText>
          {/* Payment method and invoices arrive with the billing provider; until then trials need neither. */}
          <ProfileSection>
            <ProfileMenuItem icon="x-circle" title="Cancel Subscription" color={colors.danger} onPress={() => setConfirming(true)} isLast />
          </ProfileSection>
          <CancelPrompt visible={confirming} onClose={() => setConfirming(false)}
            onContinue={() => { setConfirming(false); router.push('/profile/cancel-subscription'); }} />
        </>
      )}
    </SubScreen>
  );
}
