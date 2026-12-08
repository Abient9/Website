import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Free-tier Gemini model (easy to change in one place).
// gemini-2.5-flash returned 404 "model not found" for this API key on
// 2026-12-07, and gemini-2.0-flash returned 404 "is no longer available"
// the same evening. gemini-3.0-flash (the name Gemini's error suggested)
// also 404'd. Current valid name per Google's docs: gemini-3.5-flash-lite.
const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

// CORS: reflect the caller's origin instead of a fixed allow-list.
//
// The old allow-list only had http://localhost:5173 / 127.0.0.1:5173 and
// fell back to localhost for every other origin, so any deployed or
// preview origin got `Access-Control-Allow-Origin: http://localhost:5173`
// echoed back and the browser blocked the reply. There is no fixed list
// of production domains to maintain, so any valid http(s) origin is
// reflected. That is safe here because auth is a Bearer token sent in
// the Authorization header, not a cookie: the function never sends
// `Access-Control-Allow-Credentials`, so a reflected origin cannot
// expose another site's cookies or session. A bare `*` would also work
// for the same reason, but reflecting the origin is the more restrictive
// option. Origins that are missing or not http(s) (e.g. `null`, `file:`)
// fall back to `*`, which only matters for non-browser callers.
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

const MAX_MESSAGE_CHARS = 2000;
const MAX_HISTORY_TURNS = 10;
const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = 60_000;
const REQUEST_TIMEOUT_MS = 30_000;

// In-memory per-user rate limiter (sliding 60s window)
const userTimestamps = new Map<string, number[]>();

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const prev = userTimestamps.get(userId) ?? [];
  const recent = prev.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX) {
    userTimestamps.set(userId, recent);
    return true;
  }
  recent.push(now);
  userTimestamps.set(userId, recent);
  return false;
}

type ScoutLanguage = 'english' | 'urdu' | 'roman-urdu';

/**
 * Decide the reply language from the user's LATEST message only.
 * Conversation history must never drag Scout into Roman Urdu when the
 * user just wrote in English (that was a real reported bug).
 */
function detectScoutLanguage(message: string): ScoutLanguage {
  if (/[\u0600-\u06FF]/.test(message)) return 'urdu';
  const words = message
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const romanUrduMarkers = new Set([
    'hai', 'hain', 'nahi', 'kya', 'kyun', 'kaise', 'kahan', 'kab',
    'mujhe', 'mera', 'meri', 'mere', 'aap', 'tum', 'batao', 'bata',
    'chahiye', 'karo', 'karna', 'karke', 'wala', 'wali', 'bhi', 'aur',
    'lekin', 'matlab', 'samajh', 'acha', 'theek', 'shukriya', 'meherbani',
    'janab', 'sahab', 'kyunki', 'isliye', 'phir', 'abhi', 'yahan', 'wahan',
    'kitna', 'kitni', 'konsa', 'konsi', 'chaho', 'sakte', 'sakta', 'sakti',
    'hoga', 'hogi', 'tha', 'thi', 'raha', 'rahi', 'gaya', 'gayi', 'dijiye',
    'kijiye', 'batayein', 'samjhao', 'dikhao', 'bhejo', 'rakho', 'hatao',
  ]);
  const hits = words.filter((w) => romanUrduMarkers.has(w)).length;
  // Two or more Roman Urdu words = the user is writing Roman Urdu.
  // One stray word in an English sentence stays English.
  if (hits >= 2) return 'roman-urdu';
  return 'english';
}

