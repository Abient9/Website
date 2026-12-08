// seed-admin Edge Function (one-time, idempotent).
//
// Creates the Admin account the same way the website creates every account:
// display name + password, where the name maps to a hidden internal address
// (name@users.cybervault.app — see nameToEmail in src/lib/vaultApi.ts).
// Logging in with the admin name + password on the normal login form then
// works with no special case in the frontend.
//
// SECRETS: the name and password come ONLY from the ADMIN_NAME and
// ADMIN_PASSWORD Supabase secrets, and the account is created with the
// service-role key. The password is never in frontend code, never in this
// file, and never returned in a response.
//
// IDEMPOTENT: if a profile with the admin name already exists, this does
// nothing except make sure its role is 'admin' (the password is NOT reset).
// Safe to invoke more than once. After the admin exists you may delete this
// function from the dashboard; re-deploying + invoking it later is harmless.
//
// Requires migration 004_admin_role.sql (profiles.role) to have been run.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// CORS: reflect valid http(s) origins (same approach as the scout function).
// Auth here is not cookie-based, and this function returns no user data.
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

/** Same mapping as the website: "Admin" -> "admin@users.cybervault.app". */
function nameToEmail(name: string): string {
  const slug = name.trim().toLowerCase().replace(/\s+/g, '');
  return `${slug}@users.cybervault.app`;
}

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
  const adminName = Deno.env.get('ADMIN_NAME')?.trim();
  const adminPassword = Deno.env.get('ADMIN_PASSWORD');

  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: 'Server configuration missing' }, 500, headers);
  }
  if (!adminName || !adminPassword) {
    return json(
      {
        error:
          'ADMIN_NAME / ADMIN_PASSWORD secrets are not set. Set them with: supabase secrets set ADMIN_NAME=Admin ADMIN_PASSWORD=<password>',
      },
      500,
      headers
    );
  }
  if (adminName.length < 2 || adminName.length > 24) {
    return json({ error: 'ADMIN_NAME must be 2 to 24 characters' }, 500, headers);
  }
  if (adminPassword.length < 8) {
    return json(
      { error: 'ADMIN_PASSWORD must be at least 8 characters' },
      500,
      headers
    );
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 1) Already seeded? A profile with this name (any case) means the admin
  //    account exists: only ensure the role, never reset the password.
  const { data: existingProfile, error: profileError } = await admin
    .from('profiles')
    .select('id, name, role')
    .ilike('name', adminName)
    .maybeSingle();

  if (profileError) {
    // Most likely migration 004 has not been run (no role column yet).
    console.error('[seed-admin] profile lookup failed:', profileError.message);
    return json(
      {
        error:
          'Could not read profiles. Run supabase/migrations/004_admin_role.sql first, then invoke seed-admin again.',
      },
      500,
      headers
    );
  }

  if (existingProfile) {
    if (existingProfile.role !== 'admin') {
      const { error: roleError } = await admin
        .from('profiles')
        .update({ role: 'admin' })
        .eq('id', existingProfile.id);
      if (roleError) {
        console.error('[seed-admin] role update failed:', roleError.message);
        return json({ error: 'Admin exists but role could not be set' }, 500, headers);
      }
    }
    return json(
      { ok: true, created: false, name: existingProfile.name, role: 'admin' },
      200,
      headers
    );
  }

  // 2) Auth user exists but has no profile with this name (e.g. created in
  //    the dashboard earlier)? Reuse it instead of failing on the email.
  const email = nameToEmail(adminName);
  let userId: string | null = null;

  const { data: userList, error: listError } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (!listError && userList?.users) {
    const match = userList.users.find(
      (u) => (u.email ?? '').toLowerCase() === email
    );
    if (match) userId = match.id;
  }

  // 3) Create the auth user. email_confirm: true so the name account can log
  //    in immediately (nothing is ever emailed to the internal address).
  //    The handle_new_user trigger creates the profile from display_name.
  if (!userId) {
    const { data: created, error: createError } =
      await admin.auth.admin.createUser({
        email,
        password: adminPassword,
        email_confirm: true,
        user_metadata: { display_name: adminName },
      });
    if (createError || !created?.user) {
      console.error(
        '[seed-admin] createUser failed:',
        createError?.message ?? 'no user returned'
      );
      return json({ error: 'Could not create the admin account' }, 500, headers);
    }
    userId = created.user.id;
  }

  // 4) Make sure the profile row exists with the exact name + admin role.
  //    (The trigger normally created it; upsert covers every other path.
  //    Service-role writes bypass RLS and the role guard trigger.)
  const { error: upsertError } = await admin
    .from('profiles')
    .upsert(
      { id: userId, name: adminName, role: 'admin' },
      { onConflict: 'id' }
    );
  if (upsertError) {
    console.error('[seed-admin] profile upsert failed:', upsertError.message);
    return json(
      { error: 'Admin auth user created but profile could not be saved' },
      500,
      headers
    );
  }

  return json({ ok: true, created: true, name: adminName, role: 'admin' }, 200, headers);
});
