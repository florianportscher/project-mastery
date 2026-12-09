"use client";

import { CircleAlertIcon, MailCheckIcon } from "lucide-react";
import { useFormStatus } from "react-dom";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { AuthFormState } from "@/features/auth/types";

export function fieldErrors(state: AuthFormState | null, field: string) {
  if (!state || state.ok) return undefined;
  return state.fieldErrors?.[field];
}

/** Renders field errors with an id the input points to via `aria-describedby`. */
export function FieldErrors({
  id,
  errors,
}: {
  id: string;
  errors: string[] | undefined;
}) {
  return (
    <FieldError id={id} errors={errors?.map((message) => ({ message }))} />
  );
}

/** The email field of both forms, refilled with the submitted address. */
export function EmailField({
  id,
  state,
}: {
  id: string;
  state: AuthFormState | null;
}) {
  const errors = fieldErrors(state, "email");
  return (
    <Field data-invalid={Boolean(errors)}>
      <FieldLabel htmlFor={id}>Email</FieldLabel>
      <Input
        id={id}
        name="email"
        type="email"
        autoComplete="email"
        required
        defaultValue={state?.email}
        aria-invalid={Boolean(errors)}
        aria-describedby={`${id}-error`}
      />
      <FieldErrors id={`${id}-error`} errors={errors} />
    </Field>
  );
}

/**
 * The password field of both forms. `hint` is shown under the input; other
 * props go to the input.
 */
export function PasswordField({
  id,
  state,
  hint,
  ...props
}: {
  id: string;
  state: AuthFormState | null;
  hint?: string;
} & Omit<React.ComponentProps<typeof Input>, "id" | "state">) {
  const errors = fieldErrors(state, "password");
  return (
    <Field data-invalid={Boolean(errors)}>
      <FieldLabel htmlFor={id}>Password</FieldLabel>
      <Input
        id={id}
        name="password"
        type="password"
        required
        aria-invalid={Boolean(errors)}
        aria-describedby={`${hint ? `${id}-hint ` : ""}${id}-error`}
        {...props}
      />
      {hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
      <FieldErrors id={`${id}-error`} errors={errors} />
    </Field>
  );
}

/**
 * A form error that belongs to no single field, such as wrong credentials.
 * Field errors render next to their inputs instead.
 */
export function FormAlert({ state }: { state: AuthFormState | null }) {
  if (!state || state.ok || state.fieldErrors) return null;
  return (
    <Alert variant="destructive">
      <CircleAlertIcon />
      <AlertDescription>{state.message}</AlertDescription>
    </Alert>
  );
}

type SubmitButtonProps = React.ComponentProps<typeof Button> & {
  /** Sent as the `intent` field; the spinner shows on the button that was clicked. */
  intent?: string;
};

export function SubmitButton({
  intent,
  children,
  ...props
}: SubmitButtonProps) {
  const { pending, data } = useFormStatus();
  const submitting = pending && (!intent || data?.get("intent") === intent);
  return (
    <Button
      type="submit"
      name={intent ? "intent" : undefined}
      value={intent}
      disabled={pending}
      {...props}
    >
      {submitting && <Spinner aria-hidden />}
      {children}
    </Button>
  );
}

export function CheckEmail({
  email,
  onBack,
}: {
  email: string;
  onBack: () => void;
}) {
  return (
    <div className="flex flex-col gap-4" role="status">
      <Alert>
        <MailCheckIcon />
        <AlertTitle>Check your inbox</AlertTitle>
        <AlertDescription>
          We sent a link to <span className="font-medium">{email}</span>. Open
          it on any device to continue.
        </AlertDescription>
      </Alert>
      <Button variant="ghost" onClick={onBack}>
        Use a different email
      </Button>
    </div>
  );
}
