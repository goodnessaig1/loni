import { notFound } from 'next/navigation';
import { JsonLd } from '../../components/seo/JsonLd';
import { pageMetadata } from '../../lib/seo/metadata';
import { pageGraph } from '../../lib/seo/jsonld';
import { ROUTES, type SeoRoute } from '../../lib/seo/routes';
import DriversPage from '../../views/DriversPage';

export const metadata = pageMetadata('drivers');

export default function Page() {
  if ((ROUTES.drivers as SeoRoute).hidden) notFound();
  return (
    <>
      <DriversPage />
      <JsonLd data={pageGraph('drivers')} />
    </>
  );
}
