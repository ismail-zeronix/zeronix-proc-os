import { PurchaseOrderForm, type PurchaseOrderDraft } from "@/components/documents/purchase-order-form";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { addressText } from "@/lib/contacts/address";
import { getContact } from "@/lib/contacts/data";
import { DRAFT_SHAPE } from "@/lib/draft-kinds";
import { openDraft } from "@/lib/drafts";
import { unitsOfItems } from "@/lib/items-data";
import { getOrder } from "@/lib/orders-data";
import { linesToOrder } from "@/lib/purchase-orders-data";
import { orderOptions } from "@/lib/purchases-data";
import { quoteBrand } from "@/lib/quote-view";

export const metadata = { title: "New purchase order" };

/** An order to a supplier. `?supplier=` picks who, `?order=` fills in the goods of a customer order, `?draft=` carries on with a draft. */
export default async function NewPurchaseOrderPage({ searchParams }: PageProps<"/purchase-orders/new">) {
  const access = await requirePage("purchaseOrders.make");
  const sp = await searchParams;
  const withOrders = access.features.has("orders");
  const [c, orders, brand, draft, sale] = await Promise.all([
    Number(sp.supplier) > 0 ? getContact(Number(sp.supplier)) : null,
    withOrders ? orderOptions() : [],
    quoteBrand(),
    openDraft<PurchaseOrderDraft>(access.user.id, "po", Number(sp.draft), DRAFT_SHAPE.po),
    withOrders && Number(sp.order) > 0 && can(access, "orders.see") ? getOrder(Number(sp.order), viewerOf(access)) : null,
  ]);
  const lines = sale && sale.status !== "cancelled" ? await linesToOrder(sale.id) : [];
  const units = await unitsOfItems(lines.map((l) => l.itemId), access);
  return (
    <PurchaseOrderForm
      draft={draft}
      orders={orders}
      brand={brand}
      by={access.user.name}
      initial={{
        supplier: c ? { id: c.id, name: c.name, supplierTerms: c.supplier?.termsDays ?? null } : null,
        to: c ? { address: addressText(c), trn: c.taxNumber, phone: c.phone, nameAr: c.nameAr, paperLang: c.paperLang } : null,
        orderId: sale && sale.status !== "cancelled" ? sale.id : null,
        lines: lines.map((l) => ({ ...l, units: units.get(l.itemId ?? 0) })),
      }}
    />
  );
}
