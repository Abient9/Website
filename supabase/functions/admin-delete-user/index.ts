// admin-delete-user Edge Function.
//
// Lets the site Admin delete ANOTHER user's account from the Users tab.
// Security, in order:
//   1. The caller's JWT is verified (never trust the request body).
//   2. The caller's profiles.role must be 'admin', checked server-side with
//      the service-role key — a normal user calling this gets 403.
//   3. An admin can never delete their own account here (and admin accounts
//      in general are refused, so the seeded Admin cannot be removed).
//   4. The target's avatar files are removed, then the Auth user is deleted
//      with the service-role key; profile/books/notes/commands follow via
//      ON DELETE CASCADE.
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
    console.error('[admin-delete-user] caller lookup failed:', callerError.message);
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
    return json({ error: 'Only an admin can delete users.' }, 403, headers);
  }

  // 3) Validate the target.
  let body: { userId?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid JSON body' }, 400, headers);
  }
  const targetId = typeof body.userId === 'string' ? body.userId.trim() : '';
  if (!UUID_REGEX.test(targetId)) {
    return json({ error: 'A valid userId is required.' }, 400, headers);
  }
  if (targetId === caller.id) {
    return json(
      { error: 'You cannot delete your own admin account here.' },
      400,
      headers
    );
  }

  const { data: targetProfile, error: targetError } = await admin
    .from('profiles')
    .select('id, name, role')
    .eq('id', targetId)
    .maybeSingle();
  if (targetError) {
    console.error('[admin-delete-user] target lookup failed:', targetError.message);
    return json({ error: 'Could not look up that user.' }, 500, headers);
  }
  if (!targetProfile) {
    return json({ error: 'User not found.' }, 404, headers);
  }
  if (targetProfile.role === 'admin') {
    return json({ error: 'Admin accounts cannot be deleted here.' }, 400, headers);
  }

  // 4) Delete avatar files (best effort), then the Auth user. The profile,
  //    books, notes and commands are removed by ON DELETE CASCADE.
  try {
    const { data: files } = await admin.storage
      .from('avatars')
      .list(targetId, { limit: 100 });
    if (files && files.length > 0) {
      await admin.storage
        .from('avatars')
        .remove(files.map((f) => `${targetId}/${f.name}`));
    }
  } catch {
    // Storage cleanup must not block the account deletion.
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(targetId);
  if (deleteError) {
    console.error('[admin-delete-user] deleteUser failed:', deleteError.message);
    return json({ error: 'Could not delete that user. Try again.' }, 500, headers);
  }

  return json(
    { ok: true, deletedUserId: targetId, deletedName: targetProfile.name },
    200,
    headers
  );
});
