import type { GetStaticPaths, GetStaticProps } from 'next';
import OpportunityDetailPage from '../../components/pages/OpportunityDetailPage';
import { listBakedOpportunitySlugs } from '../../lib/opportunities';

export const getStaticPaths: GetStaticPaths = async () => ({
  paths: listBakedOpportunitySlugs().map((slug) => ({ params: { slug } })),
  // `fallback: false` means draft/archived slugs (not in the paths list) 404
  // at the edge — direct URL guesses never leak unpublished content.
  fallback: false,
});

export const getStaticProps: GetStaticProps<{ slug: string }> = async (ctx) => {
  const slug = ctx.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };
  return { props: { slug } };
};

export default OpportunityDetailPage;
