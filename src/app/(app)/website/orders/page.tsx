import Link from "next/link";
import { Pager, PAGE_SIZE, pageParam } from "@/components/pager";
import { requireApp } from "@/lib/auth/session";
import { ago } from "@/lib/format";
import { cn } from "@/lib/utils";
import { listOrders, orderCounts } from "@/lib/website/store";
import { ORDER_LABEL, ORDER_STATUSES, paymentLabel, unpaidCard, type OrderStatus } from "@/lib/website/store-core";
import { FileOutput, MessageCircle, Phone } from "lucide-react";
import { countryName } from "@/lib/countries";
import { AppLink } from "@/components/app-link";
import { OrderActions } from "./order-actions";
import { SalesOrderDialog } from "./sales-order-dialog";
import { ReviewRequest } from "./review-request";
import { reviewRequestsFor } from "@/lib/website/reviews";
import { REVIEW_AUTO_WINDOW_DAYS } from "@/lib/website/reviews-core";
import { LIST_PAGE } from "@/components/list-page";

export const metadata = { title: "Orders · Zeronix Website" };

/** Opens WhatsApp with the message an export order's photos go out with (the photos are attached there by hand). */
const photosLink = (o: { phone: string; name: string; number: string }) =>
  `https://wa.me/${o.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Hello ${o.name}, this is Zeronix Tech about your order ${o.number}. Here are the photos of your items before we deliver them to your cargo agent in Dubai.`)}`;

/** WhatsApp to a customer whose card payment did not go through. */
const payLink = (o: { phone: string; name: string; number: string }) =>
  `https://wa.me/${o.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Hello ${o.name}, this is Zeronix Tech about your order ${o.number}. We saw the card payment was not completed. Can we help, or would you like to pay on delivery instead?`)}`;

/** The sync note says the linked Sales order is gone (cancelled or deleted), not just a payment remark. */
const salesGone = (note: string) => /cancel|no longer exists/i.test(note);

