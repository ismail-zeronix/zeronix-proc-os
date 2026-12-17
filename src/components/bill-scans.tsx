import { Plus } from "lucide-react";
import { FileTable, UploadDialog } from "@/components/files-ui";
import { Button } from "@/components/ui/button";
import type { Access } from "@/lib/auth/session";
import { financeViewerOf } from "@/lib/auth/visibility";
import { listFiles } from "@/lib/files-data";

/** The scanned supplier invoice, on its draft and on the saved bill. Kept in Files, for the accounts team only. */
export async function BillScans({ access, type, id, label }: { access: Access; type: "bill" | "bill_draft"; id: number; label: string }) {
  if (!access.finance || !access.apps.includes("files")) return null;
  const files = await listFiles(financeViewerOf(access), { relatedType: type, relatedId: id, finance: true });
  return (
    <section className="overflow-hidden rounded-xl border bg-card" aria-label="Scans">
      <div className="flex items-center gap-2 border-b px-3 py-1.5">
        <h2 className="text-sm font-medium">Scans</h2>
        <div className="ml-auto">
          <UploadDialog
            folder="suppliers"
            related={{ type, id }}
            relatedLabel={label}
            trigger={
              <Button type="button" variant="outline" size="sm">
                <Plus /> Add scan
              </Button>
            }
          />
        </div>
      </div>
      <FileTable rows={files.map((f) => ({ ...f, createdAt: f.createdAt.toISOString() }))} meId={access.user.id} isAdmin={access.user.role === "admin"} showFolder={false} empty="No scan yet." />
    </section>
  );
}
