import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { AttendanceCard, monthLabel, pickMonth } from "@/components/attendance/attendance-card";
import { TeamMatrix } from "@/components/attendance/team-matrix";
import { Figure, Figures } from "@/components/app/figures";
import { Block, LinkTabs, Page, PageHead } from "@/components/app/page";
import { StatusPill } from "@/components/app/status-pill";
import { db, schema } from "@/db";
import { requirePage } from "@/lib/access/guard";
import { dubaiMinutes, formatDuration, formatHm } from "@/lib/attendance";
import { monthAttendance, punchState, teamMonth } from "@/lib/attendance-data";
import { can } from "@/lib/auth/session";
import { dubaiToday } from "@/lib/dates";

export const metadata = { title: "Attendance" };

/**
 * Attendance: your own month, and for whoever may see the team, everyone's month and each person's days.
 * `?view=team`, `?person=<id>`, `?month=YYYY-MM`.
 */
export default async function AttendancePage({ searchParams }: PageProps<"/attendance">) {
  const access = await requirePage("attendance.see");
  const sp = await searchParams;
  const team = can(access, "attendance.team");
  const asked = Number(sp.person);
  const personId = team && Number.isInteger(asked) && asked > 0 ? asked : access.user.id;
  const view = team && sp.view === "team" && !sp.person ? "team" : "person";
  const { month } = pickMonth(sp.month);
  const q = (extra: Record<string, string>) => `/attendance?${new URLSearchParams({ ...extra, ...(sp.month ? { month } : {}) })}`;
  const tabs = team ? (
    <LinkTabs
      label="Whose"
      value={view === "team" ? "team" : personId === access.user.id ? "me" : "person"}
      options={[
        { key: "me", label: "My month", href: q({}) },
        { key: "team", label: "Team", href: q({ view: "team" }) },
        ...(personId !== access.user.id ? [{ key: "person", label: "One person", href: q({ person: String(personId) }) }] : []),
      ]}
    />
  ) : null;

  if (view === "team")
    return (
      <Page>
        <PageHead title="Attendance" hint={monthLabel(month)}>
          {tabs}
        </PageHead>
        <Block flush>
          <div className="p-3">
            <TeamMatrix rows={await teamMonth(month)} month={month} today={dubaiToday()} />
          </div>
        </Block>
      </Page>
    );

  const [[person], punch, data] = await Promise.all([
    db.select({ name: schema.users.name, jobTitle: schema.users.jobTitle, isActive: schema.users.isActive }).from(schema.users).where(eq(schema.users.id, personId)),
    punchState(personId),
    monthAttendance(personId, month),
  ]);
  if (!person) notFound();
  const { counts } = data;
  const daysIn = counts.present + counts.late;
  const away = counts.absent + counts.medical + counts.other;
  const mine = personId === access.user.id;
  return (
    <Page>
      <PageHead
        title={
          <>
            {mine ? "Attendance" : person.name}
            {punch.punchedIn ? <StatusPill tone="success">{punch.since ? `In since ${formatHm(dubaiMinutes(new Date(punch.since)))}` : "In"}</StatusPill> : <StatusPill tone="neutral">Not punched in</StatusPill>}
          </>
        }
        hint={[!mine && person.jobTitle, punch.workedMinutes > 0 && `${formatDuration(punch.workedMinutes)} today`].filter(Boolean).join(" · ") || undefined}
      >
        {tabs}
      </PageHead>
      <Figures>
        <Figure label={`Days in · ${monthLabel(month)}`} hint={daysIn ? `${Math.round((counts.present / daysIn) * 100)}% on time` : undefined}>
          {daysIn}
        </Figure>
        <Figure label="Late">{counts.late}</Figure>
        <Figure label="Days away" hint={away ? `${counts.medical} medical · ${counts.other} other · ${counts.absent} no reason` : undefined}>
          {away}
        </Figure>
        <Figure label="Hours worked" hint={daysIn ? `About ${formatDuration(data.totalMinutes / daysIn)} a day` : undefined}>
          {formatDuration(data.totalMinutes)}
        </Figure>
      </Figures>
      <AttendanceCard userId={personId} month={month} canEdit={mine || team} basePath={mine ? "/attendance" : `/attendance?person=${personId}`} data={data} summary={false} />
    </Page>
  );
}
