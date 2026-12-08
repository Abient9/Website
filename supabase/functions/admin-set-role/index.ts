// admin-set-role Edge Function.
//
// Lets a site Admin make another user an admin (or remove admin from
// them) from the Users tab. Security, in order:
//   1. The caller's JWT is verified (never trust the request body).
//   2. The caller's profiles.role must be 'admin', checked server-side
//      with the service-role key — a normal user calling this gets 403.
//   3. An admin cannot change their own role here, and the last remaining
//      admin cannot be demoted (the site must never end up admin-less).
//   4. The role update runs with the service-role key, which is the only
//      path allowed past the guard_profile_role trigger.
// The service-role key lives ONLY in this function's environment.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// CORS: reflect valid http(s) origins (same approach as the scout function).
// Auth is a Bearer token, not a cookie, so reflecting the origin is safe.
function getCorsHeaders(origin: string | null): Record<string, string> {
  let allowedOrigin = '*';
  if (origin) {
    try {
      const parsed = new URL(origin);
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        parsed.origin === origin
      ) {
        allowedOrigin = parsed.origin;
      }
    } catch {
      // Not a parseable URL — keep the '*' fallback.
    }
  }
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };
}

function json(body: unknown, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers });
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  const headers = getCorsHeaders(req.headers.get('origin'));

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405, headers);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return json({ error: 'Server configuration missing' }, 500, headers);
  }

  // 1) Verify the caller's JWT.
  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return json({ error: 'Unauthorized' }, 401, headers);
  }
  const authed = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const {
    data: { user: caller },
    error: authError,
  } = await authed.auth.getUser();
  if (authError || !caller) {
    return json({ error: 'Unauthorized' }, 401, headers);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 2) Caller must be an admin (server-side check; UI hiding is not security).
  const { data: callerProfile, error: callerError } = await admin
    .from('profiles')
    .select('id, role')
    .eq('id', caller.id)
    .maybeSingle();
  if (callerError) {
    console.error('[admin-set-role] caller lookup failed:', callerError.message);
    return json(
      {
        error:
          'Could not verify admin role. Run supabase/migrations/004_admin_role.sql first.',
      },
      500,
      headers
    );
  }
  if (!callerProfile || callerProfile.role !== 'admin') {
    return json({ error: 'Only an admin can change user roles.' }, 403, headers);
  }

  // 3) Validate the target and the requested role.
  let body: { userId?: unknown; role?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid JSON body' }, 400, headers);
  }
  const targetId = typeof body.userId === 'string' ? body.userId.trim() : '';
  const role = body.role === 'admin' || body.role === 'user' ? body.role : null;
  if (!UUID_REGEX.test(targetId)) {
    return json({ error: 'A valid userId is required.' }, 400, headers);
  }
  if (!role) {
    return json({ error: "Role must be 'admin' or 'user'." }, 400, headers);
  }
  if (targetId === caller.id) {
    return json({ error: 'You cannot change your own role here.' }, 400, headers);
  }

  const { data: targetProfile, error: targetError } = await admin
    .from('profiles')
    .select('id, name, role')
    .eq('id', targetId)
    .maybeSingle();
  if (targetError) {
    console.error('[admin-set-role] target lookup failed:', targetError.message);
    return json({ error: 'Could not look up that user.' }, 500, headers);
  }
  if (!targetProfile) {
    return json({ error: 'User not found.' }, 404, headers);
  }
  if (targetProfile.role === role) {
    return json(
      { ok: true, userId: targetId, name: targetProfile.name, role, unchanged: true },
      200,
      headers
    );
  }

  // 4) Never demote the last remaining admin.
  if (targetProfile.role === 'admin' && role === 'user') {
    const { count, error: countError } = await admin
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'admin');
    if (countError) {
      console.error('[admin-set-role] admin count failed:', countError.message);
      return json({ error: 'Could not verify admin count.' }, 500, headers);
    }
    if ((count ?? 0) <= 1) {
      return json(
        { error: 'The last admin cannot be demoted. Make someone else admin first.' },
        400,
        headers
      );
    }
  }

  const { error: updateError } = await admin
    .from('profiles')
    .update({ role })
    .eq('id', targetId);
  if (updateError) {
    console.error('[admin-set-role] update failed:', updateError.message);
    return json({ error: 'Could not change that user’s role. Try again.' }, 500, headers);
  }

  return json(
    { ok: true, userId: targetId, name: targetProfile.name, role },
    200,
    headers
  );
});
