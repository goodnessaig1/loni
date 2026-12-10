import { PageShell } from '../components/layout/PageShell';
import { Hero } from '../components/hero/Hero';
import { AppFeaturesSection } from '../components/features/AppFeaturesSection';
import { ProblemSection } from '../components/problem/ProblemSection';
import { LoniBotSection } from '../components/lonibot/LoniBotSection';
import { CommunitySection } from '../components/community/CommunitySection';
import { NurseSection } from '../components/nurse/NurseSection';
import { JourneySection } from '../components/journey/JourneySection';
import { TeamSection } from '../components/team/TeamSection';
import { PricingSection } from '../components/pricing/PricingSection';

export default function HomePage() {
  return (
    <PageShell>
      <Hero />
      <AppFeaturesSection />
      <ProblemSection />
      <LoniBotSection />
      <CommunitySection />
      <NurseSection />
      <JourneySection />
      <TeamSection />
      <PricingSection />
    </PageShell>
  );
}
