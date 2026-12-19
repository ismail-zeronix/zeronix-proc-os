import { ContactView } from "@/app/(app)/contacts/contact-view";
import { requirePage } from "@/lib/access/guard";

export const metadata = { title: "Customer" };

export default async function CustomerPage({ params, searchParams }: PageProps<"/customers/[id]">) {
  const access = await requirePage("customers.see");
  return <ContactView access={access} id={Number((await params).id)} from="customers" sp={await searchParams} />;
}
