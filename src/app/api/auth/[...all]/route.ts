import { getAuth } from "@/server/auth/auth";

/** Better Auth endpoints: sign-in links, codes, session, sign-out. */
async function handle(request: Request): Promise<Response> {
  return (await getAuth()).handler(request);
}

export const GET = handle;
export const POST = handle;