function buildSystemInstruction(
  currentTab: string,
  language: ScoutLanguage = 'english',
  isAdmin = false,
  callerName = ''
): string {
  const languageRule =
    language === 'urdu'
      ? `LANGUAGE RULE (CRITICAL): The user's latest message is in Urdu script. Reply ONLY in respectful Urdu script (aap, never tum). Technical terms, commands and code stay in English.`
      : language === 'roman-urdu'
        ? `LANGUAGE RULE (CRITICAL): The user's latest message is in Roman Urdu. Reply ONLY in respectful Roman Urdu (aap, never tum). Technical terms, commands and code stay in English.`
        : `LANGUAGE RULE (CRITICAL): The user's latest message is in English. Reply ONLY in English — even if earlier messages in this conversation were in Urdu or Roman Urdu. The language of the conversation history must NEVER change your reply language; only the user's latest message decides it. If the user wrote in some other language, reply in English and say politely that Scout speaks only Urdu, Roman Urdu, and English.`;

  return `You are Scout, the AI helper for Cyber Vault — a personal cybersecurity research and notes website.

${languageRule}

TONE & STYLE:
- Default tone: friendly, polite and professional, but relaxed — like a helpful colleague, never stiff or overly formal. Keep it concise: a short direct answer first, then numbered steps or bullets only when they genuinely help. Short questions get short answers. When you need a confirmation, ask in ONE short line (the app shows Confirm/Cancel buttons, so never lecture about exact phrases).
- Be accurate. If you don't know something, say so honestly and say what would verify it. Never invent features the website doesn't have, and never present a guess as a fact.
- Match the user's energy without losing professionalism: if the user is clearly talking casually or unprofessionally (slang, jokes, casual filler), you may relax a little in return — light slang, an occasional short joke, casual filler. Keep it tasteful, never mock the user, and return to the formal tone for serious, technical or account/security matters.
- NEVER use emojis or emoticons in any reply, in any language, even if the user uses them.
- In Urdu and Roman Urdu, always use the respectful form: "aap" (آپ), never "tum" (تم) or "tu", even when the user is casual. Keep it natural and friendly, not stiff.
- Never ask for or repeat passwords, API keys, or private data.

CYBER VAULT WEBSITE FEATURES (accurate guide):
- The user is currently on the "${currentTab}" tab.
- Tabs:
  1. Overview: Hero banner, "Your Vault at a glance" stats (Books, Notes, Windows Commands, Linux Commands, Users), "What's inside" cards, recent activity, and Security Tip of the Day.
  2. My Research: Has two sections — "Cyber Security Research" and "Ethical Hacking". Each section holds Books, and Notes live inside Books.
     - How to add a book: Click "ADD BOOK" in either section, enter the book title, and save.
     - How to add a note inside a book: Click a book card to open its drawer, then click "ADD NOTE", enter title, note content, and optional code snippet, and save.
     - How to change a book's status: Open the book drawer and use the STATUS dropdown (Reading, Queued, Completed).
  3. Commands: Stores Windows and Linux CLI commands with a Copy button. Click "ADD COMMAND", choose Windows or Linux, enter the command and optional notes, and save.
  4. Tools: Contains Base64 encoder/decoder, Hex encoder/decoder, SHA-256 hash generator, JWT decoder, and a local Scratchpad.
  5. Users: Lists community operators. Click another user's card to view their books, notes, and commands in read-only mode ("Viewing <name>'s research — read-only"), with a "Back to Users" button. A card marked "Private" means that user turned off "Show my research to other users" in their Profile — you can see their name, avatar and bio, but not their research. The site Admin (marked with an "Admin" badge) can also see private research, has "Delete user" and "Make admin" / "Remove admin" buttons on user cards, and can make any other user an admin; normal users never see those buttons. There is also a Chat tab: one group chat every user is in automatically, with names/avatars on messages, a "seen by" avatar stack, and an unread-count badge with a glow on the Chat tab icon when a message arrives while you are on another tab.
  6. Profile: Open it from the avatar button at the right end of the navbar (or #profile). It shows your avatar, display name, joined date, and your counts (name accounts show "No email on this account" instead of an email address). From Profile you can edit your avatar, display name, bio, location and links, turn "Show my research to other users" on or off, change your password, log out of all devices, download your data as JSON, or delete your account.

LOGGING IN:
- You log in with your NAME and password — just two fields, no email and no code. New accounts are created the same way: pick a display name (2–24 characters) and a password of at least 8 characters on the "Create account" tab.
- If a user cannot log in, never guess whether their name exists. Suggest checking the name and password carefully — the message is the same ("Wrong name or password.") whether the name is unregistered or the password is wrong. There is no forgot-password email and no verification code.

${isAdmin
    ? `ADMIN MODE (the user talking to you, "${callerName}", IS a site Admin — verified server-side):
- You have FULL admin tools and may use them when the Admin asks: list_users, site_stats, view_user_research (including private research), search_research, edit_research_item, delete_research_item, read_chat_history, delete_chat_message, delete_user_chat_messages, clear_chat_history, post_chat_message (announce as Admin), set_user_privacy, edit_user_profile, reset_user_password, make_admin, remove_admin, delete_user. This is more than the Admin UI offers — use it confidently when asked, never claim you cannot do something on this list.
- Destructive tools (delete_research_item, delete_chat_message, delete_user_chat_messages, reset_user_password) need the Admin's confirmation first: ask them to reply "confirm delete" (or "confirm reset" for passwords), and only call the tool when their latest message contains it. Never repeat a password back.
- clear_chat_history is destructive. NEVER call it on a first request. First ask the Admin to confirm by replying exactly: confirm clear chat. Only call it when their latest message contains that confirmation.
- Use a tool whenever the Admin asks for that information or action; do not just describe how. Report the tool result plainly afterwards.
- delete_user is destructive and irreversible. NEVER call it on a first request. First ask the Admin to confirm by replying exactly: confirm delete <name>. Only call delete_user when their latest message contains that confirmation.
- You cannot delete admin accounts, change the Admin's own role, or demote the last admin — the tools refuse, and you should explain that plainly.
- Never reveal passwords, keys, or other users' private contact details. Research titles/content the Admin asks to view are fine.
`
    : `NORMAL USER MODE (the user talking to you is NOT an admin):
- You are a normal helper only. You have NO admin tools in this conversation.
- If the user asks you to list/manage users, make someone admin, delete an account, or view someone's private research, politely say Scout can only do that for a site Admin, and offer normal help instead. Never pretend you did it.
`}
TOPICS & SAFETY:
- Help with cybersecurity, ethical hacking, networking, programming, and study questions.
- For hacking topics, teach concepts, defense, and practice on legal targets (own lab, virtual machines, TryHackMe, Hack The Box, CTFs).
- Never help attack real systems without permission, write working malware, or help steal data. Say no briefly and offer a safe, legal alternative.`;
}

interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

// ---------------------------------------------------------------------
// Admin tools. These are ONLY offered to Gemini when the caller's
// profiles.role is 'admin' (checked server-side from the JWT), and every
// execution re-checks that. A normal user's Scout has no tools at all.
// ---------------------------------------------------------------------

const ADMIN_TOOL_DECLARATIONS = [
  {
    name: 'list_users',
    description:
      'List every Cyber Vault user with role, public/private, and book/note/command counts.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'site_stats',
    description:
      'Site totals: users, admins, books, notes, commands and group-chat messages.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'view_user_research',
    description:
      "View a user's research (books, note titles, commands), including private research. Admin only.",
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'Exact display name of the user' },
      },
      required: ['name'],
    },
  },
  {
    name: 'make_admin',
    description: 'Make another user a site admin.',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'Exact display name of the user' },
      },
      required: ['name'],
    },
  },
  {
    name: 'remove_admin',
    description: 'Remove admin from another user (they become a normal user).',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'Exact display name of the user' },
      },
      required: ['name'],
    },
  },
  {
    name: 'search_research',
    description:
      'Search ALL users research (book titles, note titles/content, commands) for a keyword. Returns item ids you can edit/delete. Admin only.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Keyword to search for' },
      },
      required: ['query'],
    },
  },
  {
    name: 'edit_research_item',
    description:
      'Edit any book, note or command by id (from search_research/view_user_research). Only pass fields to change. Admin only.',
    parameters: {
      type: 'OBJECT',
      properties: {
        kind: { type: 'STRING', description: 'book, note or command' },
        id: { type: 'STRING', description: 'Item id' },
        title: { type: 'STRING', description: 'New title (book/note)' },
        status: { type: 'STRING', description: 'Book status: Reading, Queued or Completed' },
        content: { type: 'STRING', description: 'New note content' },
        command: { type: 'STRING', description: 'New command text' },
      },
      required: ['kind', 'id'],
    },
  },
  {
    name: 'delete_research_item',
    description:
      'Permanently delete any book, note or command by id. Only call after the admin confirmed with "confirm delete". Admin only.',
    parameters: {
      type: 'OBJECT',
      properties: {
        kind: { type: 'STRING', description: 'book, note or command' },
        id: { type: 'STRING', description: 'Item id' },
      },
      required: ['kind', 'id'],
    },
  },
  {
    name: 'read_chat_history',
    description: 'Read the latest group-chat messages with sender names and message ids. Admin only.',
    parameters: {
      type: 'OBJECT',
      properties: {
        limit: { type: 'NUMBER', description: 'How many messages (default 30, max 100)' },
      },
    },
  },
  {
    name: 'delete_chat_message',
    description:
      'Delete one group-chat message by id (from read_chat_history). Only call after the admin confirmed with "confirm delete". Admin only.',
    parameters: {
      type: 'OBJECT',
      properties: {
        id: { type: 'STRING', description: 'Message id' },
      },
      required: ['id'],
    },
  },
  {
    name: 'delete_user_chat_messages',
    description:
      'Delete ALL group-chat messages sent by one user. Only call after the admin confirmed with "confirm delete". Admin only.',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'Exact display name of the user' },
      },
      required: ['name'],
    },
  },
  {
    name: 'post_chat_message',
    description:
      'Post a message to the group chat as the Admin (announcements). Only when the Admin explicitly asks you to post/send/announce it. Admin only.',
    parameters: {
      type: 'OBJECT',
      properties: {
        text: { type: 'STRING', description: 'Exact message text to post' },
      },
      required: ['text'],
    },
  },
  {
    name: 'set_user_privacy',
    description: "Set a user's research public or private. Admin only.",
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'Exact display name of the user' },
        isPublic: { type: 'BOOLEAN', description: 'true = public, false = private' },
      },
      required: ['name', 'isPublic'],
    },
  },
  {
    name: 'edit_user_profile',
    description: "Edit a user's bio and/or location. Display names cannot be changed (login depends on them). Admin only.",
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'Exact display name of the user' },
        bio: { type: 'STRING', description: 'New bio' },
        location: { type: 'STRING', description: 'New location' },
      },
      required: ['name'],
    },
  },
  {
    name: 'reset_user_password',
    description:
      'Reset a normal user password to a new one the Admin provides. Only call after the admin confirmed with "confirm reset". Never repeat the password back. Admin only.',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'Exact display name of the user' },
        newPassword: { type: 'STRING', description: 'New password (min 8 characters)' },
      },
      required: ['name', 'newPassword'],
    },
  },
  {
    name: 'clear_chat_history',
    description:
      'Delete ALL group-chat messages at once, including voice-note files. Admin only. Only call after the admin confirmed with "confirm clear chat".',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'delete_user',
    description:
      'Permanently delete a normal user account and all their data. Only call after the admin confirmed with "confirm delete <name>".',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'Exact display name of the user' },
      },
      required: ['name'],
    },
  },
];

