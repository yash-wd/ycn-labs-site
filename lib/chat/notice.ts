import { ENQUIRY_NOTICE_REGISTRY, type EnquiryNoticeRecordSpec } from "../contact/notices";
import { ChatError, sha } from "./contract";

// Only a record designated for chat can activate production. Stage 5 owns
// this approval. A forms-only entry cannot supply a chat basis implicitly.
type ChatRecord = Omit<EnquiryNoticeRecordSpec, "defaultEnquiryBasisCode"> & {
  defaultEnquiryBasisCode: "voluntary_provision" | "consent";
  chat?: {
    active: true;
    processingBasis: "voluntary_provision" | "consent";
    grantBasis: "consent";
  };
};

export function productionNotice(registry: readonly ChatRecord[] = ENQUIRY_NOTICE_REGISTRY) {
  const active = registry.filter(record => record.chat?.active === true);
  const record = active[0];
  if (active.length !== 1 || !record?.chat || !record.versionId ||
      registry.filter(n => n.versionId === record.versionId).length !== 1 ||
      record.scope !== "production" || record.noticeType !== "enquiry" ||
      record.locale !== "en-IN" || record.jurisdictionScope !== "IN" ||
      !record.text.trim() || sha(record.text) !== record.sha256 ||
      !["consent", "voluntary_provision"].includes(record.chat.processingBasis) ||
      record.defaultEnquiryBasisCode !== record.chat.processingBasis ||
      record.chat.grantBasis !== "consent") {
    throw new ChatError(503, "NOTICE_UNAVAILABLE");
  }
  return { id: record.versionId, hash: record.sha256, scope: record.scope,
    processingBasis: record.chat.processingBasis, grantBasis: record.chat.grantBasis };
}
