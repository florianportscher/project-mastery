"use client";

import { useActionState } from "react";
import {
  CheckEmail,
  EmailField,
  FormAlert,
  PasswordField,
  SubmitButton,
} from "@/features/auth/components/form-parts";
import { signUp } from "@/features/auth/server/actions";
import { FieldGroup } from "@/components/ui/field";

type SignUpFormProps = {
  /** Same-origin path to return to after confirming the email. */
  next: string;
  onReset: () => void;
};

export function SignUpForm({ next, onReset }: SignUpFormProps) {
  const [state, formAction] = useActionState(signUp, null);
  if (state?.ok) return <CheckEmail email={state.email} onBack={onReset} />;

  return (
    <form action={formAction}>
      <input type="hidden" name="next" value={next} />
      <FieldGroup>
        <FormAlert state={state} />
        <EmailField id="sign-up-email" state={state} />
        <PasswordField
          id="sign-up-password"
          state={state}
          autoComplete="new-password"
          minLength={8}
          maxLength={72}
          hint="At least 8 characters."
        />
        <SubmitButton>Create account</SubmitButton>
      </FieldGroup>
    </form>
  );
}
