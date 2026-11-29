import { PRIVACY } from "@/content/legal";
import { LegalPage } from "../legal-page";
import { PRODUCT } from "@/lib/product";

export const metadata = { title: `Privacy notice · ${PRODUCT.name}` };

export default function PrivacyPage() {
  return <LegalPage doc={PRIVACY} />;
}
