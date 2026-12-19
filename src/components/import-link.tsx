import { Import } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { ImportKind } from "@/lib/import-center/kinds";

/** From a list to its place in the import centre. Show it only to who may bring that list in (importKinds). */
export function ImportLink({ kind }: { kind: ImportKind }) {
  return (
    <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/import#${kind}`} />}>
      <Import /> Import
    </Button>
  );
}
