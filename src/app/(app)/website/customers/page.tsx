import { Laptop } from "lucide-react";
import { LIST_PAGE } from "@/components/list-page";
import { ListSearch } from "@/components/list-search";
import { Pager, PAGE_SIZE, pageParam } from "@/components/pager";
import { requireApp } from "@/lib/auth/session";
import { ago } from "@/lib/format";
import { listCustomers } from "@/lib/website/customer-sessions";
import { SESSION_IDLE_DAYS } from "@/lib/website/store-core";
import { SignOutButton } from "./sign-out-button";

export const metadata = { title: "Customers · Zeronix Website" };

const aed = (v: string) => `AED ${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** People who signed in to the shop with an email code, the devices they are signed in on, and a way to end those. */
export default async function CustomersPage({ searchParams }: PageProps<"/website/customers">) {
  await requireApp("website");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const page = pageParam(sp.page);
  const { rows, total } = await listCustomers(q, page, PAGE_SIZE);

  return (
    <div className={LIST_PAGE}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-sm font-semibold">
          Customers <span className="font-normal text-muted-foreground tabular-nums">{total}</span>
        </h1>
        <ListSearch placeholder="Name, email, phone or company" />
        <span className="ml-auto text-xs text-muted-foreground">Signed in with an email code. A device stays signed in for {SESSION_IDLE_DAYS} days after its last visit.</span>
      </div>
      {rows.length === 0 && <p className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">{q ? "No customer matches." : "Nobody has signed in yet."}</p>}
      <ul className="grid gap-2">
        {rows.map((c) => (
          <li key={c.id} className="grid gap-3 rounded-lg border bg-card p-3 text-sm lg:grid-cols-[17rem_12rem_1fr_auto]">
            <div className="grid min-w-0 content-start gap-0.5">
              <span className="truncate font-semibold">{c.name || c.email.split("@")[0]}</span>
              {c.company && <span className="truncate">{c.company}</span>}
              <a href={`mailto:${c.email}`} className="truncate text-primary hover:underline">
                {c.email}
              </a>
              {c.phone && (
                <a href={`tel:${c.phone}`} className="text-muted-foreground hover:underline">
                  {c.phone}
                </a>
              )}
            </div>
            <div className="grid content-start gap-0.5">
              <span className="font-medium tabular-nums">{c.orders === 0 ? "No orders" : `${c.orders} ${c.orders === 1 ? "order" : "orders"} · ${aed(c.spent)}`}</span>
              <span className="text-xs text-muted-foreground">Joined {ago(c.createdAt)}</span>
              {c.lastLoginAt && <span className="text-xs text-muted-foreground">Last code used {ago(c.lastLoginAt)}</span>}
            </div>
            <ul className="grid content-start gap-1 text-xs">
              {c.sessions.length === 0 && <li className="text-muted-foreground">Not signed in on any device</li>}
              {c.sessions.map((s) => (
                <li key={s.id} className="flex min-w-0 items-center gap-1.5">
                  <Laptop className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 truncate">
                    {s.device || "Unknown device"}
                    <span className="text-muted-foreground">
                      {[s.city, s.country].some(Boolean) ? ` · ${[s.city, s.country].filter(Boolean).join(", ")}` : ""} · seen {ago(s.lastSeenAt)}
                    </span>
                  </span>
                  <SignOutButton customerId={c.id} sessionId={s.id} who={c.name || c.email} />
                </li>
              ))}
            </ul>
            <div>{c.sessions.length > 0 && <SignOutButton customerId={c.id} sessionId={null} who={c.name || c.email} />}</div>
          </li>
        ))}
      </ul>
      <div className="flex">
        <div className="ml-auto">
          <Pager path="/website/customers" params={sp} page={page} total={total} showSingle />
        </div>
      </div>
    </div>
  );
}
