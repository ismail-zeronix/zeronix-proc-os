"use client";

import { Download, Loader2, Mail, MessageCircle, Paperclip, Send, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { openSend, sendPaper, type SendForm } from "@/app/(app)/papers/actions";
import { setQuoteStatus } from "@/app/(app)/quotes/actions";
import { startExport } from "@/components/export-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { errorText } from "@/lib/user-error";
import { waLink, waNumber, type PaperRef } from "@/lib/paper-message";

type Form = { to: string; cc: string; subject: string; body: string; attachPdf: boolean; message: string; phone: string; text: string };
const startOf = (d: SendForm): Form => ({ to: d.email, cc: "", subject: d.messages[0].subject, body: d.messages[0].body, attachPdf: true, message: d.messages[0].key, phone: d.phone ? `+${d.phone}` : "", text: d.whatsapp });

const sentLine = (l: NonNullable<SendForm["last"]>) =>
  `Last emailed ${new Date(l.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} to ${l.to}${l.by ? ` by ${l.by}` : ""}`;

/** On a phone the share sheet can hand the PDF itself to WhatsApp; a computer cannot, so there the file is downloaded. */
const canShareFiles = () => {
  try {
    return matchMedia("(pointer: coarse)").matches && !!navigator.canShare?.({ files: [new File(["x"], "x.pdf", { type: "application/pdf" })] });
  } catch {
    return false;
  }
};

/**
 * Send a paper: one window with everything filled in, by email with the PDF attached or as a WhatsApp message. The window
 * closes as soon as Send is pressed and the email goes in the background; what was typed is kept if it fails.
 */
export function SendPaper({ paper, label = "Send", iconOnly, variant = "outline", autoOpen }: { paper: PaperRef; label?: string; iconOnly?: boolean; variant?: React.ComponentProps<typeof Button>["variant"]; /** Open the window at once (after "Issue and send"); the ?then=send that asked for it is taken off the address. */ autoOpen?: boolean }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<SendForm | null>(null);
  const [problem, setProblem] = useState("");
  const [f, setF] = useState<Form | null>(null);
  const [tab, setTab] = useState<"email" | "whatsapp">("email");
  const [sending, setSending] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [shares, setShares] = useState(false);
  const asked = useRef(0);

  /** The share sheet may only open straight from a press, so the file is fetched as soon as the tab is. */
  const pick = (t: "email" | "whatsapp", d = data) => {
    setTab(t);
    if (t !== "whatsapp" || !d || file || !canShareFiles()) return;
    void fetch(d.pdfHref)
      .then((r) => (r.ok ? r.blob() : Promise.reject()))
      .then((b) => setFile(new File([b], d.pdfName, { type: "application/pdf" })))
      .catch(() => setShares(false));
  };

  const start = async () => {
    setOpen(true);
    setProblem("");
    setData(null);
    setF(null);
    setFile(null);
    setShares(canShareFiles());
    const mine = ++asked.current;
    const r = await openSend(paper).catch(() => ({ ok: false as const, error: "Could not reach the server. Please try again." }));
    if (mine !== asked.current) return;
    if (!r.ok) return setProblem(r.error);
    setData(r.data);
    setF(startOf(r.data));
    if (!r.data.email && r.data.phone) pick("whatsapp", r.data);
    else setTab("email");
  };

  useEffect(() => {
    if (!autoOpen) return;
    const u = new URL(window.location.href);
    u.searchParams.delete("then");
    window.history.replaceState(window.history.state, "", u);
    const t = setTimeout(() => void start(), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen]);

  const put = (k: "to" | "cc" | "subject" | "body" | "phone" | "text") => (e: { target: { value: string } }) => setF((p) => p && { ...p, [k]: e.target.value });
  const choose = (key: string) => {
    const m = data!.messages.find((x) => x.key === key)!;
    setF((p) => p && { ...p, message: key, subject: m.subject, body: m.body });
  };

  const email = async () => {
    if (!f || !data) return;
    if (!data.mailReady) {
      void startExport(data.pdfHref, data.pdfName.replace(/\.pdf$/, ""));
      window.location.href = `mailto:${encodeURIComponent(f.to.trim())}?${new URLSearchParams({ ...(f.cc.trim() ? { cc: f.cc.trim() } : {}), subject: f.subject, body: f.body }).toString().replace(/\+/g, "%20")}`;
      setOpen(false);
      return;
    }
    setOpen(false);
    setSending(true);
    const id = toast.loading(`Sending ${data.name} ${data.number} to ${f.to.trim()}…`);
    const fix = { label: "Fix", onClick: () => setOpen(true) };
    try {
      const r = await sendPaper(paper, f);
      if (r.ok) toast.success(`${data.number} emailed to ${f.to.trim()}${r.markedSent ? " and marked Sent" : ""}`, { id });
      else toast.error(r.error, { id, duration: 10_000, action: fix });
    } catch {
      toast.error("Could not reach the server. Nothing was sent.", { id, duration: 10_000, action: fix });
    } finally {
      setSending(false);
    }
  };

  const afterWhatsApp = () => {
    setOpen(false);
    if (!data?.draft) return;
    const mark = () => setQuoteStatus(paper.id, "sent").then(() => toast.success(`${data.number} marked Sent`), (e) => toast.error(errorText(e)));
    toast(`Did ${data.number} go out?`, { description: "It is still a draft.", duration: 20_000, action: { label: "Mark as sent", onClick: () => void mark() } });
  };
  const whatsapp = () => {
    if (!f || !data) return;
    const to = waNumber(f.phone, data.prefix);
    if (!to) return toast.error("That phone number does not look right. Start with the country code, such as " + data.prefix + ".");
    window.open(waLink(to, f.text), "_blank", "noopener");
    void startExport(data.pdfHref, data.pdfName.replace(/\.pdf$/, ""));
    afterWhatsApp();
  };
  const share = async () => {
    if (!f || !file) return;
    try {
      await navigator.share({ files: [file], text: f.text });
      afterWhatsApp();
    } catch {
      /* closed without sharing */
    }
  };

  return (
    <>
      <Button type="button" variant={variant} size={iconOnly ? "icon-sm" : "sm"} disabled={sending} onClick={() => void start()} aria-label={iconOnly ? label : undefined} title="Send by email or WhatsApp">
        {sending ? <Loader2 className="animate-spin" /> : <Send />} {!iconOnly && label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{data ? `Send ${data.name} ${data.name === "statement of account" ? "" : data.number}` : "Send"}</DialogTitle>
            <DialogDescription>{data ? `To ${data.partyName}${data.last ? `. ${sentLine(data.last)}` : ""}` : problem || "One moment…"}</DialogDescription>
          </DialogHeader>
          {!data || !f ? (
            !problem && (
              <div className="grid gap-3" aria-hidden="true">
                <Skeleton className="h-8 w-52" />
                <Skeleton className="h-8" />
                <Skeleton className="h-8" />
                <Skeleton className="h-60" />
              </div>
            )
          ) : (
            <Tabs value={tab} onValueChange={(v) => pick(v as typeof tab)}>
              <TabsList>
                <TabsTrigger value="email">
                  <Mail /> Email
                </TabsTrigger>
                <TabsTrigger value="whatsapp">
                  <MessageCircle /> WhatsApp
                </TabsTrigger>
              </TabsList>
              <TabsContent value="email">
                <form
                  className="grid gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void email();
                  }}
                >
                  <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-x-2 gap-y-2">
                    <Label htmlFor="sp-to">To</Label>
                    <Input id="sp-to" value={f.to} onChange={put("to")} placeholder="customer@example.com" autoFocus={!f.to} />
                    <Label htmlFor="sp-cc">Cc</Label>
                    <Input id="sp-cc" value={f.cc} onChange={put("cc")} placeholder="Optional, separate with commas" />
                    {data.messages.length > 1 && (
                      <>
                        <span className="text-sm font-medium">Text</span>
                        <div className="flex gap-1.5" role="group" aria-label="Which message">
                          {data.messages.map((m) => (
                            <Button key={m.key} type="button" size="xs" variant={f.message === m.key ? "secondary" : "ghost"} aria-pressed={f.message === m.key} onClick={() => choose(m.key)}>
                              {m.label}
                            </Button>
                          ))}
                        </div>
                      </>
                    )}
                    <Label htmlFor="sp-subject">Subject</Label>
                    <Input id="sp-subject" value={f.subject} onChange={put("subject")} />
                  </div>
                  <Textarea aria-label="Message" rows={11} value={f.body} onChange={put("body")} className="text-sm" />
                  {data.mailReady ? (
                    <label className="flex min-w-0 items-center gap-2 text-sm">
                      <Checkbox checked={f.attachPdf} onCheckedChange={(v) => setF({ ...f, attachPdf: !!v })} />
                      <Paperclip className="size-4 shrink-0 text-muted-foreground" />
                      <span className="truncate">{data.pdfName}</span>
                      <span className="ml-auto shrink-0 text-xs text-muted-foreground">Your signature is added</span>
                    </label>
                  ) : (
                    <p className="rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">Sending from here is not set up yet. This opens the message in your own email app and downloads the PDF for you to attach.</p>
                  )}
                  <DialogFooter>
                    <Button type="submit" disabled={!f.subject.trim() || (data.mailReady && !f.to.trim())}>
                      <Send /> {data.mailReady ? "Send" : "Open in my email app"}
                    </Button>
                  </DialogFooter>
                </form>
              </TabsContent>
              <TabsContent value="whatsapp">
                <form
                  className="grid gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (shares) void share();
                    else whatsapp();
                  }}
                >
                  {!shares && (
                    <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-x-2">
                      <Label htmlFor="sp-phone">Phone</Label>
                      <Input id="sp-phone" type="tel" value={f.phone} onChange={put("phone")} placeholder={`${data.prefix} …`} />
                    </div>
                  )}
                  <Textarea aria-label="WhatsApp message" rows={8} value={f.text} onChange={put("text")} className="text-sm" />
                  <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    {shares ? <Paperclip className="size-4 shrink-0" /> : <Download className="size-4 shrink-0" />}
                    {shares ? `${data.pdfName} goes with it. Choose WhatsApp, then the chat.` : `WhatsApp opens with this text, and ${data.pdfName} downloads: drop it into the chat.`}
                  </p>
                  <DialogFooter>
                    <Button type="submit" disabled={shares ? !file : !f.phone.trim()} pending={shares && !file}>
                      {shares ? <Share2 /> : <MessageCircle />} {shares ? (file ? "Share with the PDF" : "Making the PDF…") : "Open WhatsApp"}
                    </Button>
                  </DialogFooter>
                </form>
              </TabsContent>
            </Tabs>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
