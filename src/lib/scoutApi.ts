import { supabase } from './supabase';

export interface ScoutTurn {
  role: 'user' | 'model';
  text: string;
}

export interface ScoutResponse {
  reply?: string;
  error?: string;
  retryable?: boolean;
}

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SCOUT_FUNCTION_URL = `${SUPABASE_URL}/functions/v1/scout`;

// Matches any letter outside Latin and Arabic scripts
const DISALLOWED_SCRIPT_REGEX =
  /[\p{Script=Devanagari}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Hebrew}\p{Script=Thai}\p{Script=Tamil}\p{Script=Bengali}]/u;

function hasDisallowedScript(text: string): boolean {
  return DISALLOWED_SCRIPT_REGEX.test(text);
}

/** Scout never uses emojis — strip any that slip through, whatever the model does. */
function stripEmojis(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
    .replace(/[ \t]+([.!?,;:])/g, '$1')
    .trim();
}

const GENERIC_ERROR = "Scout isn't available right now.";
const PROJECT_REF = 'tcisgwdvurzycwqjpjip';
const DEPLOY_HINT = `Deploy it with: supabase functions deploy scout --project-ref ${PROJECT_REF}`;
const SERVER_KEY_HINT = `Set it with: supabase secrets set GEMINI_API_KEY=<your key> --project-ref ${PROJECT_REF}`;

/**
 * Map an edge-function failure to the message shown in chat.
 * Production always gets the friendly generic message; in dev the real
 * cause is surfaced (with the fix) so a broken setup isn't mistaken for
 * a broken chat UI. No raw error text or key is ever shown.
 */
function mapErrorResponse(
  status: number,
  data: { reply?: string; error?: string; blocked?: boolean; upstreamStatus?: number }
): ScoutResponse {
  const dev = import.meta.env.DEV;
  if (dev) {
    console.error('[Scout] Edge function error:', status, data);
  }

  if (status === 404) {
    return {
      error: dev
        ? `Scout isn't deployed yet — the Scout function returned 404 (not found). ${DEPLOY_HINT}`
        : GENERIC_ERROR,
      retryable: false,
    };
  }

  if (status === 401) {
    return {
      error: "You're not signed in. Please sign in to use Scout.",
      retryable: false,
    };
  }

  if (status === 429) {
    return {
      error: 'Scout is busy right now. Please try again in a minute.',
      retryable: true,
    };
  }

  if (status === 422 || data?.blocked) {
    return {
      error: "I can't answer that one. Try asking in a different way.",
      retryable: false,
    };
  }

  if (status === 500 && data?.error === 'Server configuration missing') {
    return {
      error: dev
        ? `Scout isn't set up on the server — the Gemini API key is not set. ${SERVER_KEY_HINT}`
        : GENERIC_ERROR,
      retryable: false,
    };
  }

  if (status === 400) {
    return {
      error: "That message couldn't be sent. Try a shorter message.",
      retryable: false,
    };
  }

  // 502 from the function carries the Gemini status it saw (see
  // supabase/functions/scout/index.ts). 401/403 means Gemini rejected
  // the API key — revoked, wrong, or with a typo — so the fix is a new
  // key + re-setting the secret (no redeploy needed), not a redeploy.
  if (status === 502 && (data?.upstreamStatus === 401 || data?.upstreamStatus === 403)) {
    return {
      error: dev
        ? `Gemini rejected the API key (upstream ${data.upstreamStatus}). Check the key in Google AI Studio, then re-set the secret — no redeploy needed. ${SERVER_KEY_HINT}`
        : GENERIC_ERROR,
      retryable: false,
    };
  }

  if (status === 502 && data?.upstreamStatus === 404) {
    return {
      error: dev
        ? `Gemini said the model was not found (upstream 404). Check the model name in the Scout function.`
        : GENERIC_ERROR,
      retryable: false,
    };
  }

  // 500 / 502 / 503 / 504 and anything else: unavailable, retryable
  // only for server-side/transient failures.
  return {
    error: GENERIC_ERROR,
    retryable: status >= 500,
  };
}

async function callScoutEdge(
  accessToken: string,
  payload: {
    message: string;
    history: ScoutTurn[];
    currentTab: string;
    strictEnglishOnly?: boolean;
  }
): Promise<{ status: number; data: { reply?: string; error?: string; blocked?: boolean; upstreamStatus?: number } }> {
  const res = await fetch(SCOUT_FUNCTION_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });

  let data: { reply?: string; error?: string; blocked?: boolean; upstreamStatus?: number } = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return { status: res.status, data };
}

export async function askScout(
  message: string,
  history: ScoutTurn[],
  currentTab: string
): Promise<ScoutResponse> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      error: "You're offline. Check your connection.",
      retryable: true,
    };
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    if (import.meta.env.DEV) {
      console.error('[Scout] Missing Supabase session token');
    }
    return {
      error: "You're not signed in. Please sign in to use Scout.",
      retryable: false,
    };
  }

  const payload = {
    message,
    history: history.slice(-10),
    currentTab,
  };

  try {
    let result = await callScoutEdge(session.access_token, payload);

    // Auto-retry once after short delay for 503 or 504 timeout
    if (result.status === 503 || result.status === 504) {
      await new Promise((r) => setTimeout(r, 900));
      result = await callScoutEdge(session.access_token, payload);
    }

    if (result.status === 429 || result.status === 422 || result.data?.blocked) {
      // 429 (busy) and 422/blocked (can't answer) are handled by the
      // mapper; the 503/504 auto-retry above has already run by now.
      return mapErrorResponse(result.status, result.data);
    }

    if (result.status < 200 || result.status >= 300) {
      return mapErrorResponse(result.status, result.data);
    }

    let reply = stripEmojis(result.data.reply ?? '');
    if (!reply) {
      return {
        error: "I can't answer that one. Try asking in a different way.",
        retryable: false,
      };
    }

    // Language script check: only Latin + Arabic-script allowed
    if (hasDisallowedScript(reply)) {
      const retryRes = await callScoutEdge(session.access_token, {
        ...payload,
        strictEnglishOnly: true,
      });
      const retryReply = stripEmojis(retryRes.data.reply ?? '');
      if (retryReply && !hasDisallowedScript(retryReply)) {
        reply = retryReply;
      } else {
        reply =
          'Scout speaks only Urdu, Roman Urdu, and English. Please ask your question in one of those languages.';
      }
    }

    return { reply };
  } catch (err) {
    if (import.meta.env.DEV) {
      console.error('[Scout] Network/fetch error:', err);
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        error: "You're offline. Check your connection.",
        retryable: true,
      };
    }
    // Note: fetch throws (instead of returning a status) when the browser
    // blocks the response — which is exactly what happens while the
    // function is undeployed, because Supabase's platform 404 carries no
    // CORS headers. So in dev, say the function may not be deployed yet
    // rather than only showing the generic message.
    return {
      error: import.meta.env.DEV
        ? `Scout couldn't be reached — the Scout function may not be deployed yet, or the network failed. ${DEPLOY_HINT}`
        : GENERIC_ERROR,
      retryable: true,
    };
  }
}
