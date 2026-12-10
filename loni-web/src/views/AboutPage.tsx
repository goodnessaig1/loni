import { PageShell } from '../components/layout/PageShell';
import { AboutHero } from '../components/about/AboutHero';
import { MissionVision } from '../components/about/MissionVision';
import { PartnerSupportSection } from '../components/about/PartnerSupportSection';
import { WhyExistsSection } from '../components/about/WhyExistsSection';

export default function AboutPage() {
  return (
    <PageShell>
      <AboutHero />
      <WhyExistsSection />
      <MissionVision />
      <PartnerSupportSection />
    </PageShell>
  );
}
