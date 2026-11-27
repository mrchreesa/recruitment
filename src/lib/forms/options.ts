/**
 * Choice lists that live with the forms rather than in site content.
 * Shared by the public form components (what people can pick) and the
 * server-side schemas (what we accept), so the two can't drift apart.
 */

/* Booking slots sit inside opening hours: Mon–Fri 9:30am–4:30pm, Saturday 10am–3pm. */
export const weekdaySlots = ["9:30am", "10:30am", "11:30am", "12:30pm", "1:30pm", "2:30pm", "3:30pm"] as const;
export const saturdaySlots = ["10:00am", "11:00am", "12:00pm", "1:00pm", "2:00pm"] as const;

export const callTypes = ["Phone call", "Video call", "In person"] as const;

export const bookingTopics = [
  "Hiring a Volunteer Parachute Candidate",
  "Registering my company",
  "Rates & how it works",
  "I'm looking for work",
] as const;

export const contactReasons = [
  "I'm looking for work",
  "I want to hire staff",
  "I'm already registered",
  "Something else",
] as const;
