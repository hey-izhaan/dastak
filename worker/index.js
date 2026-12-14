const SESSION_TTL = 60 * 60 * 24; // 24 hours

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

async function verifySignature(rawBody, signatureHeader, secret) {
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
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(rawBody));
  const hex = Array.from(new Uint8Array(sigBuf), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
  const cleanHeader = signatureHeader.replace(/^sha256=/i, "").trim().toLowerCase();
  return hex === cleanHeader;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method === "GET" && url.pathname === "/health") {
      return json({ ok: true, service: "dastak-sms-relay" });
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

      const smsRes = await fetch("https://api.textbee.dev/api/v1/gateway/send-sms", {
        method: "POST",
        headers: {
          "x-api-key": env.TEXTBEE_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          recipients: [ownerPhone],
          message: smsText,
          simSlotIndex: 0,
        }),
      });

      if (!smsRes.ok) {
        const errText = await smsRes.text();
        return json(
          { ok: false, error: "SMS gateway error", detail: errText.slice(0, 200) },
          502
        );
      }

      const existing = await env.SESSIONS.get(`session:${sessionId}`, { type: "json" });
      const thread = existing || {
        sessionId,
        tagId,
        ownerPhone,
        finderName: finderName || "Finder",
        messages: [],
      };

      const msg = {
        id: makeId(),
        from: "finder",
        text: displayText,
        at: new Date().toISOString(),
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
      const sig = request.headers.get("X-Textbee-Signature") || "";
      const valid = await verifySignature(rawBody, sig, env.TEXTBEE_WEBHOOK_SECRET);
      if (!valid) {
        return json({ ok: false, error: "Invalid signature" }, 401);
      }

      let payload;
      try {
        payload = JSON.parse(rawBody);
      } catch {
        return json({ ok: false, error: "Invalid JSON" }, 400);
      }

      if (payload.webhookEvent && payload.webhookEvent !== "MESSAGE_RECEIVED") {
        return json({ ok: true, ignored: payload.webhookEvent });
      }

      const senderPhone = normalizePkPhone(payload.sender);
      const replyText = String(payload.message || "").trim();
      if (!senderPhone || !replyText) {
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

      thread.messages.push({
        id: payload.smsId || makeId(),
        from: "owner",
        text: replyText,
        at: payload.receivedAt || new Date().toISOString(),
      });

      await env.SESSIONS.put(`session:${sessionId}`, JSON.stringify(thread), {
        expirationTtl: SESSION_TTL,
      });

      return json({ ok: true, sessionId });
    }

    if (request.method === "GET" && url.pathname === "/api/messages") {
      const sessionId = String(url.searchParams.get("sessionId") || "").trim();
      if (!sessionId) {
        return json({ ok: false, error: "Missing sessionId" }, 400);
      }
      const thread = await env.SESSIONS.get(`session:${sessionId}`, { type: "json" });
      return json({
        ok: true,
        messages: thread ? thread.messages : [],
      });
    }

    return json({ ok: false, error: "Not found" }, 404);
  },
};
