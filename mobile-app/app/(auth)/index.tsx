import { useCallback, useRef } from 'react';
import { router } from 'expo-router';
import { BrandSplash } from '../../components/onboarding/BrandSplash';
import { hasSeenIntro, ONBOARDING_ROUTES } from '../../lib/onboarding';

/** Entry of the signed-out flow: the animated splash, then the intro (first launch) or the welcome screen. */
export default function SplashScreen() {
  // Started now and read when the animation ends, so nothing waits on storage at the hand-over.
  const introSeen = useRef<Promise<boolean> | null>(null);
  if (!introSeen.current) introSeen.current = hasSeenIntro();
  const left = useRef(false);

  const handleFinish = useCallback(async () => {
    if (left.current) return;
    left.current = true;
    const seen = await introSeen.current!;
    router.replace(seen ? ONBOARDING_ROUTES.welcome : ONBOARDING_ROUTES.intro);
  }, []);

  return <BrandSplash onFinish={handleFinish} />;
}
