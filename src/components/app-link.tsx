import Link from "next/link";

/** A link that is plain text for people who may not open what it leads to, instead of a dead end. */
export function AppLink({ can = true, children, ...rest }: React.ComponentProps<typeof Link> & { can?: boolean }) {
  if (can) return <Link {...rest}>{children}</Link>;
  return (
    <span className={rest.className} title={rest.title}>
      {children}
    </span>
  );
}
