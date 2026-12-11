import { Accordion } from "@/components/accordion";
import { EmployerForm } from "@/components/forms/employer-form";
import { Reveal } from "@/components/reveal";
import { PageHero } from "@/components/sections/page-hero";
import { Steps } from "@/components/sections/steps";
import { Button, Container, SectionHeading } from "@/components/ui";
import { employerFaqs, employerSteps } from "@/lib/content";
import { JsonLd } from "@/components/json-ld";
import { faqJsonLd } from "@/lib/seo";
import { fees } from "@/lib/fees";
import { photo } from "@/lib/images";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "For employers",
  description:
    `Find a pre-selected Volunteer Parachute Candidate for 9 hours a week in Croydon and South London. Employer sign-on is ${fees.employerSignOn.price} including VAT.`,
  path: "/employers",
});

const problems = [
  {
    pain: "Agencies send you forty CVs",
    fix: "We send four or five, each one screened, referenced and genuinely interviewable.",
  },
  {
    pain: "Nobody turns up on Monday",
    fix: "Every candidate gets a confirmation call the night before and a check-in on arrival.",
  },
  {
    pain: "You never speak to the same person twice",
    fix: "One named consultant with a direct line, from registration to replacement.",
  },
];

const guarantees = [
  { v: fees.employerSignOn.price, l: "Sign-on incl. VAT, with your first candidate’s first quarter" },
  { v: fees.employerAffiliation.price, l: "One-off affiliation incl. VAT, included in sign-on" },
  { v: fees.quarterlyArrangement.price, l: "Per candidate per quarter, incl. VAT" },
  { v: "2 wks", l: "Free replacement if it doesn’t work out" },
];

export default function EmployersPage() {
  return (
    <>
      <PageHero
        eyebrow="For employers"
        title={
          <>
            Why try a Volunteer <span className="text-zest">Parachute Candidate?</span>
          </>
        }
        lead="Cover a short-term staffing gap or see how a pre-selected candidate fits your team before offering a permanent role. Agree a weekly rota that suits you both, and pay the candidate £100 in expenses directly at the end of each week."
        pills={["9 hours per week", "3-month placements"]}
        primary={{ href: "#brief", label: "Tell us what you need" }}
        secondary={{ href: "/book", label: "Book a consultation" }}
        image={photo.warehouseTeam({ w: 900, h: 1100 })}
        imageAlt="Warehouse staff in hi-vis walking through a distribution centre"
      />

      <Guarantees />
      <Problems />

      <Steps
        eyebrow="How we work"
        title={
          <>
            A hiring process that
            <br />
            doesn&rsquo;t eat your week
          </>
        }
        lead="You’ve given us 15 minutes at the start. Now register your company. We do the rest and report back."
        steps={employerSteps}
        tone="dark"
      />

      <BriefSection />
      <Faqs />
    </>
  );
}

function Guarantees() {
  return (
    <section className="border-b-2 border-ink bg-zest">
      <Container className="py-10 sm:py-12">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
          {guarantees.map((g, i) => (
            <Reveal key={g.l} delay={i * 60}>
              <div className="flex flex-col">
                <dt className="sr-only">{g.l}</dt>
                <dd className="font-display text-[2.2rem] leading-none font-extrabold sm:text-5xl">
                  {g.v}
                </dd>
                <p className="mt-2 text-[0.84rem] font-semibold text-ink/70">{g.l}</p>
              </div>
            </Reveal>
          ))}
        </dl>
      </Container>
    </section>
  );
}

function Problems() {
  return (
    <section className="border-b-2 border-ink bg-bone py-16 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="Let's be honest"
          title={
            <>
              Staff who turn up, fit in and{" "}
              <span className="marker-coral">stay put</span>
            </>
          }
          lead="Three things clients tell us they hated about their last agency — and exactly what we do instead."
          className="max-w-2xl"
        />

        <ul className="mt-12 grid gap-5 md:grid-cols-3">
          {problems.map((p, i) => (
            <Reveal as="li" key={p.pain} delay={(i % 2) * 80}>
              <article className="flex h-full flex-col overflow-hidden rounded-4xl border-2 border-ink bg-white transition-transform duration-200 hover:-translate-y-1.5 hover:shadow-block-lg">
                <div className="flex items-start gap-3 border-b-2 border-ink bg-coral-soft p-6">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 border-ink bg-white">
                    <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="#FF6B5B" strokeWidth="3.2" strokeLinecap="round">
                      <path d="M4 4l8 8M12 4l-8 8" />
                    </svg>
                  </span>
                  <h3 className="text-[1.05rem] leading-snug font-extrabold">{p.pain}</h3>
                </div>
                <div className="flex flex-1 items-start gap-3 p-6">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 border-ink bg-zest">
                    <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="#14121A" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 8.5l3.5 3.5L13 4.5" />
                    </svg>
                  </span>
                  <p className="text-[0.93rem] leading-relaxed text-ink-2">{p.fix}</p>
                </div>
              </article>
            </Reveal>
          ))}
        </ul>
      </Container>
    </section>
  );
}

function BriefSection() {
  return (
    <section className="border-b-2 border-ink bg-bone py-16 sm:py-24">
      <Container>
        <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-14">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <SectionHeading
              eyebrow="Send a brief"
              title={
                <>
                  Tell us what
                  <br />
                  you&rsquo;re short of
                </>
              }
              lead="You’ll get a call from one of our consultants."
            />

            <ul className="mt-8 flex flex-col gap-3">
              {[
                "No obligation — no cost to enquire",
                "Commercially confidential — we never approach your staff",
              ].map((b) => (
                <li key={b} className="flex items-start gap-3 text-[0.93rem] text-ink-2">
                  <span className="mt-[3px] grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border-2 border-ink bg-zest">
                    <svg viewBox="0 0 16 16" className="h-2.5 w-2.5" fill="none" stroke="#14121A" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 8.5l3.5 3.5L13 4.5" />
                    </svg>
                  </span>
                  {b}
                </li>
              ))}
            </ul>

            <div className="mt-9 rounded-4xl border-2 border-ink bg-grape p-6 text-white">
              <p className="font-display text-[1.25rem] leading-snug font-extrabold">
                Register your company for {fees.employerSignOn.price} including VAT.
              </p>
              <p className="mt-2 text-[0.9rem] text-white/75">
                Includes your one-off affiliation and the first quarter for your first candidate.
              </p>
              <Button href="/register#employer" variant="zest" size="sm" className="mt-5">
                Register your company
              </Button>
            </div>
            <Button href="/parachute-positions#employers" variant="outline" size="sm" className="mt-4">
              More about Parachute Positions
            </Button>
          </div>

          <Reveal>
            <EmployerForm />
          </Reveal>
        </div>
      </Container>
    </section>
  );
}

function Faqs() {
  return (
    <section id="faqs" className="bg-cream py-16 sm:py-24">
      <Container size="narrow">
        <SectionHeading
          align="center"
          eyebrow="Employer FAQs"
          title="The practical questions"
          lead="Rates, replacements and how it works. If it's not covered, ask us directly."
        />
        <JsonLd data={faqJsonLd(employerFaqs)} />
        <Accordion items={employerFaqs} className="mt-12" />
      </Container>
    </section>
  );
}
