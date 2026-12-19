"use client";

import { usePathname } from "next/navigation";
import { siteInPath } from "@/lib/website/seo-projects-core";

/** The project of the page being shown, from its address: every button sends it along, so it can only change that website's data. */
export const useSite = () => siteInPath(usePathname()) ?? "";
