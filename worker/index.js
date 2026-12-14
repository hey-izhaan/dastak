const SESSION_TTL = 60 * 60 * 24; // 24 hours
const SMSGATE_API_URL = "https://api.sms-gate.app/3rdparty/v1/messages";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

function normalizePkPhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.startsWith("92") && digits.length === 12) return `+${digits}`;
  if (digits.startsWith("0") && digits.length === 11) return `+92${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith("3")) return `+92${digits}`;
  return raw ? `+${digits}` : "";
}

function makeId() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function b64UrlEncode(input) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Sends a zero-payload VAPID-signed Web Push wake-up to a closed/backgrounded finder browser.
 */
async function sendWebPush(sub, env) {
  if (!sub || !sub.endpoint || !env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_JWK) return;
  const endpointUrl = new URL(sub.endpoint);
  const aud = `${endpointUrl.protocol}//${endpointUrl.host}`;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;

  const header = b64UrlEncode(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const claims = b64UrlEncode(
    JSON.stringify({ aud, exp, sub: "mailto:support@dastak.pages.dev" })
  );
  const unsigned = `${header}.${claims}`;

  const key = await crypto.subtle.importKey(
    "jwk",
    JSON.parse(env.VAPID_PRIVATE_JWK),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(unsigned)
  );
  const jwt = `${unsigned}.${b64UrlEncode(sig)}`;

  await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}`,
      TTL: "86400",
      Urgency: "high",
      "Content-Length": "0",
    },
  });
}

/**
 * Verifies SMS-Gate HMAC-SHA256 webhook signature when SMSGATE_WEBHOOK_SECRET is configured.
 * SMS-Gate signs `rawBody + X-Timestamp` and sends the hex digest in `X-Signature`.
 */
async function verifySignature(rawBody, signatureHeader, timestampHeader, secret) {
  if (!secret) return true;
  if (!signatureHeader) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const message = `${rawBody}${timestampHeader || ""}`;
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  const hex = Array.from(new Uint8Array(sigBuf), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
  const cleanHeader = signatureHeader.replace(/^sha256=/i, "").trim().toLowerCase();
  return hex === cleanHeader;
}

function makeBasicAuth(username, password) {
  return `Basic ${btoa(`${username || ""}:${password || ""}`)}`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method === "GET" && url.pathname === "/health") {
      return json({ ok: true, service: "dastak-sms-relay", gateway: "sms-gate" });
    }

    if (request.method === "GET" && url.pathname === "/api/push-key") {
      return json({ ok: true, publicKey: env.VAPID_PUBLIC_KEY || "" });
    }

    if (request.method === "POST" && url.pathname === "/api/push-subscribe") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ ok: false, error: "Invalid JSON" }, 400);
      }
      const sessionId = String(body.sessionId || "").trim();
      const subscription = body.subscription;
      if (!sessionId || !subscription || !subscription.endpoint) {
        return json({ ok: false, error: "Missing sessionId or subscription" }, 400);
      }
      const thread = await env.SESSIONS.get(`session:${sessionId}`, { type: "json" });
      if (!thread) {
        return json({ ok: false, error: "Unknown session" }, 404);
      }
      thread.pushSub = subscription;
      if (body.pageUrl) thread.pageUrl = String(body.pageUrl);
      await env.SESSIONS.put(`session:${sessionId}`, JSON.stringify(thread), {
        expirationTtl: SESSION_TTL,
      });
      return json({ ok: true });
    }

    if (request.method === "POST" && url.pathname === "/api/send") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ ok: false, error: "Invalid JSON" }, 400);
      }

      const tagId = String(body.tagId || "").trim();
      const recipientsMap = JSON.parse(env.TAG_RECIPIENTS_JSON || "{}");
      const ownerPhone = normalizePkPhone(recipientsMap[tagId]);
      if (!ownerPhone) {
        return json({ ok: false, error: "Unknown tag ID" }, 404);
      }

      const finderName = String(body.finderName || "").trim();
      const location = String(body.location || "").trim();
      const followUp = String(body.message || "").trim();
      const sessionId = String(body.sessionId || "").trim() || makeId();

      let displayText = "";
      let smsText = "";

      if (followUp) {
        displayText = followUp;
        smsText = `DASTAK (Finder): ${followUp}`;
      } else if (finderName || location) {
        displayText = `${finderName ? finderName + " — " : ""}${location}`;
        smsText = `DASTAK ALERT: ${finderName || "Someone"} found your item! Location: ${location || "Not specified"}. Reply to this SMS to chat privately.`;
      } else {
        return json({ ok: false, error: "Message or location is required" }, 400);
      }

      if (!env.SMSGATE_USERNAME || !env.SMSGATE_PASSWORD) {
        return json({ ok: false, error: "SMS gateway credentials not configured" }, 500);
      }

      const smsBody = {
        textMessage: { text: smsText },
        phoneNumbers: [ownerPhone],
        simNumber: 1,
      };
      if (env.SMSGATE_DEVICE_ID) {
        smsBody.deviceId = env.SMSGATE_DEVICE_ID;
      }

      const smsRes = await fetch(SMSGATE_API_URL, {
        method: "POST",
        headers: {
          Authorization: makeBasicAuth(env.SMSGATE_USERNAME, env.SMSGATE_PASSWORD),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(smsBody),
      });

      if (!smsRes.ok) {
        const errText = await smsRes.text();
        return json(
          { ok: false, error: "SMS gateway error", detail: errText.slice(0, 200) },
          502
        );
      }

      const existing = await env.SESSIONS.get(`session:${sessionId}`, { type: "json" });
      const nowIso = new Date().toISOString();
      const thread = existing || {
        sessionId,
        tagId,
        ownerPhone,
        finderName: finderName || "Finder",
        startedAt: nowIso,
        messages: [],
      };

      const msg = {
        id: makeId(),
        from: "finder",
        text: displayText,
        at: nowIso,
      };
      thread.messages.push(msg);

      await Promise.all([
        env.SESSIONS.put(`session:${sessionId}`, JSON.stringify(thread), {
          expirationTtl: SESSION_TTL,
        }),
        env.SESSIONS.put(`owner:${ownerPhone}`, sessionId, {
          expirationTtl: SESSION_TTL,
        }),
      ]);

      return json({ ok: true, sessionId, message: msg });
    }

    if (request.method === "POST" && url.pathname === "/api/webhook") {
      const rawBody = await request.text();
      const sig = request.headers.get("X-Signature") || "";
      const ts = request.headers.get("X-Timestamp") || "";
      const valid = await verifySignature(rawBody, sig, ts, env.SMSGATE_WEBHOOK_SECRET);
      if (!valid) {
        return json({ ok: false, error: "Invalid signature" }, 401);
      }

      let body;
      try {
        body = JSON.parse(rawBody);
      } catch {
        return json({ ok: false, error: "Invalid JSON" }, 400);
      }

      if (body.event && body.event !== "sms:received") {
        return json({ ok: true, ignored: body.event });
      }

      const smsPayload = body.payload || body;
      const senderPhone = normalizePkPhone(smsPayload.sender);
      const replyText = String(smsPayload.message || "").trim();
      if (!senderPhone || !replyText || replyText.startsWith("DASTAK")) {
        return json({ ok: false, error: "Missing sender or message" }, 400);
      }

      const sessionId = await env.SESSIONS.get(`owner:${senderPhone}`);
      if (!sessionId) {
        return json({ ok: true, status: "no_active_session" });
      }

      const thread = await env.SESSIONS.get(`session:${sessionId}`, { type: "json" });
      if (!thread) {
        return json({ ok: true, status: "session_expired" });
      }

      const msgId = smsPayload.messageId || body.id || makeId();
      if (!thread.messages.some((m) => m.id === msgId)) {
        thread.messages.push({
          id: msgId,
          from: "owner",
          text: replyText,
          at: smsPayload.receivedAt || new Date().toISOString(),
        });
        thread.messages.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

        await env.SESSIONS.put(`session:${sessionId}`, JSON.stringify(thread), {
          expirationTtl: SESSION_TTL,
        });

        if (thread.pushSub) {
          try {
            await sendWebPush(thread.pushSub, env);
          } catch {
            // Do not fail webhook acknowledgement on push delivery error
          }
        }
      }

      return json({ ok: true, sessionId });
    }

    if (request.method === "GET" && url.pathname === "/api/messages") {
      const sessionId = String(url.searchParams.get("sessionId") || "").trim();
      if (!sessionId) {
        return json({ ok: false, error: "Missing sessionId" }, 400);
      }
      const thread = await env.SESSIONS.get(`session:${sessionId}`, { type: "json" });
      if (!thread) {
        return json({ ok: true, messages: [] });
      }
      return json({
        ok: true,
        messages: thread.messages || [],
      });
    }

    return json({ ok: false, error: "Not found" }, 404);
  },
};
