import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { saleResult, type SaleFacts } from "@/lib/sale-cost-rules";

vi.mock("server-only", () => ({}));

const facts = (f: Partial<SaleFacts>): SaleFacts => ({ subtotal: 1000, sale: 1000, project: false, goodsNet: 1000, typedNet: 1000, uncostedUnits: 0, stockCost: 0, typedCost: 0, direct: 0, estimate: null, estimateCovers: null, quoteSubtotal: null, uncostedLines: 0, ...f });

describe("what a sale cost, and how sure we are", () => {
  it("never calls a missing cost zero: no bill and no estimate means no profit figure", () => {
    expect(saleResult(facts({}))).toMatchObject({ state: "missing", cost: null, profit: null, margin: null, openGoods: 1000 });
  });
  it("does not take a delivery bill for the cost of the goods", () => {
    expect(saleResult(facts({ direct: 50 }))).toMatchObject({ state: "missing", posted: 50, profit: null });
  });
  it("uses the quote's cost until the bill is in, then the real one with the sale's other costs", () => {
    expect(saleResult(facts({ estimate: 700 }))).toMatchObject({ state: "estimated", cost: 700, profit: 300, margin: 30, openGoods: 1000 });
    expect(saleResult(facts({ estimate: 700, typedCost: 800, direct: 50 }))).toMatchObject({ state: "final", cost: 850, profit: 150, openGoods: 0 });
  });
  it("is part billed while stock units or typed goods still wait", () => {
    expect(saleResult(facts({ typedNet: 0, stockCost: 400, uncostedUnits: 1 }))).toMatchObject({ state: "part", profit: null });
    expect(saleResult(facts({ typedNet: 300, stockCost: 400, estimate: 650 }))).toMatchObject({ state: "part", cost: 650, profit: 350 });
    expect(saleResult(facts({ typedNet: 300, stockCost: 400, estimate: 350 }))).toMatchObject({ state: "part", cost: null, profit: null });
  });
  it("compares a part estimate with the part of the sale it covers", () => {
    expect(saleResult(facts({ estimate: 300, estimateCovers: 500, quoteSubtotal: 1000, uncostedLines: 1 }))).toMatchObject({ partial: true, base: 500, profit: 200, margin: 40 });
  });
  it("needs no goods bill for a service, and leaves projects to the project", () => {
    expect(saleResult(facts({ goodsNet: 0, typedNet: 0, direct: 200 }))).toMatchObject({ state: "service", cost: 200, profit: 800, openGoods: 0 });
    expect(saleResult(facts({ project: true, typedCost: 400 }))).toMatchObject({ state: "project", profit: null, openGoods: 0 });
  });
  it("follows credit notes: half the sale left, half the estimate; nothing left, nothing open", () => {
    expect(saleResult(facts({ sale: 500, estimate: 700 }))).toMatchObject({ cost: 350, profit: 150, openGoods: 500 });
    expect(saleResult(facts({ sale: 0 }))).toMatchObject({ state: "final", openGoods: 0 });
  });
});

describe("the delivery note without our header", () => {
  const OURS = ["Zeronix", "ZRNX", "100123456700003", "Bur Dubai", "zeronix.example", "AE070331234567890123456", "/logo.png", "/stamp.png", "#5b21b6", "Sami"];
  const brand = { company: "Zeronix Technology LLC", tagline: "", address: "Bur Dubai", website: "zeronix.example", mainPhone: "+971 4 000 0000", color: "#5b21b6", trn: "100123456700003", logoSrc: "/logo.png", stampSrc: "/stamp.png" };
  const inv = { number: "INV-ZRNX-0117490", supplyDate: "2026-12-01", customerRef: "PO-7", customerName: "Chess LLC", customerAddress: "Deira, Dubai", companyPhone: "", items: [{ id: 1, description: "Laptop", qty: 2, unitPrice: 500 }], vatPct: 5, subtotal: 1000, vatAmount: 50, total: 1050, status: "issued", author: { name: "Sami" }, order: null };
  const order = { number: "ZSO-2026-0001", dnNumber: "ZDN-2026-0001", deliveredOn: "2026-12-01", customerRef: "", receivedBy: "", deliveryAddress: "", company: { name: "Chess LLC", address: "Deira, Dubai", phone: "" }, contact: null, items: inv.items, vatPct: 5, subtotal: 1000, vatAmount: 50, total: 1050, status: "delivered", author: { name: "Sami" } };

  it.each(["invoice", "order"])("has nothing of ours on it, from an %s", async (kind) => {
    const { deliveryDoc, invoiceDeliveryDoc } = await import("@/lib/doc-views");
    const { SalesDocument } = await import("@/components/sales-document");
    const d = (plain: boolean) => (kind === "invoice" ? invoiceDeliveryDoc(inv as never, plain) : deliveryDoc(order as never, plain));
    const html = renderToStaticMarkup(createElement(SalesDocument, { d: d(true), brand: { ...brand, plain: true } }));
    for (const x of OURS) expect(html).not.toContain(x);
    for (const x of ["Chess LLC", "Laptop", "1,050.00", "Received by", kind === "invoice" ? "0117490" : "2026-0001"]) expect(html).toContain(x);
    const full = renderToStaticMarkup(createElement(SalesDocument, { d: d(false), brand }));
    for (const x of ["Zeronix Technology LLC", "/logo.png", "Laptop", kind === "invoice" ? "DN-0117490" : "ZDN-2026-0001"]) expect(full).toContain(x);
    expect(full).not.toContain("1,050.00");
  });
});
