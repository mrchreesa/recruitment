"use client";

import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { uploadPresigned } from "@vercel/blob/client";
import {
  createContext,
  useActionState,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import { submitForm } from "@/app/actions/submit";
import { contact } from "@/lib/content";
import { CV_ACCEPT, cvBlobPath, cvFileProblem } from "@/lib/forms/cv";
import { FIELD_LABELS, type SubmissionType } from "@/lib/forms/definitions";
import { HONEYPOT_FIELD, IDLE, type SubmitState } from "@/lib/forms/submit-state";
import { Button, cx } from "../ui";

/* ------------------------------------------------------------------ */
/* Shared field chrome                                                 */
/* ------------------------------------------------------------------ */

const fieldBase =
  "w-full rounded-2xl border-2 border-line bg-white px-4 py-3.5 text-[0.95rem] text-ink " +
  "placeholder:text-ink-3/70 transition-colors duration-150 " +
  "hover:border-ink/35 focus:border-grape focus:outline-none " +
  "[&:user-invalid]:border-coral";

function Label({
  htmlFor,
  children,
  required,
  hint,
}: {
  htmlFor: string;
  children: ReactNode;
  required?: boolean;
  hint?: string;
}) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <label htmlFor={htmlFor} className="text-[0.83rem] font-bold tracking-tight text-ink">
        {children}
        {required && <span className="ml-1 text-coral">*</span>}
      </label>
      {hint && <span className="text-[0.72rem] text-ink-3">{hint}</span>}
    </div>
  );
}

export function Field({
  label,
  hint,
  required,
  type = "text",
  className,
  ...rest
}: {
  label: string;
  hint?: string;
  required?: boolean;
  type?: string;
  className?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className={className}>
      <Label htmlFor={id} required={required} hint={hint}>
        {label}
      </Label>
      <input id={id} type={type} required={required} className={fieldBase} {...rest} />
    </div>
  );
}

export function SelectField({
  label,
  options,
  placeholder = "Please choose…",
  required,
  hint,
  className,
  ...rest
}: {
  label: string;
  options: readonly string[];
  placeholder?: string;
  required?: boolean;
  hint?: string;
  className?: string;
} & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <div className={className}>
      <Label htmlFor={id} required={required} hint={hint}>
        {label}
      </Label>
      <div className="relative">
        <select
          id={id}
          required={required}
          defaultValue=""
          className={cx(fieldBase, "appearance-none pr-11")}
          {...rest}
        >
          <option value="" disabled>
            {placeholder}
          </option>
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="pointer-events-none absolute top-1/2 right-4 h-4 w-4 -translate-y-1/2 text-ink-3"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 6l4 4 4-4" />
        </svg>
      </div>
    </div>
  );
}

export function TextareaField({
  label,
  hint,
  required,
  rows = 4,
  className,
  ...rest
}: {
  label: string;
  hint?: string;
  required?: boolean;
  rows?: number;
  className?: string;
} & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return (
    <div className={className}>
      <Label htmlFor={id} required={required} hint={hint}>
        {label}
      </Label>
      <textarea id={id} rows={rows} required={required} className={cx(fieldBase, "resize-y")} {...rest} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Chip multi-select                                                   */
/* ------------------------------------------------------------------ */

export function ChipGroup({
  label,
  name,
  options,
  hint,
  className,
  single,
}: {
  label: string;
  /** Field name the picked chips are submitted under (one hidden input per pick). */
  name: string;
  options: readonly string[];
  hint?: string;
  className?: string;
  single?: boolean;
}) {
  const [picked, setPicked] = useState<string[]>([]);

  const toggle = (opt: string) =>
    setPicked((prev) =>
      single
        ? prev.includes(opt)
          ? []
          : [opt]
        : prev.includes(opt)
          ? prev.filter((p) => p !== opt)
          : [...prev, opt],
    );

  return (
    <fieldset className={className}>
      <legend className="mb-2 flex w-full items-baseline justify-between gap-3">
        <span className="text-[0.83rem] font-bold tracking-tight text-ink">{label}</span>
        {hint && <span className="text-[0.72rem] text-ink-3">{hint}</span>}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => {
          const on = picked.includes(opt);
          return (
            <button
              key={opt}
              type="button"
              onClick={() => toggle(opt)}
              aria-pressed={on}
              className={cx(
                "rounded-full border-2 px-4 py-2 text-[0.83rem] font-semibold tracking-tight transition-all duration-150",
                on
                  ? "border-ink bg-zest text-ink shadow-block"
                  : "border-line bg-white text-ink-2 hover:border-ink/40 hover:text-ink",
              )}
            >
              {opt}
            </button>
          );
        })}
      </div>
      {picked.map((p) => (
        <input key={p} type="hidden" name={name} value={p} />
      ))}
    </fieldset>
  );
}

