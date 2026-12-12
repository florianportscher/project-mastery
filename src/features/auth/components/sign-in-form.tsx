"use client";

import { useActionState } from "react";
import {
  CheckEmail,
  EmailField,
  FormAlert,
  PasswordField,
  SubmitButton,
} from "@/features/auth/components/form-parts";
import { signIn } from "@/features/auth/server/actions";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldSeparator,
} from "@/components/ui/field";

type SignInFormProps = {
  /** Same-origin path to return to after signing in. */
  next: string;
  onReset: () => void;
};

export function SignInForm({ next, onReset }: SignInFormProps) {
  const [state, formAction] = useActionState(signIn, null);
  if (state?.ok) return <CheckEmail email={state.email} onBack={onReset} />;

  return (
    <form action={formAction}>
      <input type="hidden" name="next" value={next} />
      <FieldGroup>
        <FormAlert state={state} />
        <EmailField id="sign-in-email" state={state} />
        <PasswordField
          id="sign-in-password"
          state={state}
          autoComplete="current-password"
        />
        <SubmitButton intent="password">Sign in</SubmitButton>
        <FieldSeparator>or</FieldSeparator>
        <Field>
          {/* Skips the browser's check that the password is filled in. */}
          <SubmitButton intent="link" variant="outline" formNoValidate>
            Email me a sign-in link
          </SubmitButton>
          <FieldDescription className="text-center">
            No password needed: the link signs you in.
          </FieldDescription>
        </Field>
      </FieldGroup>
    </form>
  );
}
