import { ContactView } from "@/app/(app)/contacts/contact-view";
import { requirePage } from "@/lib/access/guard";
import { SEE_CONTACT } from "@/lib/contacts/guard";

export const metadata = { title: "Contact" };

export default async function ContactPage({ params, searchParams }: PageProps<"/contacts/[id]">) {
  const access = await requirePage(...SEE_CONTACT);
  return <ContactView access={access} id={Number((await params).id)} from="contacts" sp={await searchParams} />;
}
