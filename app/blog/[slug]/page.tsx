import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { JsonLd } from '@/components/JsonLd';
import styles from '@/components/growth/growth.module.css';
import {
  estimatedReadMinutes,
  getVisibleArticle,
  isProductionBlogIndexable,
  visibleArticles,
} from '@/lib/ycn-growth-content';

type PageProps = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return visibleArticles().map(post => ({ slug: post.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const article = getVisibleArticle(slug);
  if (!article) return { title: 'Article unavailable', robots: { index: false } };

  const canonicalUrl = `https://ycnlabs.com/blog/${article.slug}`;
  const leafTitle = article.seoTitle ?? article.title;
  const metaDescription = article.seoDescription ?? article.description;
  const canIndex = article.status === 'published' && isProductionBlogIndexable();

  return {
    title: leafTitle,
    description: metaDescription,
    authors: [{ name: article.authorName ?? 'YCN Labs' }],
    alternates: { canonical: canonicalUrl },
    openGraph: {
      type: 'article',
      locale: 'en_IN',
      url: canonicalUrl,
      siteName: 'YCN Labs',
      title: leafTitle,
      description: metaDescription,
      authors: article.authorName ? [article.authorName] : undefined,
      images: [
        {
          url: '/brand/full-v1.1.0/share.png',
          width: 1200,
          height: 630,
          alt: leafTitle,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: leafTitle,
      description: metaDescription,
      images: ['/brand/full-v1.1.0/share.png'],
    },
    robots: { index: canIndex, follow: true },
  };
}

export default async function BlogArticlePage({ params }: PageProps) {
  const { slug } = await params;
  const article = getVisibleArticle(slug);
  if (!article) notFound();

  const canonicalUrl = `https://ycnlabs.com/blog/${article.slug}`;
  const articleSchema = article.status === 'published'
    ? {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: article.title,
        description: article.seoDescription ?? article.description,
        url: canonicalUrl,
        mainEntityOfPage: canonicalUrl,
        author: {
          '@type': 'Person',
          name: article.authorName ?? 'Yaseen',
        },
        publisher: {
          '@type': 'Organization',
          name: 'YCN Labs',
          url: 'https://ycnlabs.com',
        },
      }
    : null;

  return (
    <div className={styles.page}>
      {articleSchema && <JsonLd data={articleSchema} />}
      <div className={`${styles.container} ${styles.narrow}`}>
        <nav className={styles.breadcrumb} aria-label="Breadcrumb"><Link href="/">Home</Link><span aria-hidden="true">/</span><Link href="/blog">Guides</Link><span aria-hidden="true">/</span><span>{article.category}</span></nav>
        {article.status === 'draft' && <p className={styles.notice}>Unpublished editorial draft for Owner fact-check and review. Not ready for public distribution.</p>}
        <p className={styles.eyebrow}>{article.category} · {estimatedReadMinutes(article)} min read</p>
        <h1 className={styles.h1}>{article.title}</h1>
        <p className={styles.lede}>{article.intro}</p>
        <div className={styles.meta}>
          {article.status === 'published' ? (
            <>
              <span>{article.authorName ? `${article.authorName} · YCN Labs` : 'YCN Labs'}</span>
              {article.publishedOn && <time dateTime={article.publishedOn}>{article.publishedOn}</time>}
            </>
          ) : (
            <span>YCN Labs · Editorial draft</span>
          )}
        </div>
        <article className={styles.article}>
          {article.body.map((block, i) => {
            if (block.kind === 'paragraph') return <p key={i}>{block.text}</p>;
            if (block.kind === 'heading') return <h2 key={i}>{block.title}</h2>;
            if (block.kind === 'list') {
              return block.ordered
                ? <ol key={i}>{block.items.map((item, j) => <li key={j}>{item}</li>)}</ol>
                : <ul key={i}>{block.items.map((item, j) => <li key={j}>{item}</li>)}</ul>;
            }
            if (block.kind === 'example') return <aside key={i} className={styles.example}><h3>{block.title}</h3><p>{block.text}</p></aside>;
            return <details key={i} className={styles.context}><summary>{block.title}</summary><p>{block.answer}</p></details>;
          })}
          <section className={styles.example} aria-labelledby="takeaway-heading"><h2 id="takeaway-heading" className={styles.h3}>The practical takeaway</h2><p>{article.takeaway}</p></section>
        </article>
        <div className={styles.related}>
          <Link href="/blog" className={styles.textLink}>← More practical guides</Link>
          <Link href="/contact" className={styles.button}>Discuss your situation ↗</Link>
        </div>
      </div>
    </div>
  );
}
