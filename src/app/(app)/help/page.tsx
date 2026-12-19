import { Mail } from "lucide-react";
import { Page, PageHead } from "@/components/app/page";
import { HelpList } from "@/components/help/help-list";
import { Button } from "@/components/ui/button";
import { supportEmail } from "@/lib/billing";
import { myHelp } from "./data";

export const metadata = { title: "Help" };

/** Every article this person can use. Reading it is allowed before punching in (data-punch-allow). */
export default async function HelpPage() {
  return (
    <div data-punch-allow>
      <Page>
        <PageHead title="Help" hint="Short answers, step by step">
          <Button variant="outline" nativeButton={false} render={<a href={`mailto:${supportEmail()}`} />}>
            <Mail /> Write to us
          </Button>
        </PageHead>
        <HelpList articles={await myHelp()} />
      </Page>
    </div>
  );
}
