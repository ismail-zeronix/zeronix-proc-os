import { PageHead } from "@/components/app/page";

/** The one row on top of a list: title, a few quiet words, then its views, search and buttons at the right end. */
export function PageToolbar({ title, meta, children }: { title: React.ReactNode; meta?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <PageHead title={title} hint={meta}>
      {children}
    </PageHead>
  );
}