/* ------------------------------------------------------------------ */
/* CV drop zone                                                        */
/* ------------------------------------------------------------------ */

/** Lets a child (the CV uploader) hold the submit button while it's busy. */
const FormBusyContext = createContext<(busy: boolean) => void>(() => {});

type Upload =
  | { kind: "idle" }
  | { kind: "uploading"; name: string; size: string; pct: number }
  | { kind: "done"; name: string; size: string; bytes: number; type: string; path: string }
  | { kind: "error"; message: string };

const kb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * Uploads the CV straight to private storage as soon as it's picked (CVs can be 10MB —
 * too big to send with the form), then submits only the stored path. A failed upload
 * never blocks the form: people can always send their details without a CV.
 */
export function FileDrop({
  label = "Upload your CV",
  hint = "PDF, DOC or DOCX · max 10MB",
  className,
}: {
  label?: string;
  hint?: string;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<Upload>({ kind: "idle" });
  const [dragging, setDragging] = useState(false);
  const setBusy = useContext(FormBusyContext);

  const accept = async (f: File | undefined) => {
    if (!f) return;
    const problem = cvFileProblem(f);
    if (problem) {
      setState({ kind: "error", message: problem });
      return;
    }
    setState({ kind: "uploading", name: f.name, size: kb(f.size), pct: 0 });
    setBusy(true);
    try {
      const blob = await uploadPresigned(cvBlobPath(crypto.randomUUID() + "." + f.name.split(".").pop()), f, {
        access: "private",
        handleUploadUrl: "/api/uploads/cv",
        contentType: f.type || undefined,
        onUploadProgress: ({ percentage }) =>
          setState((s) => (s.kind === "uploading" ? { ...s, pct: Math.round(percentage) } : s)),
      });
      setState({ kind: "done", name: f.name, size: kb(f.size), bytes: f.size, type: f.type, path: blob.pathname });
    } catch (error) {
      console.error("[cv] upload failed", error);
      setState({
        kind: "error",
        message: "Your CV didn't upload. Please try again — or tick 'I don't have a CV yet' below and we'll help you build one.",
      });
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const clear = () => setState({ kind: "idle" });

  return (
    <div className={className}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span className="text-[0.83rem] font-bold tracking-tight text-ink">{label}</span>
        <span className="text-[0.72rem] text-ink-3">{hint}</span>
      </div>

      {state.kind === "uploading" || state.kind === "done" ? (
        <div className="flex items-center gap-4 rounded-2xl border-2 border-ink bg-zest-soft p-4 animate-pop">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border-2 border-ink bg-zest">
            {state.kind === "uploading" ? (
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-ink/25 border-t-ink" />
            ) : (
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="#14121A" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 3v5h5M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5z" />
              </svg>
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[0.9rem] font-bold text-ink">{state.name}</span>
            {state.kind === "uploading" ? (
              <>
                <span className="block text-[0.76rem] text-ink-3" aria-live="polite">
                  Uploading… {state.pct}%
                </span>
                <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white">
                  <span className="block h-full rounded-full bg-ink transition-[width] duration-200" style={{ width: `${state.pct}%` }} />
                </span>
              </>
            ) : (
              <span className="block text-[0.76rem] text-ink-3">{state.size} · uploaded</span>
            )}
          </span>
          {state.kind === "done" && (
            <button
              type="button"
              onClick={clear}
              className="shrink-0 rounded-full border-2 border-ink/20 px-3 py-1.5 text-[0.76rem] font-semibold text-ink-2 transition-colors hover:border-ink hover:text-ink"
            >
              Remove
            </button>
          )}
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void accept(e.dataTransfer.files?.[0]);
          }}
          onClick={() => inputRef.current?.click()}
          className={cx(
            "flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-9 text-center transition-all duration-150",
            dragging
              ? "border-grape bg-grape-soft scale-[1.01]"
              : "border-ink/25 bg-cream/60 hover:border-grape hover:bg-grape-soft/60",
          )}
        >
          <span className="grid h-12 w-12 place-items-center rounded-2xl border-2 border-ink bg-white">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="#14121A" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V4M7 9l5-5 5 5M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
            </svg>
          </span>
          <span className="text-[0.92rem] font-bold text-ink">
            Drop your CV here, or <span className="text-grape underline decoration-zest-deep decoration-2 underline-offset-2">browse files</span>
          </span>
          <span className="text-[0.78rem] text-ink-3">
            No CV? No bother — tick the box below and we&rsquo;ll build one with you.
          </span>
        </div>
      )}

      {state.kind === "error" && (
        <p role="alert" className="mt-2.5 text-[0.8rem] leading-relaxed font-semibold text-coral">
          {state.message}
        </p>
      )}

      {state.kind === "done" && (
        <>
          <input type="hidden" name="cvPath" value={state.path} />
          <input type="hidden" name="cvName" value={state.name} />
          <input type="hidden" name="cvSize" value={state.bytes} />
          <input type="hidden" name="cvType" value={state.type} />
        </>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={CV_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => void accept(e.target.files?.[0])}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Checkbox                                                            */
/* ------------------------------------------------------------------ */

export function Check({
  label,
  className,
  ...rest
}: { label: ReactNode; className?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className={cx("flex items-start gap-3", className)}>
      <input
        id={id}
        type="checkbox"
        className="peer sr-only"
        {...rest}
      />
      <label
        htmlFor={id}
        className="mt-[1px] grid h-5 w-5 shrink-0 cursor-pointer place-items-center rounded-md border-2 border-ink bg-white transition-colors peer-checked:bg-zest peer-checked:[&>svg]:scale-100 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-zest-deep"
      >
        <svg viewBox="0 0 16 16" className="h-3 w-3 scale-0 transition-transform" fill="none" stroke="#14121A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 8.5l3.5 3.5L13 4.5" />
        </svg>
      </label>
      <label htmlFor={id} className="cursor-pointer text-[0.86rem] leading-relaxed text-ink-2">
        {label}
      </label>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Spam guards — shared by every public form                           */
/* ------------------------------------------------------------------ */

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

/**
 * Invisible-unless-needed Cloudflare Turnstile check plus a honeypot field bots fill in and
 * people never see. Renders no Turnstile at all until the site key is configured.
 */
export function FormGuards({ turnstileRef }: { turnstileRef: React.RefObject<TurnstileInstance | null> }) {
  return (
    <>
      <div aria-hidden="true" className="sr-only">
        <label>
          Leave this empty
          <input type="text" name={HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      {TURNSTILE_SITE_KEY && (
        <Turnstile
          ref={turnstileRef}
          siteKey={TURNSTILE_SITE_KEY}
          options={{ appearance: "interaction-only", size: "flexible" }}
        />
      )}
    </>
  );
}

/** The on-screen message for a failed submit, or null. */
export function SubmitProblem({ state, type }: { state: SubmitState; type: SubmissionType }) {
  if (state.status === "idle" || state.status === "success") return null;

  const phone = (
    <a href={contact.phoneHref} className="font-bold text-grape underline underline-offset-2">
      {contact.phone}
    </a>
  );

  let title: string;
  let body: ReactNode;
  switch (state.status) {
    case "invalid": {
      const labels: Record<string, string> = {
        ...FIELD_LABELS[type],
        consent: "Consent",
        rightToWork: "Right to work in the UK",
        cvPath: "Your CV",
      };
      title = "Please check a couple of things.";
      body = (
        <ul className="mt-1 list-disc pl-5">
          {Object.entries(state.fieldErrors).map(([field, message]) => (
            <li key={field}>
              <span className="font-semibold">{labels[field] ?? field}:</span> {message}
            </li>
          ))}
        </ul>
      );
      break;
    }
    case "rate_limited":
      title = "Too many attempts.";
      body = <>Please wait a few minutes and try again, or call us on {phone}.</>;
      break;
    case "verification_failed":
      title = "We couldn't confirm you're not a robot.";
      body = <>Please try again, or call us on {phone}.</>;
      break;
    default:
      title = "Sorry — that didn't send.";
      body = <>Please try again, or call us on {phone}. Nothing you typed has been cleared.</>;
  }

  return (
    <div role="alert" className="rounded-2xl border-2 border-coral bg-coral/10 px-5 py-4 text-[0.88rem] leading-relaxed text-ink">
      <p className="font-bold">{title}</p>
      <div className="text-ink-2">{body}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Form shell — saves the submission, then shows the success state     */
/* ------------------------------------------------------------------ */

type FormShellProps = {
  /** Which kind of submission this form saves as. */
  type: SubmissionType;
  children: ReactNode;
  submitLabel: string;
  successTitle: string;
  successBody: string;
  footnote?: ReactNode;
  /** Primary action on the success screen; falls back to "Back to home". */
  next?: { href: string; label: string };
  /**
   * When provided (even as ""), this form hands off to a Stripe Payment Link after saving instead
   * of showing a local success screen. An empty string displays the call-us fallback.
   */
  paymentUrl?: string;
  accent?: "zest" | "grape" | "coral";
  id?: string;
};

export function FormShell(props: FormShellProps) {
  // "Send another" remounts the form, which resets its fields and its submit state.
  const [round, setRound] = useState(0);
  return <FormShellRound key={round} {...props} onSendAnother={() => setRound((r) => r + 1)} />;
}

function FormShellRound({
  type,
  children,
  submitLabel,
  successTitle,
  successBody,
  footnote,
  accent = "zest",
  id,
  next,
  paymentUrl,
  onSendAnother,
}: FormShellProps & { onSendAnother: () => void }) {
  const action = useMemo(() => submitForm.bind(null, type), [type]);
  const [actionState, formAction, actionPending] = useActionState(action, IDLE);
  const [payState, setPayState] = useState<SubmitState>(IDLE);
  const [payPending, startPayTransition] = useTransition();
  const [unavailable, setUnavailable] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [, startTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const turnstileRef = useRef<TurnstileInstance | null>(null);
  const problemRef = useRef<HTMLDivElement>(null);

  const isPaymentFlow = paymentUrl !== undefined;
  const state = isPaymentFlow ? payState : actionState;
  const pending = isPaymentFlow ? payPending || redirecting : actionPending;

  // Turnstile tokens are single-use: get a fresh one after any failed attempt, and bring the message into view.
  useEffect(() => {
    if (state.status !== "idle" && state.status !== "success") {
      turnstileRef.current?.reset();
      problemRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [state]);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    // Submitting by hand (not via `action=`) stops React clearing the fields, so a failed send keeps everything typed.
    e.preventDefault();
    if (uploading || pending) return;
    if (isPaymentFlow) {
      if (!paymentUrl) {
        setUnavailable(true);
        return;
      }
      const data = new FormData(e.currentTarget);
      startPayTransition(async () => {
        const result = await submitForm(type, IDLE, data);
        if (result.status !== "success") {
          setPayState(result);
          return;
        }
        setRedirecting(true);
        const email = data.get("email");
        const url = new URL(paymentUrl);
        if (typeof email === "string" && email) url.searchParams.set("prefilled_email", email);
        if (result.ref) url.searchParams.set("client_reference_id", result.ref);
        window.location.assign(url.toString());
      });
      return;
    }
    const data = new FormData(e.currentTarget);
    startTransition(() => formAction(data));
  };

  if (!isPaymentFlow && state.status === "success") {
    return (
      <div
        id={id}
        className="animate-pop rounded-5xl border-2 border-ink bg-white p-8 text-center shadow-block-lg sm:p-12"
      >
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full border-2 border-ink bg-zest">
          <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="#14121A" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 13l5.5 5.5L20 6" />
          </svg>
        </span>
        <h3 className="mt-6 text-3xl font-extrabold sm:text-4xl">{successTitle}</h3>
        <p className="mx-auto mt-4 max-w-md text-[1rem] leading-relaxed text-ink-2">{successBody}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button href={next?.href ?? "/"} variant="ink" size="md">
            {next?.label ?? "Back to home"}
          </Button>
          <button
            type="button"
            onClick={onSendAnother}
            className="rounded-full border-2 border-ink/25 px-5 py-3 text-[0.9rem] font-semibold text-ink-2 transition-colors hover:border-ink hover:text-ink"
          >
            Send another
          </button>
        </div>
      </div>
    );
  }

  const busy = pending || uploading;

  return (
    <form
      id={id}
      onSubmit={onSubmit}
      noValidate={false}
      aria-busy={busy}
      className="rounded-5xl border-2 border-ink bg-white p-6 shadow-block-lg sm:p-9"
    >
      <FormBusyContext.Provider value={setUploading}>
        <div className="flex flex-col gap-6">{children}</div>
      </FormBusyContext.Provider>

      <FormGuards turnstileRef={turnstileRef} />

      <div ref={problemRef} className="mt-6 empty:hidden">
        <SubmitProblem state={state} type={type} />
      </div>

      <div className="mt-8 flex flex-col gap-4 border-t border-line pt-7 sm:flex-row sm:items-center sm:justify-between">
        {unavailable ? (
          <p role="status" className="w-full rounded-2xl border-2 border-ink bg-butter-soft px-5 py-4 text-[0.9rem] leading-relaxed text-ink">
            <span className="font-bold">Online payment is being set up.</span> Please call us on{" "}
            <a href={contact.phoneHref} className="font-bold text-grape underline underline-offset-2">
              {contact.phone}
            </a>{" "}
            to complete your registration.
          </p>
        ) : (
          <>
            {footnote ? (
              <p className="max-w-sm text-[0.78rem] leading-relaxed text-ink-3">{footnote}</p>
            ) : (
              <span />
            )}
            <Button
              type="submit"
              variant={accent}
              size="lg"
              disabled={busy}
              arrow={!busy}
              className={cx("shrink-0", busy && "opacity-80")}
            >
              {busy ? (
                <span className="flex items-center gap-2.5">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-ink/25 border-t-ink" />
                  {uploading ? "Uploading CV…" : redirecting ? "Redirecting to payment…" : "One moment…"}
                </span>
              ) : (
                submitLabel
              )}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}

export function FormSection({ title, step, children }: { title: string; step: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 border-ink bg-grape text-[0.7rem] font-extrabold text-white">
          {step}
        </span>
        <h3 className="font-display text-[1.05rem] font-extrabold tracking-tight">{title}</h3>
        <span className="h-[2px] flex-1 bg-line" />
      </div>
      {children}
    </section>
  );
}
