import "server-only";
import { cache } from "react";
import { requireAccess } from "@/lib/auth/session";
import { helpFor } from "@/lib/help";
import { companyWords } from "@/lib/org";

/** The help this person gets: by their rights, what the company has, and its country. */
export const myHelp = cache(async () => helpFor(await requireAccess(), await companyWords()));
