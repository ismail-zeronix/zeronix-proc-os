import { ContactView } from "@/app/(app)/contacts/contact-view";
import { requirePage } from "@/lib/access/guard";

export const metadata = { title: "Supplier" };

export default async function SupplierPage({ params, searchParams }: PageProps<"/suppliers/[id]">) {
  const access = await requirePage("suppliers.see");
  return <ContactView access={access} id={Number((await params).id)} from="suppliers" sp={await searchParams} />;
}
