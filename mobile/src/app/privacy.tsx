import { LegalDocument } from "@/components/legal-document";
import { PRIVACY_EFFECTIVE_DATE, PRIVACY_POLICY, PRIVACY_VERSION } from "@/lib/legal";

export default function PrivacyScreen() {
  return (
    <LegalDocument
      title="개인정보 처리방침"
      body={PRIVACY_POLICY}
      version={PRIVACY_VERSION}
      effectiveDate={PRIVACY_EFFECTIVE_DATE}
    />
  );
}
