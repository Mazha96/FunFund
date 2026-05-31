// Verifies the Clerk session JWT carried in the Authorization header.
// Used by every Edge Function so we know which user is calling.
//
// We use Clerk's official @clerk/backend SDK which validates the JWT against
// Clerk's public JWKS. Set CLERK_SECRET_KEY as a Supabase secret:
//   supabase secrets set CLERK_SECRET_KEY=sk_live_...

// @ts-expect-error: Deno-style import resolved at deploy time
import { verifyToken } from 'https://esm.sh/@clerk/backend@1.20.0';

export interface AuthedUser {
  userId: string; // Clerk user ID, e.g. "user_2abc..."
  sessionId: string;
}

export class UnauthorizedError extends Error {
  constructor(message = 'Unauthorized') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

export async function requireUser(req: Request): Promise<AuthedUser> {
  const auth = req.headers.get('authorization') ?? req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) throw new UnauthorizedError('Missing bearer token');
  const token = auth.slice(7).trim();

  // @ts-expect-error: Deno global at runtime
  const secretKey = Deno.env.get('CLERK_SECRET_KEY');
  if (!secretKey) throw new Error('CLERK_SECRET_KEY not configured');

  try {
    const payload = await verifyToken(token, { secretKey });
    if (!payload?.sub) throw new UnauthorizedError('No subject in token');
    return { userId: payload.sub as string, sessionId: payload.sid as string };
  } catch (e) {
    throw new UnauthorizedError(e instanceof Error ? e.message : 'Token verification failed');
  }
}

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/** Build a JSON Response with CORS headers. */
export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...corsHeaders },
  });
}
