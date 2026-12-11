"use client";

import {
  Check,
  ChipGroup,
  Field,
  FileDrop,
  FormSection,
  FormShell,
  SelectField,
  TextareaField,
} from "./form-kit";
import {
  availabilityOptions,
  contact,
  locations,
  payments,
  rotationOptions,
  workTypes,
} from "@/lib/content";
import { fees } from "@/lib/fees";

export function JobSeekerForm({
  id = "apply",
  paymentUrl = payments.candidateRegistration,
}: {
  id?: string;
  paymentUrl?: string;
}) {
  return (
    <FormShell
      type="candidate_registration"
      id={id}
      paymentUrl={paymentUrl}
      submitLabel={`Continue to payment — ${fees.candidateRegistration.price} incl. VAT`}
      accent="zest"
      successTitle="Nice one — that's in."
      successBody={`A consultant will call you back within 24 hours (Mon–Sat). Save our number, ${contact.phone}, so you don't miss us.`}
      footnote={
        <>
          You&rsquo;ll continue to our secure Stripe payment page to pay {fees.candidateRegistration.price} including VAT.
          No further fees at any time.
        </>
      }
    >
      <FormSection step="1" title="About you">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Full name" name="name" required autoComplete="name" placeholder="Jordan Okafor" />
          <Field
            label="Phone number"
            name="phone"
            type="tel"
            required
            autoComplete="tel"
            placeholder="07700 900123"
            hint="We'll text before we call"
          />
          <Field
            label="Email address"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@email.com"
          />
          <SelectField label="Your area" name="location" options={locations} required placeholder="Where are you based?" />
        </div>
      </FormSection>

      <FormSection step="2" title="The work you're after">
        <div className="grid gap-5 sm:grid-cols-2">
          <SelectField label="Type of work" name="workType" options={workTypes} required placeholder="Pick a sector" />
          <SelectField
            label="When can you start?"
            name="availability"
            options={availabilityOptions}
            required
            placeholder="Your availability"
          />
          <TextareaField
            label="Previous experience or qualifications?"
            name="experience"
            rows={3}
            placeholder="E.g. six months' bar work, Food Hygiene Level 2 — or nothing yet, that's fine."
            hint="First-timers welcome"
            className="sm:col-span-2"
          />
        </div>
        <ChipGroup label="Weekly pattern that suits you" name="rotation" options={rotationOptions} hint="Pick as many as you like" />
      </FormSection>

      <FormSection step="3" title="Your CV">
        <FileDrop />
        <Check
          name="noCv"
          label="I don't have a CV yet — please help me build one (it's free)"
        />
      </FormSection>

      <FormSection step="4" title="Registration & right to work">
        <TextareaField
          label="Tell us anything useful"
          name="message"
          rows={4}
          placeholder="Travel limits, physical restrictions, days or times you definitely can't work, or what you'd love to get into."
          hint="Optional"
        />

        <div className="rounded-3xl border-2 border-ink bg-cream/60 p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[0.92rem] font-extrabold text-ink">
                Volunteer Parachute Candidate Registration
              </p>
              <p className="mt-1 text-[0.82rem] leading-relaxed text-ink-2">
                {fees.candidateRegistration.breakdown}. Confirms your particulars meet regulations and registers your profile. After your
                Registration Pack there are no further fees at any time. If we later find you
                don&rsquo;t have the right to work in the UK, we will refund your {fees.candidateRegistration.price}.
              </p>
            </div>
            <div className="shrink-0 text-right">
              <span className="block font-display text-[1.6rem] leading-none font-extrabold">{fees.candidateRegistration.price}</span>
              <span className="mt-1 block text-[0.7rem] font-bold uppercase tracking-wider text-ink-3">
                Incl. VAT
              </span>
            </div>
          </div>
        </div>

        <Check
          name="rightToWork"
          required
          label={
            <>
              I confirm I have the{" "}
              <span className="font-semibold text-ink">legal right to work in the UK</span> (e.g. a
              UK/Irish passport, share code, or valid certificate) and understand I will need to
              provide proof before being put forward for a position.
            </>
          }
        />

        <Check
          name="consent"
          required
          label={
            <>
              I&rsquo;m happy for{" "}
              <span className="font-semibold text-ink">The JobFather</span> to contact me about work and to
              hold my details in line with their privacy policy.
            </>
          }
        />
      </FormSection>
    </FormShell>
  );
}
