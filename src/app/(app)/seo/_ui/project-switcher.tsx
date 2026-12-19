"use client";

import { Check, ChevronsUpDown, Globe, LayoutGrid, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SidebarGroup, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { siteInPath } from "@/lib/website/seo-projects-core";

interface Props {
  projects: { domain: string; name: string }[];
  admin: boolean;
}

/** The project being shown: the one in the address, or the only one there is. */
const useCurrent = (projects: Props["projects"]) => siteInPath(usePathname()) ?? (projects.length === 1 ? projects[0].domain : null);

/** Which website: the list of projects, opening the same page of the other one. */
function Projects({ projects, admin }: Props) {
  const pathname = usePathname();
  const inPath = siteInPath(pathname);
  const current = useCurrent(projects);
  const page = inPath ? pathname.slice(`/seo/${inPath}`.length) : "";
  return (
    <DropdownMenuContent align="start" className="w-64">
      {projects.map((p) => (
        <DropdownMenuItem key={p.domain} render={<Link href={`/seo/${p.domain}${page}`} />}>
          <Globe className="text-muted-foreground" />
          <span className="grid min-w-0 flex-1 leading-tight">
            <span className="truncate font-medium">{p.domain}</span>
            <span className="truncate text-xs text-muted-foreground">{p.name}</span>
          </span>
          {p.domain === current && <Check aria-label="Shown now" />}
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem render={<Link href="/seo?all=1" />}>
        <LayoutGrid className="text-muted-foreground" /> All projects
      </DropdownMenuItem>
      {admin && (
        <DropdownMenuItem render={<Link href="/seo/new" />}>
          <Plus className="text-muted-foreground" /> Add project
        </DropdownMenuItem>
      )}
    </DropdownMenuContent>
  );
}

/** At the top of the sidebar. */
export function ProjectSwitcher(props: Props) {
  const current = useCurrent(props.projects);
  return (
    <SidebarGroup className="pb-0">
      <SidebarMenu>
        <SidebarMenuItem>
          <DropdownMenu>
            <DropdownMenuTrigger render={<SidebarMenuButton variant="outline" tooltip={current ?? "Choose a project"} aria-label="Switch project" />}>
              <Globe />
              <span className="flex-1 truncate font-medium">{current ?? "Choose a project"}</span>
              <ChevronsUpDown className="ml-auto opacity-60" />
            </DropdownMenuTrigger>
            <Projects {...props} />
          </DropdownMenu>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarGroup>
  );
}

/** Phones have no sidebar: the same switcher above the page. */
export function ProjectSwitcherBar(props: Props) {
  const current = useCurrent(props.projects);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" className="h-11 w-full justify-start md:hidden" aria-label="Switch project" />}>
        <Globe />
        <span className="flex-1 truncate text-left">{current ?? "Choose a project"}</span>
        <ChevronsUpDown className="opacity-60" />
      </DropdownMenuTrigger>
      <Projects {...props} />
    </DropdownMenu>
  );
}
