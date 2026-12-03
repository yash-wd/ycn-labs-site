import { describe, it, expect } from 'vitest';
import {
  articles,
  allowedSocialUrl,
  estimatedReadMinutes,
  galleryItems,
  studioUpdates,
  visibleArticles,
} from '../lib/ycn-growth-content';

describe('YCN editorial safety and correctness', () => {
  it('contains original, separately-addressed article topics with unique stable slugs', () => {
    expect(articles.length).toBeGreaterThanOrEqual(3);
    expect(new Set(articles.map(a => a.slug)).size).toBe(articles.length);
    expect(articles.every(a => /^[a-z0-9-]+$/.test(a.slug))).toBe(true);
  });
  it('does not publish unreviewed drafts by default and keeps reviewedOn unset', () => {
    expect(articles.every(a => a.status === 'draft')).toBe(true);
    expect(articles.every(a => a.reviewedOn === undefined)).toBe(true);
    expect(visibleArticles()).toHaveLength(0);
    expect(articles.every(a => estimatedReadMinutes(a) >= 2)).toBe(true);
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
