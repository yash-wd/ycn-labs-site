import { describe, it, expect } from 'vitest';
import {
  articles,
  allowedSocialUrl,
  estimatedReadMinutes,
  galleryItems,
  getPublishedArticle,
  getVisibleArticle,
  isEditorialPreviewEnabled,
  isProductionBlogIndexable,
  publishedArticles,
  studioUpdates,
  visibleArticles,
} from '../lib/ycn-growth-content';

const DRAFT_SLUGS = [
  'from-whatsapp-enquiries-to-a-clear-workflow',
  'does-your-business-need-a-website-or-web-app',
  'questions-before-hiring-a-website-developer',
];

describe('YCN editorial safety and correctness', () => {
  it('contains original, separately-addressed article topics with unique stable slugs', () => {
    expect(articles.length).toBeGreaterThanOrEqual(4);
    expect(new Set(articles.map(a => a.slug)).size).toBe(articles.length);
    expect(articles.every(a => /^[a-z0-9-]+$/.test(a.slug))).toBe(true);
  });

  it('approves only the first guide in the release model while keeping publishedOn unset and remaining three drafts untouched', () => {
    const published = publishedArticles();
    expect(published).toHaveLength(1);
    expect(published[0].slug).toBe('before-you-rebuild-your-business-website');
    expect(published[0].authorName).toBe('Yaseen');
    expect(published[0].reviewedOn).toBe('2026-12-03');
    expect(published[0].publishedOn).toBeUndefined();
    expect(published[0].seoTitle).toBe('Before you rebuild your website: 6 things to check');
    expect(published[0].seoDescription).toBe(
      'A new website is not always the fix. Check what visitors see, how they enquire and what actually needs changing before you pay for a rebuild.'
    );
    expect(getPublishedArticle('before-you-rebuild-your-business-website')?.slug).toBe(
      'before-you-rebuild-your-business-website'
    );

    const drafts = articles.filter(a => a.slug !== 'before-you-rebuild-your-business-website');
    expect(drafts).toHaveLength(3);
    expect(drafts.map(d => d.slug)).toEqual(DRAFT_SLUGS);
    expect(drafts.every(d => d.status === 'draft')).toBe(true);
    expect(drafts.every(d => d.reviewedOn === undefined)).toBe(true);
    expect(drafts.every(d => d.publishedOn === undefined)).toBe(true);
    expect(drafts.every(d => d.authorName === undefined)).toBe(true);

    expect(articles.every(a => estimatedReadMinutes(a) >= 2)).toBe(true);
    expect(estimatedReadMinutes(published[0])).toBe(3);
  });

  it('permits editorial draft preview only with explicit opt-in inside a local development process', () => {
    const devEnv = (overrides: Record<string, string | undefined>): NodeJS.ProcessEnv =>
      overrides as unknown as NodeJS.ProcessEnv;

    expect(isEditorialPreviewEnabled(devEnv({ YCN_EDITORIAL_PREVIEW: '1', NODE_ENV: 'development' }))).toBe(true);
    expect(
      isEditorialPreviewEnabled(
        devEnv({ YCN_EDITORIAL_PREVIEW: '1', NODE_ENV: 'development', NEXT_PUBLIC_SITE_ENV: 'local' })
      )
    ).toBe(true);
    expect(
      isEditorialPreviewEnabled(
        devEnv({ YCN_EDITORIAL_PREVIEW: '1', NODE_ENV: 'development', NEXT_PUBLIC_SITE_ENV: 'development' })
      )
    ).toBe(true);

    // Refused across non-dev, hosted/CI, missing/invalid flag, production/staging/preview, unknown, and conflicting env values
    expect(isEditorialPreviewEnabled(devEnv({ NODE_ENV: 'development' }))).toBe(false);
    expect(isEditorialPreviewEnabled(devEnv({ YCN_EDITORIAL_PREVIEW: 'true', NODE_ENV: 'development' }))).toBe(false);
    expect(isEditorialPreviewEnabled(devEnv({ YCN_EDITORIAL_PREVIEW: '1', NODE_ENV: 'production' }))).toBe(false);
    expect(isEditorialPreviewEnabled(devEnv({ YCN_EDITORIAL_PREVIEW: '1', NODE_ENV: 'test' }))).toBe(false);
    expect(isEditorialPreviewEnabled(devEnv({ YCN_EDITORIAL_PREVIEW: '1' }))).toBe(false);
    expect(
      isEditorialPreviewEnabled(
        devEnv({ YCN_EDITORIAL_PREVIEW: '1', NODE_ENV: 'development', NEXT_PUBLIC_SITE_ENV: 'production' })
      )
    ).toBe(false);
    expect(
      isEditorialPreviewEnabled(
        devEnv({ YCN_EDITORIAL_PREVIEW: '1', NODE_ENV: 'development', NEXT_PUBLIC_SITE_ENV: 'staging' })
      )
    ).toBe(false);
    expect(
      isEditorialPreviewEnabled(
        devEnv({ YCN_EDITORIAL_PREVIEW: '1', NODE_ENV: 'development', NEXT_PUBLIC_SITE_ENV: 'preview' })
      )
    ).toBe(false);
    expect(
      isEditorialPreviewEnabled(
        devEnv({ YCN_EDITORIAL_PREVIEW: '1', NODE_ENV: 'development', NEXT_PUBLIC_ENV: 'production' })
      )
    ).toBe(false);
    expect(
      isEditorialPreviewEnabled(
        devEnv({ YCN_EDITORIAL_PREVIEW: '1', NODE_ENV: 'development', NEXT_PUBLIC_SITE_ENV: 'unexpected' })
      )
    ).toBe(false);
    expect(
      isEditorialPreviewEnabled(
        devEnv({
          YCN_EDITORIAL_PREVIEW: '1',
          NODE_ENV: 'development',
          NEXT_PUBLIC_SITE_ENV: 'local',
          NEXT_PUBLIC_ENV: 'development',
        })
      )
    ).toBe(false);
    expect(
      isEditorialPreviewEnabled(devEnv({ YCN_EDITORIAL_PREVIEW: '1', NODE_ENV: 'development', NETLIFY: 'true' }))
    ).toBe(false);
    expect(
      isEditorialPreviewEnabled(devEnv({ YCN_EDITORIAL_PREVIEW: '1', NODE_ENV: 'development', VERCEL: '1' }))
    ).toBe(false);
    expect(
      isEditorialPreviewEnabled(devEnv({ YCN_EDITORIAL_PREVIEW: '1', NODE_ENV: 'development', CI: 'true' }))
    ).toBe(false);

    // Normal visible/getVisibleArticle excludes drafts even if YCN_EDITORIAL_PREVIEW=1 in production
    const accidentalProd = devEnv({
      YCN_EDITORIAL_PREVIEW: '1',
      NODE_ENV: 'production',
      NEXT_PUBLIC_SITE_ENV: 'production',
    });
    expect(visibleArticles(accidentalProd).map(a => a.slug)).toEqual(['before-you-rebuild-your-business-website']);
    for (const slug of DRAFT_SLUGS) {
      expect(getVisibleArticle(slug, accidentalProd)).toBeUndefined();
      expect(getPublishedArticle(slug)).toBeUndefined();
    }

    // Blog indexability requires both NODE_ENV=production and explicit NEXT_PUBLIC_SITE_ENV=production with no active preview
    expect(
      isProductionBlogIndexable(devEnv({ NODE_ENV: 'production', NEXT_PUBLIC_SITE_ENV: 'production' }))
    ).toBe(true);
    expect(
      isProductionBlogIndexable(devEnv({ NODE_ENV: 'development', NEXT_PUBLIC_SITE_ENV: 'production' }))
    ).toBe(false);
    expect(
      isProductionBlogIndexable(devEnv({ NODE_ENV: 'test', NEXT_PUBLIC_SITE_ENV: 'production' }))
    ).toBe(false);
    expect(
      isProductionBlogIndexable(devEnv({ NEXT_PUBLIC_SITE_ENV: 'production' }))
    ).toBe(false);
    expect(
      isProductionBlogIndexable(devEnv({ NODE_ENV: 'production', NEXT_PUBLIC_ENV: 'production' }))
    ).toBe(false);
    expect(
      isProductionBlogIndexable(devEnv({ NODE_ENV: 'production', NEXT_PUBLIC_SITE_ENV: 'staging' }))
    ).toBe(false);
    expect(isProductionBlogIndexable(devEnv({}))).toBe(false);
    expect(
      isProductionBlogIndexable(devEnv({ YCN_EDITORIAL_PREVIEW: '1', NODE_ENV: 'development' }))
    ).toBe(false);
  });
  it('enforces M10-A approved editorial corrections on before-you-rebuild-your-business-website', () => {
    const firstGuide = articles.find(a => a.slug === 'before-you-rebuild-your-business-website');
    expect(firstGuide).toBeDefined();
    expect(firstGuide!.title).toBe('Before you rebuild your website, check these six things');

    const listBlocks = firstGuide!.body.filter((b): b is Extract<typeof b, { kind: 'list' }> => b.kind === 'list');
    expect(listBlocks).toHaveLength(2);
    expect(listBlocks[0].ordered).toBe(true);
    expect(listBlocks[0].items).toHaveLength(6);
    expect(listBlocks[0].items[5]).toBe('You can update a price, photo or service yourself, or you know who will.');

    expect(listBlocks[1].ordered).toBeUndefined();
    expect(listBlocks[1].items[4]).toBe(
      'If the current platform prevents basic changes or breaks regularly: consider a rebuild, with a written plan for moving your content.'
    );

    const exampleBlock = firstGuide!.body.find((b): b is Extract<typeof b, { kind: 'example' }> => b.kind === 'example');
    expect(exampleBlock?.text).toContain('a bigger moving banner');

    const proposalParagraph = firstGuide!.body.find(
      (b): b is Extract<typeof b, { kind: 'paragraph' }> => b.kind === 'paragraph' && b.text.includes('A useful proposal')
    );
    expect(proposalParagraph?.text).toContain(
      'It should state in writing who owns the site, where it is hosted, and what you receive at the end.'
    );

    const otherLists = articles
      .filter(a => a.slug !== 'before-you-rebuild-your-business-website')
      .flatMap(a => a.body)
      .filter((b): b is Extract<typeof b, { kind: 'list' }> => b.kind === 'list');
    expect(otherLists.every(l => !l.ordered)).toBe(true);
  });
  it('accepts only the expected HTTPS social platforms for actual owner videos', () => {
    expect(allowedSocialUrl('https://www.youtube.com/watch?v=abcdefghijk')).toBe(true);
    expect(allowedSocialUrl('https://www.instagram.com/reel/abc123/')).toBe(true);
    expect(allowedSocialUrl('https://youtu.be/abcdefghijk')).toBe(true);
    expect(allowedSocialUrl('https://evil.youtube.com/watch?v=no')).toBe(false);
    expect(allowedSocialUrl('https://youtube.com.evil.test/x')).toBe(false);
    expect(allowedSocialUrl('javascript:alert(1)')).toBe(false);
    expect(allowedSocialUrl('http://youtube.com/watch?v=abc')).toBe(false);
  });
  it('does not invent media or company achievements', () => {
    expect(galleryItems).toHaveLength(0);
    expect(studioUpdates).toHaveLength(0);
  });
});
