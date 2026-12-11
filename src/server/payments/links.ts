import "server-only";

export const previousEmployerLinkId = "plink_1Ug1kODIFudheP1LYHsIzrFU";

export function employerCheckoutUrl(env: Record<string, string | undefined> = process.env): string {
  const url = env.STRIPE_EMPLOYER_LINK_URL?.trim();
  const id = env.STRIPE_EMPLOYER_LINK_ID?.trim();

  // The previous £1,250 link can still complete in-flight payments through the webhook.
  if (!url || !id || id === previousEmployerLinkId) return "";

  const checkout = URL.parse(url);
  if (!checkout || checkout.protocol !== "https:") return "";
  if (checkout.hostname === "buy.stripe.com" && checkout.pathname === "/00w4gz2fnd7U30nbj23Nm01") return "";

  return checkout.href;
}
