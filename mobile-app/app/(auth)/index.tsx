import { useCallback, useRef } from 'react';
import { router } from 'expo-router';
import { BrandSplash } from '../../components/onboarding/BrandSplash';
import { hasSeenIntro, ONBOARDING_ROUTES } from '../../lib/onboarding';
import { useAuth } from '../../hooks/useAuth';
import { getPostAuthRoute } from '../../lib/postAuthRoute';

/** Entry of the signed-out flow: the animated splash, then the intro (first launch) or the welcome screen. */
export default function SplashScreen() {
  const { user } = useAuth();
  const userRef = useRef(user);
  userRef.current = user;
  // Started now and read when the animation ends, so nothing waits on storage at the hand-over.
  const introSeen = useRef<Promise<boolean> | null>(null);
  if (!introSeen.current) introSeen.current = hasSeenIntro();
  const left = useRef(false);

  const handleFinish = useCallback(async () => {
    if (left.current) return;
    left.current = true;
    // '/' inside the (auth) stack is this screen, so a signed-in user can end up here; they go home, never to
    // the signed-out welcome screen.
    if (userRef.current) {
      router.replace(getPostAuthRoute(userRef.current));
      return;
    }
    const seen = await introSeen.current!;
    router.replace(seen ? ONBOARDING_ROUTES.welcome : ONBOARDING_ROUTES.intro);
  }, []);

  return <BrandSplash onFinish={handleFinish} />;
}