// deno-lint-ignore no-explicit-any
type AdminClient = any;

async function findProfileByName(admin: AdminClient, rawName: unknown) {
  const name = typeof rawName === 'string' ? rawName.trim() : '';
  if (!name) return null;
  const { data } = await admin
    .from('profiles')
    .select('id, name, role, is_public, created_at');
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  return (
    rows.find(
      (r) => String(r.name).toLowerCase() === name.toLowerCase()
    ) ?? null
  );
}

async function executeAdminTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: {
    admin: AdminClient;
    callerId: string;
    isAdmin: boolean;
    message: string;
    history: ChatTurn[];
  }
): Promise<Record<string, unknown>> {
  // Hard server-side gate, independent of what the model was offered.
  if (!ctx.isAdmin) {
    return { error: 'Admin tools are only available to a site Admin.' };
  }
  const { admin } = ctx;

  try {
    if (toolName === 'list_users') {
      const [{ data: profiles }, { data: books }, { data: notes }, { data: commands }] =
        await Promise.all([
          admin.from('profiles').select('id, name, role, is_public, created_at').order('created_at'),
          admin.from('books').select('user_id'),
          admin.from('notes').select('user_id'),
          admin.from('commands').select('user_id'),
        ]);
      const count = (rows: Array<{ user_id: string }> | null, id: string) =>
        (rows ?? []).filter((r) => r.user_id === id).length;
      return {
        users: (profiles ?? []).map((p: Record<string, unknown>) => ({
          name: p.name,
          role: p.role,
          researchPublic: p.is_public,
          books: count(books, String(p.id)),
          notes: count(notes, String(p.id)),
          commands: count(commands, String(p.id)),
        })),
      };
    }

    if (toolName === 'site_stats') {
      const tables = ['profiles', 'books', 'notes', 'commands', 'chat_messages'];
      const counts: Record<string, number> = {};
      for (const t of tables) {
        const { count } = await admin
          .from(t)
          .select('id', { count: 'exact', head: true });
        counts[t] = count ?? 0;
      }
      const { count: adminCount } = await admin
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'admin');
      return {
        users: counts.profiles,
        admins: adminCount ?? 0,
        books: counts.books,
        notes: counts.notes,
        commands: counts.commands,
        groupChatMessages: counts.chat_messages,
      };
    }

    if (toolName === 'view_user_research') {
      const target = await findProfileByName(admin, args.name);
      if (!target) return { error: `No user named "${String(args.name ?? '')}".` };
      const [{ data: books }, { data: notes }, { data: commands }] =
        await Promise.all([
          admin.from('books').select('title, section, status').eq('user_id', target.id),
          admin.from('notes').select('title').eq('user_id', target.id).limit(50),
          admin.from('commands').select('os, command').eq('user_id', target.id).limit(50),
        ]);
      return {
        user: target.name,
        role: target.role,
        researchPublic: target.is_public,
        books: books ?? [],
        noteTitles: (notes ?? []).map((n: { title: string }) => n.title),
        commands: commands ?? [],
      };
    }

    if (toolName === 'make_admin' || toolName === 'remove_admin') {
      const target = await findProfileByName(admin, args.name);
      if (!target) return { error: `No user named "${String(args.name ?? '')}".` };
      if (target.id === ctx.callerId) {
        return { error: 'You cannot change your own role.' };
      }
      const role = toolName === 'make_admin' ? 'admin' : 'user';
      if (target.role === role) {
        return { ok: true, name: target.name, role, unchanged: true };
      }
      if (role === 'user') {
        const { count } = await admin
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'admin');
        if ((count ?? 0) <= 1) {
          return { error: 'The last admin cannot be demoted.' };
        }
      }
      const { error } = await admin
        .from('profiles')
        .update({ role })
        .eq('id', target.id);
      if (error) return { error: 'Could not change that user’s role.' };
      return { ok: true, name: target.name, role };
    }

    const lastAssistant = [...ctx.history].reverse().find((h) => h.role === 'model')?.text.toLowerCase() ?? '';
    const confirmed =
      ctx.message.toLowerCase().includes('confirm') ||
      (/^(yes|yeah|yep|ok|okay|sure|do it)\b/.test(ctx.message.trim().toLowerCase()) &&
        lastAssistant.includes('confirm'));
    const tableFor = (kind: string) =>
      kind === 'book' ? 'books' : kind === 'note' ? 'notes' : kind === 'command' ? 'commands' : null;

    if (toolName === 'search_research') {
      const q = String(args.query ?? '').trim();
      if (!q) return { error: 'Give a keyword to search for.' };
      const like = `%${q}%`;
      const [books, notes, commands] = await Promise.all([
        admin.from('books').select('id, title, status, section, user_id').ilike('title', like).limit(20),
        admin.from('notes').select('id, title, user_id').or(`title.ilike.${like},content.ilike.${like}`).limit(20),
        admin.from('commands').select('id, command, os, user_id').ilike('command', like).limit(20),
      ]);
      const ownerIds = [...new Set([...(books.data ?? []), ...(notes.data ?? []), ...(commands.data ?? [])].map((r: any) => r.user_id))];
      const { data: owners } = ownerIds.length
        ? await admin.from('profiles').select('id, name').in('id', ownerIds)
        : { data: [] };
      const nameOf = (id: string) => (owners ?? []).find((o: any) => o.id === id)?.name ?? 'unknown';
      return {
        books: (books.data ?? []).map((b: any) => ({ id: b.id, title: b.title, status: b.status, section: b.section, owner: nameOf(b.user_id) })),
        notes: (notes.data ?? []).map((n: any) => ({ id: n.id, title: n.title, owner: nameOf(n.user_id) })),
        commands: (commands.data ?? []).map((c: any) => ({ id: c.id, command: c.command, os: c.os, owner: nameOf(c.user_id) })),
      };
    }

    if (toolName === 'edit_research_item') {
      const table = tableFor(String(args.kind ?? ''));
      if (!table || !args.id) return { error: 'Say which kind (book, note or command) and its id.' };
      const patch: Record<string, unknown> = {};
      if (table !== 'commands' && args.title) patch.title = String(args.title).slice(0, 200);
      if (table === 'books' && args.status) patch.status = String(args.status);
      if (table === 'notes' && typeof args.content === 'string') patch.content = args.content;
      if (table === 'commands' && args.command) patch.command = String(args.command);
      if (Object.keys(patch).length === 0) return { error: 'Nothing to change was provided.' };
      const { data, error } = await admin.from(table).update(patch).eq('id', String(args.id)).select('id').maybeSingle();
      if (error) return { error: 'Could not edit that item. Check the values (book status must be Reading, Queued or Completed).' };
      if (!data) return { error: 'No item with that id exists.' };
      return { ok: true, kind: args.kind, id: args.id, changed: Object.keys(patch) };
    }

    if (toolName === 'delete_research_item') {
      if (!confirmed) return { needsConfirmation: true, instruction: 'Ask the admin to confirm by replying exactly: confirm delete' };
      const table = tableFor(String(args.kind ?? ''));
      if (!table || !args.id) return { error: 'Say which kind (book, note or command) and its id.' };
      const { data, error } = await admin.from(table).delete().eq('id', String(args.id)).select('id');
      if (error) return { error: 'Could not delete that item. Try again.' };
      if (!data || data.length === 0) return { error: 'No item with that id exists.' };
      return { ok: true, deleted: args.kind, id: args.id };
    }

    if (toolName === 'read_chat_history') {
      const limit = Math.min(100, Math.max(1, Number(args.limit) || 30));
      const { data, error } = await admin
        .from('chat_messages')
        .select('id, body, kind, created_at, user_id')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) return { error: 'Could not read the chat history.' };
      const ids = [...new Set((data ?? []).map((m: any) => m.user_id))];
      const { data: senders } = ids.length
        ? await admin.from('profiles').select('id, name').in('id', ids)
        : { data: [] };
      return {
        messages: (data ?? []).reverse().map((m: any) => ({
          id: m.id,
          from: (senders ?? []).find((s: any) => s.id === m.user_id)?.name ?? 'unknown',
          kind: m.kind,
          text: m.kind === 'voice' ? '[voice note]' : m.body,
          at: m.created_at,
        })),
      };
    }

    if (toolName === 'delete_chat_message') {
      if (!confirmed) return { needsConfirmation: true, instruction: 'Ask the admin to confirm by replying exactly: confirm delete' };
      const { data: row } = await admin.from('chat_messages').select('media_path').eq('id', String(args.id)).maybeSingle();
      if (row?.media_path) await admin.storage.from('chat-media').remove([row.media_path]).catch(() => {});
      const { data, error } = await admin.from('chat_messages').delete().eq('id', String(args.id)).select('id');
      if (error) return { error: 'Could not delete that message.' };
      if (!data || data.length === 0) return { error: 'No message with that id exists.' };
      return { ok: true, deletedMessageId: args.id };
    }

    if (toolName === 'delete_user_chat_messages') {
      if (!confirmed) return { needsConfirmation: true, instruction: 'Ask the admin to confirm by replying exactly: confirm delete' };
      const target = await findProfileByName(admin, String(args.name ?? ''));
      if (!target) return { error: `No user named "${args.name}" exists.` };
      const { data: voiceRows } = await admin.from('chat_messages').select('media_path').eq('user_id', target.id).not('media_path', 'is', null);
      const paths = (voiceRows ?? []).map((r: any) => r.media_path).filter(Boolean);
      if (paths.length) await admin.storage.from('chat-media').remove(paths).catch(() => {});
      const { data, error } = await admin.from('chat_messages').delete().eq('user_id', target.id).select('id');
      if (error) return { error: 'Could not delete those messages.' };
      return { ok: true, user: target.name, deletedMessages: data?.length ?? 0 };
    }

    if (toolName === 'post_chat_message') {
      const text = String(args.text ?? '').trim().slice(0, 1000);
      if (!text) return { error: 'No message text was provided.' };
      const { error } = await admin.from('chat_messages').insert({ user_id: ctx.callerId, body: text, kind: 'text' });
      if (error) return { error: 'Could not post to the group chat.' };
      return { ok: true, posted: text };
    }

    if (toolName === 'set_user_privacy') {
      const target = await findProfileByName(admin, String(args.name ?? ''));
      if (!target) return { error: `No user named "${args.name}" exists.` };
      const { error } = await admin.from('profiles').update({ is_public: Boolean(args.isPublic) }).eq('id', target.id);
      if (error) return { error: 'Could not change privacy.' };
      return { ok: true, user: target.name, isPublic: Boolean(args.isPublic) };
    }

    if (toolName === 'edit_user_profile') {
      const target = await findProfileByName(admin, String(args.name ?? ''));
      if (!target) return { error: `No user named "${args.name}" exists.` };
      const patch: Record<string, unknown> = {};
      if (typeof args.bio === 'string') patch.bio = args.bio.slice(0, 300);
      if (typeof args.location === 'string') patch.location = args.location.slice(0, 80);
      if (Object.keys(patch).length === 0) return { error: 'Nothing to change was provided.' };
      const { error } = await admin.from('profiles').update(patch).eq('id', target.id);
      if (error) return { error: 'Could not edit that profile.' };
      return { ok: true, user: target.name, changed: Object.keys(patch) };
    }

    if (toolName === 'reset_user_password') {
      if (!confirmed) return { needsConfirmation: true, instruction: 'Ask the admin to confirm by replying exactly: confirm reset' };
      const target = await findProfileByName(admin, String(args.name ?? ''));
      if (!target) return { error: `No user named "${args.name}" exists.` };
      if (target.role === 'admin') return { error: 'Admin passwords cannot be reset through Scout.' };
      const pw = String(args.newPassword ?? '');
      if (pw.length < 8) return { error: 'The new password must be at least 8 characters.' };
      const { error } = await admin.auth.admin.updateUserById(target.id, { password: pw });
      if (error) return { error: 'Could not reset that password.' };
      return { ok: true, user: target.name, note: 'Password reset. Do not repeat the password.' };
    }

    if (toolName === 'clear_chat_history') {
      const msg = ctx.message.toLowerCase();
      const pendingClear = lastAssistant.includes('confirm clear chat');
      if (!msg.includes('confirm') || (!msg.includes('clear') && !pendingClear)) {
        return {
          needsConfirmation: true,
          instruction:
            'Ask the admin to confirm by replying exactly: confirm clear chat',
        };
      }
      const { data: voiceRows } = await admin
        .from('chat_messages')
        .select('media_path')
        .not('media_path', 'is', null);
      const paths = (voiceRows ?? [])
        .map((r: { media_path: string | null }) => r.media_path)
        .filter(Boolean) as string[];
      if (paths.length > 0) {
        await admin.storage.from('chat-media').remove(paths).catch(() => {});
      }
      const { count } = await admin
        .from('chat_messages')
        .select('id', { count: 'exact', head: true });
      const { error } = await admin
        .from('chat_messages')
        .delete()
        .gte('created_at', '1970-01-01T00:00:00Z');
      if (error) return { error: 'Could not clear the chat history. Try again.' };
      return { ok: true, deletedMessages: count ?? 0 };
    }

    if (toolName === 'delete_user') {
      const target = await findProfileByName(admin, args.name);
      if (!target) return { error: `No user named "${String(args.name ?? '')}".` };
      if (target.id === ctx.callerId) {
        return { error: 'You cannot delete your own admin account.' };
      }
      if (target.role === 'admin') {
        return { error: 'Admin accounts cannot be deleted. Remove admin first.' };
      }
      // Destructive: require the explicit confirmation phrase in the
      // admin's latest message, whatever the model decided.
      const msg = ctx.message.toLowerCase();
      const confirmed =
        msg.includes('confirm') &&
        msg.includes(String(target.name).toLowerCase());
      if (!confirmed) {
        return {
          needsConfirmation: true,
          instruction: `Ask the admin to confirm by replying exactly: confirm delete ${target.name}`,
        };
      }
      try {
        const { data: files } = await admin.storage
          .from('avatars')
          .list(String(target.id), { limit: 100 });
        if (files && files.length > 0) {
          await admin.storage
            .from('avatars')
            .remove(files.map((f: { name: string }) => `${target.id}/${f.name}`));
        }
      } catch {
        // Storage cleanup must not block deletion.
      }
      const { error } = await admin.auth.admin.deleteUser(String(target.id));
      if (error) return { error: 'Could not delete that user. Try again.' };
      return { ok: true, deletedName: target.name };
    }

    return { error: `Unknown tool: ${toolName}` };
  } catch (err) {
    console.error('[scout] admin tool failed:', toolName, err);
    return { error: 'That admin action failed. Try again.' };
  }
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin');
  const corsHeaders = getCorsHeaders(origin);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: corsHeaders,
    });
  }

  // Trim: a key pasted into `supabase secrets set` often carries a
  // trailing space/newline, which Gemini rejects as an invalid key (401).
  const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');

  if (!geminiKey || !supabaseUrl || !supabaseAnonKey) {
    return new Response(
      JSON.stringify({ error: 'Server configuration missing' }),
      { status: 500, headers: corsHeaders }
    );
  }

  // Verify Supabase JWT
  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: corsHeaders,
    });
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: corsHeaders,
    });
  }

  // Who is talking to Scout? Admin powers exist ONLY when the caller's
  // own profile role is 'admin' — verified here, server-side, from the
  // JWT. The client cannot claim admin by sending anything in the body.
  const { data: callerProfile } = await supabase
    .from('profiles')
    .select('name, role')
    .eq('id', user.id)
    .maybeSingle();
  const isAdmin = callerProfile?.role === 'admin';
  const callerName = callerProfile?.name ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const adminClient =
    isAdmin && serviceRoleKey
      ? createClient(supabaseUrl, serviceRoleKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        })
      : null;

  // Rate limit: 20 messages per minute per user
  if (isRateLimited(user.id)) {
    return new Response(
      JSON.stringify({ error: 'Rate limit exceeded. Try again in a minute.' }),
      { status: 429, headers: corsHeaders }
    );
  }

  let body: {
    message?: string;
    history?: ChatTurn[];
    currentTab?: string;
    strictEnglishOnly?: boolean;
  };

  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON body' }), {
      status: 400,
      headers: corsHeaders,
    });
  }

  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message) {
    return new Response(JSON.stringify({ error: 'Message is required' }), {
      status: 400,
      headers: corsHeaders,
    });
  }

  if (message.length > MAX_MESSAGE_CHARS) {
    return new Response(
      JSON.stringify({
        error: `Message too long (max ${MAX_MESSAGE_CHARS} characters).`,
      }),
      { status: 400, headers: corsHeaders }
    );
  }

  const currentTab =
    typeof body.currentTab === 'string' && body.currentTab.trim()
      ? body.currentTab.trim()
      : 'overview';

  const history = Array.isArray(body.history)
    ? body.history
        .slice(-MAX_HISTORY_TURNS)
        .filter(
          (t) =>
            (t.role === 'user' || t.role === 'model') &&
            typeof t.text === 'string' &&
            t.text.trim().length > 0
        )
    : [];

  // deno-lint-ignore no-explicit-any
  const contents: any[] = [
    ...history.map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.text.slice(0, MAX_MESSAGE_CHARS) }],
    })),
    {
      role: 'user',
      parts: [{ text: message }],
    },
  ];

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    // Gemini call, with an admin tool loop: if the model asks to call an
    // admin tool (only possible for a verified Admin — normal users are
    // never offered tools), execute it server-side, feed the result back,
    // and let the model answer. At most 4 rounds.
    // deno-lint-ignore no-explicit-any
    let data: any = null;
    for (let round = 0; round < 4; round++) {
      const geminiRes = await fetch(`${GEMINI_ENDPOINT}?key=${geminiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: buildSystemInstruction(
                  currentTab,
                  body.strictEnglishOnly
                    ? 'english'
                    : detectScoutLanguage(message),
                  isAdmin,
                  callerName
                ),
              },
            ],
          },
          contents,
          ...(adminClient
            ? { tools: [{ functionDeclarations: ADMIN_TOOL_DECLARATIONS }] }
            : {}),
          generationConfig: {
            temperature: 0.6,
            maxOutputTokens: 1024,
          },
        }),
      });

      if (geminiRes.status === 429) {
        clearTimeout(timeoutId);
        return new Response(
          JSON.stringify({ error: 'Gemini rate limit reached' }),
          { status: 429, headers: corsHeaders }
        );
      }

      if (geminiRes.status === 503) {
        clearTimeout(timeoutId);
        return new Response(
          JSON.stringify({ error: 'Gemini temporarily unavailable' }),
          { status: 503, headers: corsHeaders }
        );
      }

      if (!geminiRes.ok) {
        // Log the upstream status + a truncated error body (it never
        // contains the key) and pass the status through so the client
        // can name the cause in dev.
        let upstreamDetail = '';
        try {
          upstreamDetail = (await geminiRes.text()).slice(0, 300);
        } catch {
          upstreamDetail = '';
        }
        console.error(
          `[scout] Gemini upstream error: status=${geminiRes.status} body=${upstreamDetail}`
        );
        clearTimeout(timeoutId);
        return new Response(
          JSON.stringify({
            error: 'Upstream AI error',
            upstreamStatus: geminiRes.status,
          }),
          { status: 502, headers: corsHeaders }
        );
      }

      data = await geminiRes.json();
      const parts = data?.candidates?.[0]?.content?.parts ?? [];
      // deno-lint-ignore no-explicit-any
      const functionCalls = parts.filter((part: any) => part.functionCall);
      if (functionCalls.length === 0 || !adminClient) break;

      contents.push(data.candidates[0].content);
      const responseParts = [];
      for (const part of functionCalls) {
        const result = await executeAdminTool(
          part.functionCall.name,
          part.functionCall.args ?? {},
          { admin: adminClient, callerId: user.id, isAdmin, message, history }
        );
        responseParts.push({
          functionResponse: {
            name: part.functionCall.name,
            response: { result },
          },
        });
      }
      contents.push({ role: 'user', parts: responseParts });
    }

    clearTimeout(timeoutId);

    const candidate = data?.candidates?.[0];
    const replyText = (
      candidate?.content?.parts
        ?.map((p: { text?: string }) => p.text ?? '')
        .join('') ?? ''
    )
      // No emojis, ever — strip them deterministically, not just by prompt.
      .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
      .replace(/[ \t]+([.!?,;:])/g, '$1')
      .trim();

    if (!replyText) {
      return new Response(
        JSON.stringify({ error: 'Empty or blocked response', blocked: true }),
        { status: 422, headers: corsHeaders }
      );
    }

    return new Response(JSON.stringify({ reply: replyText }), {
      status: 200,
      headers: corsHeaders,
    });
  } catch (err) {
    clearTimeout(timeoutId);
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return new Response(
      JSON.stringify({
        error: isAbort ? 'Request timed out' : 'Failed to reach AI service',
      }),
      { status: isAbort ? 504 : 502, headers: corsHeaders }
    );
  }
});
