import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { ChannelBand, SalesTeam } from "@/components/brand/sales-team";
import { CompanyFacts } from "@/components/brand/company-facts";
import { SisterBrands } from "@/components/brand/sister-brands";
import { WHATSAPP_CHANNEL } from "@/lib/sales-team";
import { Breadcrumbs, CtaStrip, quoteLink } from "@/components/catalog/page-parts";
import { getDeliveryRules, getPost, getSettings } from "@/lib/api";
import { LEGAL_NAME } from "@/lib/company";
import { deliveryZones, emirateList, type DeliveryRules } from "@/lib/delivery";
import { formatPrice } from "@/lib/price";

export const revalidate = 600;

/**
 * Company pages (about, privacy, terms, delivery-warranty...): posts of type "page", written and published in the
 * portal's Website › Content like any post, shown at the root of the site. Any other post type has its own address.
 */

const prose =
  "prose prose-base max-w-none lg:prose-lg prose-h2:text-h2 prose-h3:text-h3 prose-headings:font-heading prose-headings:font-semibold prose-headings:tracking-tight prose-a:text-brand-700 prose-a:underline-offset-2 prose-strong:text-ink prose-table:text-base prose-th:text-left";

export async function generateMetadata({ params }: PageProps<"/[page]">): Promise<Metadata> {
  const p = await getPost((await params).page);
  if (!p || p.type !== "page") return {};
  // an SEO title that already ends with the brand ("Privacy Policy · Zeronix Tech") must not get the template's brand again
  const { brand } = await getSettings();
  const own = p.seo.title;
  // short policy titles ("Terms of Use") name the legal company instead of the shop: Google flags titles under 30 characters
  const plain = p.title.length + brand.name.length + 3 < 30 ? { absolute: `${p.title} · ${LEGAL_NAME}` } : p.title;
  return { title: own ? (own.includes(brand.name) ? { absolute: own } : own) : plain, description: p.seo.description || p.excerpt, alternates: { canonical: p.path } };
}

export default async function CompanyPage({ params }: PageProps<"/[page]">) {
  const slug = (await params).page;
  const [p, { brand }, rules] = await Promise.all([getPost(slug), getSettings(), slug === "shipping" ? getDeliveryRules() : null]);
  if (!p) notFound();
  if (p.type !== "page") permanentRedirect(p.path);
  return (
    <>
      <article className="container-site grid gap-6 py-6 lg:py-8">
        <Breadcrumbs items={[{ href: p.path, label: p.title }]} />
        <h1 className="max-w-3xl text-h1">{p.title}</h1>
        {p.excerpt && <p className="max-w-3xl text-lead text-muted-ink">{p.excerpt}</p>}
        <div className={`${prose} max-w-3xl`}>
          {p.blocks.map((b, i) => (b.kind === "html" ? <div key={i} dangerouslySetInnerHTML={{ __html: b.html }} /> : null))}
          {/* the charges come from Website › Settings › Store, so this page always says what checkout charges */}
          {rules && <DeliveryCharges rules={rules} />}
        </div>
        <p className="text-sm text-muted-ink">Last updated {new Date(p.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p>
      </article>
      {/* our sister brands under the About text (its body is written in the portal; this part is coded, with real links) */}
      {slug === "about" && (
        <>
          <CompanyFacts />
          <SisterBrands />
          <section className="container-site grid gap-4 pb-6 sm:gap-6 lg:pb-10">
            <SalesTeam title="Meet our sales team" lead="Talk directly to the person who handles your kind of order: bulk and regional, networking, corporate accounts or export." />
            <ChannelBand href={brand.whatsappChannel ?? WHATSAPP_CHANNEL} />
          </section>
        </>
      )}
      <CtaStrip title="Equipping a team?" text="Tell us your industry and how many people. We reply with a shortlist and B2B pricing, usually within a working day." quoteHref={quoteLink({})} label={brand.ctaLabel} />
    </>
  );
}

const money = (n: number) => formatPrice(n.toFixed(2)) ?? `AED ${n}`;

/** "Delivery charges by emirate" on /shipping: the store's live charges and free-delivery amounts. */
function DeliveryCharges({ rules }: { rules: DeliveryRules }) {
  const zones = deliveryZones(rules);
  return (
    <section id="charges">
      <h2>Delivery charges by emirate</h2>
      {zones.every((z) => z.fee === 0) ? (
        <p>Delivery is free to every emirate.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Delivering to</th>
              <th>Delivery charge</th>
              <th>Free delivery on orders from</th>
            </tr>
          </thead>
          <tbody>
            {zones.map((z) => (
              <tr key={z.emirates.join()}>
                <td>{emirateList(z.emirates)}</td>
                <td>{z.fee === 0 ? "Free" : money(z.fee)}</td>
                <td>{z.fee === 0 ? "Every order" : z.freeAbove > 0 ? money(z.freeAbove) : "Not offered"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p>Charges include 5% VAT and are per order, however many items it has. The order total that counts for free delivery is the value of the products including VAT. Collecting your order from our office in Bur Dubai is always free.</p>
    </section>
  );
}
