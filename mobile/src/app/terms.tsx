import { LegalDocument } from "@/components/legal-document";
import { TERMS_EFFECTIVE_DATE, TERMS_OF_SERVICE, TERMS_VERSION } from "@/lib/legal";

export default function TermsScreen() {
  return (
    <LegalDocument
      title="이용약관"
      body={TERMS_OF_SERVICE}
      version={TERMS_VERSION}
      effectiveDate={TERMS_EFFECTIVE_DATE}
    />
  );
}
