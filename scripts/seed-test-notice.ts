/**
 * Local/test database guard & draft notice seeder (YCN-FULL-V1-ENQUIRY-01B).
 * Refuses to execute unless NEXT_PUBLIC_SITE_ENV === "test" AND DATABASE_URL
 * targets strictly localhost, 127.0.0.1, or ::1.
 */
import { pathToFileURL } from "node:url";
import { eq } from "drizzle-orm";
import { db } from "../lib/db/db";
import { privacyNoticeVersions } from "../lib/db/schema";
import {
  FORM_NOTICE_V1,
  parseLocalDatabaseUrl,
} from "../lib/contact/notices";

export function assertTestSeedAllowed(
  env: NodeJS.ProcessEnv = process.env
): { siteEnv: "test"; databaseHost: string } {
  if (env.NEXT_PUBLIC_SITE_ENV !== "test") {
    throw new Error(
      `Refusing to seed test privacy notice: NEXT_PUBLIC_SITE_ENV must be exactly "test" (got ${JSON.stringify(
        env.NEXT_PUBLIC_SITE_ENV ?? null
      )}).`
    );
  }

  const dbCheck = parseLocalDatabaseUrl(env.DATABASE_URL);
  if (!dbCheck.allowed || !dbCheck.host) {
    throw new Error(
      `Refusing to seed test privacy notice: DATABASE_URL must point to localhost, 127.0.0.1, or ::1 (reason=${dbCheck.reason}, host=${String(
        dbCheck.host
      )}).`
    );
  }

  return { siteEnv: "test", databaseHost: dbCheck.host };
}

export async function seedTestNotice(
  env: NodeJS.ProcessEnv = process.env
): Promise<{
  noticeVersionId: string;
  inserted: boolean;
  databaseHost: string;
}> {
  const { databaseHost } = assertTestSeedAllowed(env);
  const now = new Date("2026-12-07T00:00:00Z");

  const insertedRows = await db
    .insert(privacyNoticeVersions)
    .values({
      noticeVersionId: FORM_NOTICE_V1.versionId,
      noticeType: FORM_NOTICE_V1.noticeType,
      locale: FORM_NOTICE_V1.locale,
      jurisdictionScope: FORM_NOTICE_V1.jurisdictionScope,
      environmentScope: FORM_NOTICE_V1.scope,
      status: "published_immutable",
      defaultEnquiryBasisCode: FORM_NOTICE_V1.defaultEnquiryBasisCode,
      coversEnquiryProcessing: true,
      coversProductUpdatesEmail: false,
      contentSnapshot: FORM_NOTICE_V1.text,
      contentSha256: FORM_NOTICE_V1.sha256,
      documentUrl: FORM_NOTICE_V1.documentUrl,
      publishedAt: now,
      effectiveAt: now,
      supersededAt: null,
      ownerApprovedBy: "Seat #1 / Owner Draft Notice v1 (nonproduction test only)",
      ownerApprovedAt: now,
    })
    .onConflictDoNothing({
      target: privacyNoticeVersions.noticeVersionId,
    })
    .returning({ noticeVersionId: privacyNoticeVersions.noticeVersionId });

  if (insertedRows.length === 0) {
    const existing = await db
      .select({
        noticeVersionId: privacyNoticeVersions.noticeVersionId,
        environmentScope: privacyNoticeVersions.environmentScope,
        contentSha256: privacyNoticeVersions.contentSha256,
      })
      .from(privacyNoticeVersions)
      .where(eq(privacyNoticeVersions.noticeVersionId, FORM_NOTICE_V1.versionId))
      .limit(1);

    if (
      existing.length === 0 ||
      existing[0].environmentScope !== FORM_NOTICE_V1.scope ||
      existing[0].contentSha256 !== FORM_NOTICE_V1.sha256
    ) {
      throw new Error(
        `Existing ${FORM_NOTICE_V1.versionId} row does not match immutable draft v1 specification.`
      );
    }
  }

  return {
    noticeVersionId: FORM_NOTICE_V1.versionId,
    inserted: insertedRows.length > 0,
    databaseHost,
  };
}

const isDirectEntry =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectEntry) {
  seedTestNotice()
    .then((result) => {
      console.log(
        JSON.stringify({
          ok: true,
          noticeVersionId: result.noticeVersionId,
          inserted: result.inserted,
          databaseHost: result.databaseHost,
        })
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
