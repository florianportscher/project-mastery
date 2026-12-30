/** Why an action failed, or nothing. */
export function Failure({ message }: { message: string | null }) {
  return (
    message && (
      <p role="alert" className="text-sm text-destructive">
        {message}
      </p>
    )
  );
}
