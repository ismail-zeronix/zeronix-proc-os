import { TERMS } from "@/content/legal";
import { LegalPage } from "../legal-page";
import { PRODUCT } from "@/lib/product";

export const metadata = { title: `Terms of service · ${PRODUCT.name}` };

export default function TermsPage() {
  return <LegalPage doc={TERMS} />;
}
