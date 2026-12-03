/** The message under a field (lib/validate.ts); its id matches the field's aria-describedby. */
export function ErrorText({ name, error, className = "" }: { name: string; error?: string; className?: string }) {
  if (!error) return null;
  return (
    <span id={`${name}-error`} role="alert" className={`text-xs font-medium text-red-700 ${className}`}>
      {error}
    </span>
  );
}
