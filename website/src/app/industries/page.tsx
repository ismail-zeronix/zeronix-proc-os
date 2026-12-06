import type { Metadata } from "next";
import { PhotoCard } from "@/components/brand/cards";
import { CtaStrip, PageHero, quoteLink } from "@/components/catalog/page-parts";
import { BuyingLead } from "@/components/catalog/seo-blocks";
import { getIndustries, getSettings } from "@/lib/api";
import { imageFor } from "@/lib/images";

export const revalidate = 600;

export const metadata: Metadata = {
  title: "Business IT by industry in the UAE",
  description: "Business laptops, desktops, workstations and servers matched to how each UAE industry works: real estate, design, healthcare, finance and more.",
  alternates: { canonical: "/industries" },
};

/** Under the industry cards (SEO 2026-12-06: the page had under 100 words): how a setup is matched, in what the site already promises. */
const HOW = [
  "An architect, a clinic and a logistics desk all need a laptop, but not the same one. Each industry page starts from the work: the software a team runs, how many people share a desk or travel, what has to stay private and what has to run all day.",
  "From there we suggest setups by role, with business series that stay available for years, so new joiners get the same machine. Models carry Middle East part numbers where we stock them, and every order comes with a VAT invoice and delivery across the UAE.",
  "Buying for a whole team? Send the list of roles and headcount and we reply with options and B2B pricing, usually within a working day.",
];

export default async function IndustriesPage() {
  const [{ industries }, { brand }] = await Promise.all([getIndustries(), getSettings()]);
  return (
    <>
      <PageHero crumbs={[{ href: "/industries", label: "Industries" }]} tag="Solutions by industry" title="IT matched to the way your industry works" lead="Every team uses its machines differently. Pick your industry to see the setups, the UAE models and the specs that fit." />
      <section className="container-site py-8 sm:py-10">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          {industries.map((x) => (
            <PhotoCard key={x.slug} href={`/industries/${x.slug}`} title={x.name} icon={x.icon} ratio="4:3" photo={x.image?.src ?? imageFor(`industry-${x.slug}`)} subject={`${x.name}: ${x.summary}`} className="reveal" />
          ))}
        </div>
      </section>
      <BuyingLead title="How we match IT to your industry" paragraphs={HOW} />
      <CtaStrip title="Don't see your industry?" text="Tell us what your team does and we'll match the machines to the work, with B2B pricing." quoteHref={quoteLink({})} label={brand.ctaLabel} />
    </>
  );
}