const aed = (v: string) => `AED ${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Orders placed on the site's checkout, priced by the portal when they came in. */
export default async function OrdersPage({ searchParams }: PageProps<"/website/orders">) {
  await requireApp("website");
  const sp = await searchParams;
  const tab = String(sp.tab ?? "new");
  const status = (ORDER_STATUSES.find((s) => s === tab) ?? "new") as OrderStatus;
  const page = pageParam(sp.page);
  const [rows, counts] = await Promise.all([listOrders(status, page, PAGE_SIZE), orderCounts()]);
  // delivered orders: when the review link went (it also goes by itself, 3 days after delivery)
  const asked = status === "delivered" ? await reviewRequestsFor(rows.map((o) => o.id)) : new Map();
  // eslint-disable-next-line react-hooks/purity -- a server render: judged once, at render time
  const autoFrom = Date.now() - REVIEW_AUTO_WINDOW_DAYS * 86_400_000;

  return (
    <div className={LIST_PAGE}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-sm font-semibold">Orders</h1>
        <nav className="flex flex-wrap gap-1">
          {ORDER_STATUSES.map((s) => (
            <Link key={s} href={`/website/orders?tab=${s}`} className={cn("rounded-md px-2.5 py-1 text-sm", status === s ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>
              {ORDER_LABEL[s]} <span className="tabular-nums opacity-70">{counts[s] ?? 0}</span>
            </Link>
          ))}
        </nav>
        <span className="ml-auto text-xs text-muted-foreground">Checkout orders from the site. Prices include 5% VAT.</span>
      </div>
      {rows.length === 0 && <p className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">No {ORDER_LABEL[status].toLowerCase()} orders.</p>}
      <ul className="grid gap-2">
        {rows.map((o) => (
          <li key={o.id} className="grid gap-3 rounded-lg border bg-card p-3 lg:grid-cols-[16rem_1fr_auto]">
            <div className="grid content-start gap-0.5 text-sm">
              <span className="font-semibold">
                {o.number} · {aed(o.total)}
              </span>
              {o.delivery === "export" && <span className="justify-self-start rounded bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-900 dark:bg-sky-950/50 dark:text-sky-200">Export · {countryName(o.address.country ?? "")} · VAT 0%</span>}
              <span>{o.name}</span>
              {o.company && (
                <span>
                  {o.company}
                  {o.trn ? ` · TRN ${o.trn}` : ""}
                </span>
              )}
              <a href={`mailto:${o.email}`} className="text-primary hover:underline">
                {o.email}
              </a>
              <a href={`tel:${o.phone}`} className="text-muted-foreground hover:underline">
                {o.phone}
              </a>
              <span className="text-xs text-muted-foreground">
                {ago(o.createdAt)}
                {o.customerId ? " · signed-in customer" : " · guest"}
              </span>
            </div>
            <div className="grid content-start gap-1.5 text-sm">
              <ul className="grid gap-1">
                {o.items.map((i) => (
                  <li key={i.productId} className="flex flex-wrap gap-x-2">
                    <span className="tabular-nums">{i.qty} ×</span>
                    <Link href={`/website/products/${i.productId}`} className="font-medium hover:underline">
                      {i.name}
                    </Link>
                    <span className="text-muted-foreground">{i.mpn}</span>
                    <span className="ml-auto tabular-nums">{aed((Number(i.unitPrice) * i.qty).toFixed(2))}</span>
                  </li>
                ))}
              </ul>
              <p className="border-t pt-1.5 text-xs text-muted-foreground tabular-nums">
                {o.delivery === "delivery" && <>Delivery {Number(o.deliveryFee) ? aed(o.deliveryFee) : "free"} · </>}Before VAT {aed(o.subtotal)} · VAT {aed(o.vat)} · <span className="font-semibold text-foreground">Total {aed(o.total)}</span>
              </p>
              <p className="text-xs">
                <span className="font-medium">{o.payment === "card" ? "Pay online (Nomod)" : paymentLabel(o)}</span>
                {o.payment === "card" &&
                  (o.paidAt ? (
                    <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 font-medium text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200" title={o.paymentRef}>
                      Paid online {ago(o.paidAt)}
                    </span>
                  ) : unpaidCard(o) ? (
                    <span className="ml-1.5 rounded bg-red-100 px-1.5 py-0.5 font-medium text-red-900 dark:bg-red-950/50 dark:text-red-200" title={o.paymentRef || "No checkout opened"}>
                      Payment not completed: call the customer
                    </span>
                  ) : (
                    <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-900 dark:bg-amber-950/50 dark:text-amber-200" title={o.paymentRef || "No checkout opened"}>
                      Awaiting online payment: do not ship
                    </span>
                  ))}{" "}
                ·{" "}
                {o.delivery === "export" ? `To ${o.address.area}, ${countryName(o.address.country ?? "")}` : o.delivery === "pickup" ? "Collect from our office" : [o.address.street, o.address.area, o.address.emirate].filter(Boolean).join(", ")}
                {o.location && (
                  <>
                    {" · "}
                    <a href={`https://www.google.com/maps?q=${o.location.lat},${o.location.lng}`} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline" title={o.location.accuracy ? `Accurate to about ${Math.round(o.location.accuracy)} m` : undefined}>
                      Customer location on map
                    </a>
                  </>
                )}
              </p>
              {o.delivery === "export" && (
                <p className="text-xs">
                  <span className="font-medium">Cargo agent in Dubai:</span> {[o.address.agent?.name, o.address.agent?.phone, o.address.agent?.address].filter(Boolean).join(" · ") || <span className="font-medium text-amber-700 dark:text-amber-300">not given yet, ask the customer</span>}
                </p>
              )}
              {o.notes && <p className="text-xs whitespace-pre-wrap">Customer note: {o.notes}</p>}
            </div>
            <div className="grid content-start gap-2 lg:w-60">
              {o.salesOrderId && (
                <AppLink href={`/sales/orders/${o.salesOrderId}`} className={cn("inline-flex items-center gap-1.5 justify-self-start rounded-md border px-2 py-1 text-xs font-medium hover:bg-muted", salesGone(o.syncNote) && "line-through opacity-70")}>
                  <FileOutput className="size-3.5 text-muted-foreground" /> {o.salesOrderNumber}
                </AppLink>
              )}
              {unpaidCard(o) && o.phone && (
                <div className="flex flex-wrap gap-1.5">
                  <a href={payLink(o)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-md border border-red-300 px-2 py-1 text-xs font-medium text-red-800 hover:bg-red-50 dark:border-red-800 dark:text-red-200 dark:hover:bg-red-950/40">
                    <MessageCircle className="size-3.5" /> WhatsApp
                  </a>
                  <a href={`tel:${o.phone}`} className="inline-flex items-center gap-1.5 rounded-md border border-red-300 px-2 py-1 text-xs font-medium text-red-800 hover:bg-red-50 dark:border-red-800 dark:text-red-200 dark:hover:bg-red-950/40">
                    <Phone className="size-3.5" /> Call
                  </a>
                </div>
              )}
              {o.delivery === "export" && o.phone && (
                <a href={photosLink(o)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 justify-self-start rounded-md border px-2 py-1 text-xs font-medium hover:bg-muted">
                  <MessageCircle className="size-3.5 text-muted-foreground" /> Send photos on WhatsApp
                </a>
              )}
              {/* no Sales order yet, or the one it had was cancelled (the sync note says so) */}
              {(!o.salesOrderId || salesGone(o.syncNote)) && o.status !== "cancelled" && <SalesOrderDialog orderId={o.id} number={o.number} />}
              {o.syncNote && <p className="rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{o.syncNote}</p>}
              {o.status === "delivered" && (() => {
                const q = asked.get(o.id);
                return <ReviewRequest orderId={o.id} sent={q ? { when: q.sentAt ? ago(q.sentAt) : null, count: q.sentCount, error: q.error } : null} auto={!!o.deliveredAt && o.deliveredAt.getTime() > autoFrom} />;
              })()}
              <OrderActions id={o.id} status={o.status} note={o.internalNote} tracking={o.tracking} pickup={o.delivery === "pickup"} />
            </div>
          </li>
        ))}
      </ul>
      <div className="sticky bottom-(--mobile-nav-h) z-20 -mx-1 mt-auto flex min-h-12 items-center border-t bg-background/95 py-2 pr-1 pl-1 backdrop-blur md:pr-20">
        <div className="ml-auto"><Pager path="/website/orders" params={sp} page={page} total={counts[status] ?? 0} showSingle /></div>
      </div>
    </div>
  );
}
