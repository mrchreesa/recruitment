"use client";

import { createAuthClient } from "better-auth/react";

/** Browser side of sign-in: email + password sign in, session, sign out. */
export const authClient = createAuthClient();
