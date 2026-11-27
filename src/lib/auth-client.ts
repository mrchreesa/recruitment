"use client";

import { emailOTPClient, magicLinkClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/** Browser side of sign-in: request a link or code, verify a code, sign out. */
export const authClient = createAuthClient({
  plugins: [magicLinkClient(), emailOTPClient()],
});
