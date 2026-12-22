"use client";

import { createContext, startTransition, useActionState, useContext, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { State } from "@/lib/actions";

const Pending = createContext(false);

export function SubmitButton({
  children,
  className = "btn btn-primary",
  pendingText = "Saving…",
}: {
  children: ReactNode;
  className?: string;
  pendingText?: string;
}) {
  const status = useFormStatus();
  const pending = useContext(Pending) || status.pending;
  return (
    <button type="submit" className={className} disabled={pending}>
      {pending ? pendingText : children}
    </button>
  );
}

/** A form that shows the error or success message returned by its server action. */
export function ActionForm({
  action,
  children,
  className,
  resetOnOk = true,
}: {
  action: (prev: State, fd: FormData) => Promise<State>;
  children: ReactNode;
  className?: string;
  resetOnOk?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnOk) ref.current?.reset();
  }, [state, resetOnOk]);
  return (
    <form
      ref={ref}
      className={className}
      onSubmit={(e) => {
        // Submitting by hand (instead of <form action>) keeps what was typed if there is an error.
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
    >
      <Pending value={pending}>{children}</Pending>
      {state?.error && (
        <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {state.error}
        </p>
      )}
      {state?.ok && state.ok !== "" && (
        <p role="status" className="mt-3 rounded-xl bg-brand-50 px-4 py-3 text-sm font-medium text-brand-800">
          {state.ok}
        </p>
      )}
    </form>
  );
}

/** A button that asks "are you sure?" before running a server action. */
export function ConfirmButton({
  action,
  message,
  children,
  className = "btn btn-danger",
}: {
  action: () => Promise<void>;
  message: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      <SubmitButton className={className} pendingText="Working…">
        {children}
      </SubmitButton>
    </form>
  );
}
