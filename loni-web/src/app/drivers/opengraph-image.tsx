import { notFound } from 'next/navigation';
import { OG_CONTENT_TYPE, OG_SIZE, renderOgImage } from '../../lib/seo/og';
import { ROUTES, type SeoRoute } from '../../lib/seo/routes';

export const alt = ROUTES.drivers.title;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  if ((ROUTES.drivers as SeoRoute).hidden) notFound();
  return renderOgImage(ROUTES.drivers.ogHeadline);
}
