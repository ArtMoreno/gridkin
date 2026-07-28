interface Env {
  PUBLIC_BASE_URL: string;
  STRAVA_CLIENT_ID: string;
  STRAVA_CLIENT_SECRET: string;
  STATE_SECRET: string;
}

interface RelayState {
  callback: string;
  clientState: string;
  issuedAt: number;
}

const encoder = new TextEncoder();

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function key(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function signState(state: RelayState, secret: string): Promise<string> {
  const payload = base64Url(encoder.encode(JSON.stringify(state)));
  const signature = await crypto.subtle.sign(
    "HMAC",
    await key(secret),
    encoder.encode(payload),
  );
  return `${payload}.${base64Url(new Uint8Array(signature))}`;
}

async function readState(value: string, secret: string): Promise<RelayState> {
  const [payload, signature] = value.split(".");
  if (!payload || !signature) throw new Error("Invalid OAuth state");
  const valid = await crypto.subtle.verify(
    "HMAC",
    await key(secret),
    decodeBase64Url(signature) as unknown as BufferSource,
    encoder.encode(payload),
  );
  if (!valid) throw new Error("Invalid OAuth state signature");
  const state = JSON.parse(
    new TextDecoder().decode(decodeBase64Url(payload)),
  ) as RelayState;
  if (Date.now() - state.issuedAt > 10 * 60 * 1000)
    throw new Error("OAuth state expired");
  return state;
}

function validLoopbackCallback(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "http:" &&
      url.hostname === "127.0.0.1" &&
      url.port === "42831" &&
      url.pathname === "/callback"
    );
  } catch {
    return false;
  }
}

async function authorize(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const callback = url.searchParams.get("callback") ?? "";
  const clientState = url.searchParams.get("state") ?? "";
  if (!validLoopbackCallback(callback) || clientState.length < 8)
    return new Response("Invalid callback or state", { status: 400 });

  const state = await signState(
    { callback, clientState, issuedAt: Date.now() },
    env.STATE_SECRET,
  );
  const strava = new URL("https://www.strava.com/oauth/authorize");
  strava.searchParams.set("client_id", env.STRAVA_CLIENT_ID);
  strava.searchParams.set(
    "redirect_uri",
    `${env.PUBLIC_BASE_URL}/v1/strava/callback`,
  );
  strava.searchParams.set("response_type", "code");
  strava.searchParams.set("approval_prompt", "auto");
  strava.searchParams.set("scope", "read,activity:read_all");
  strava.searchParams.set("state", state);
  return Response.redirect(strava.toString(), 302);
}

async function callback(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const state = await readState(
    url.searchParams.get("state") ?? "",
    env.STATE_SECRET,
  );
  const code = url.searchParams.get("code");
  if (!code) return new Response("Strava authorization was denied", { status: 400 });

  const body = new URLSearchParams({
    client_id: env.STRAVA_CLIENT_ID,
    client_secret: env.STRAVA_CLIENT_SECRET,
    code,
    grant_type: "authorization_code",
  });
  const tokenResponse = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    body,
  });
  if (!tokenResponse.ok)
    return new Response("Strava token exchange failed", { status: 502 });
  const token = (await tokenResponse.json()) as {
    access_token: string;
    refresh_token: string;
    expires_at: number;
    athlete?: { firstname?: string; lastname?: string; username?: string };
  };
  const athleteLabel =
    `${token.athlete?.firstname ?? ""} ${token.athlete?.lastname ?? ""}`.trim() ||
    token.athlete?.username ||
    "Strava athlete";

  const fields: Record<string, string> = {
    state: state.clientState,
    access_token: token.access_token,
    refresh_token: token.refresh_token,
    expires_at: String(token.expires_at),
    athlete_label: athleteLabel,
    relay_url: env.PUBLIC_BASE_URL,
  };
  const inputs = Object.entries(fields)
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
    )
    .join("");
  return new Response(
    `<!doctype html><meta charset="utf-8"><title>Connecting GridKin</title>
     <body style="background:#202427;color:#d7dde1;font:16px system-ui;padding:40px">
       <p>Returning to GridKin…</p>
       <form id="return" method="post" action="${escapeHtml(state.callback)}">${inputs}</form>
       <script>document.getElementById("return").submit()</script>
     </body>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
}

async function refresh(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const input = await request.formData();
  const refreshToken = String(input.get("refresh_token") ?? "");
  if (!refreshToken) return new Response("Missing refresh token", { status: 400 });
  const response = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: env.STRAVA_CLIENT_ID,
      client_secret: env.STRAVA_CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  return new Response(response.body, {
    status: response.status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const path = new URL(request.url).pathname;
      if (path === "/health") return Response.json({ ok: true, storesTokens: false });
      if (path === "/v1/strava/authorize") return authorize(request, env);
      if (path === "/v1/strava/callback") return callback(request, env);
      if (path === "/v1/strava/refresh") return refresh(request, env);
      return new Response("Not found", { status: 404 });
    } catch (error) {
      return new Response(error instanceof Error ? error.message : "Relay error", {
        status: 400,
        headers: { "cache-control": "no-store" },
      });
    }
  },
};
