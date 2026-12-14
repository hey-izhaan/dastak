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

async function getActiveDeviceId(env) {
  if (env.TEXTBEE_DEVICE_ID) return env.TEXTBEE_DEVICE_ID;
  const cached = await env.SESSIONS.get("meta:device_id");
  if (cached) return cached;

  const res = await fetch("https://api.textbee.dev/api/v1/gateway/devices", {
    headers: { "x-api-key": env.TEXTBEE_API_KEY },
  });
  if (!res.ok) return "";
  const data = await res.json();
  const devices = Array.isArray(data.data) ? data.data : [];
  const active = devices.find((d) => d.enabled && d.isDefault) || devices.find((d) => d.enabled) || devices[0];
  if (active && active._id) {
    await env.SESSIONS.put("meta:device_id", active._id, { expirationTtl: 3600 });
    return active._id;
  }
  return "";
}

async function syncReceivedSmsFromTextBee(thread, env) {
  const deviceId = await getActiveDeviceId(env);
  if (!deviceId) return thread;

  const res = await fetch(
    `https://api.textbee.dev/api/v1/gateway/devices/${deviceId}/get-received-sms`,
    { headers: { "x-api-key": env.TEXTBEE_API_KEY } }
  );
  if (!res.ok) return thread;

  const payload = await res.json();
  const list = Array.isArray(payload.data) ? payload.data : [];
  const firstAt = thread.startedAt || (thread.messages[0] && thread.messages[0].at) || "";
  const startMs = firstAt ? new Date(firstAt).getTime() - 5000 : 0;
  const existingIds = new Set(thread.messages.map((m) => m.id));
  let changed = false;

  for (const sms of list) {
    if (!sms || !sms._id || existingIds.has(sms._id)) continue;
    const sender = normalizePkPhone(sms.sender);
    if (sender !== thread.ownerPhone) continue;
    const text = String(sms.message || "").trim();
    if (!text || text.startsWith("DASTAK")) continue;

    const receivedMs = sms.receivedAt ? new Date(sms.receivedAt).getTime() : 0;
    if (startMs && receivedMs && receivedMs < startMs) continue;

    thread.messages.push({
      id: sms._id,
      from: "owner",
      text,
      at: sms.receivedAt || new Date().toISOString(),
    });
    existingIds.add(sms._id);
    changed = true;
  }

  if (changed) {
    thread.messages.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
    await env.SESSIONS.put(`session:${thread.sessionId}`, JSON.stringify(thread), {
      expirationTtl: SESSION_TTL,
    });
  }

  return thread;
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

      const msgId = payload.smsId || makeId();
      if (!thread.messages.some((m) => m.id === msgId)) {
        thread.messages.push({
          id: msgId,
          from: "owner",
          text: replyText,
          at: payload.receivedAt || new Date().toISOString(),
        });
        thread.messages.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

        await env.SESSIONS.put(`session:${sessionId}`, JSON.stringify(thread), {
          expirationTtl: SESSION_TTL,
        });
      }

      return json({ ok: true, sessionId });
    }

    if (request.method === "GET" && url.pathname === "/api/messages") {
      const sessionId = String(url.searchParams.get("sessionId") || "").trim();
      if (!sessionId) {
        return json({ ok: false, error: "Missing sessionId" }, 400);
      }
      let thread = await env.SESSIONS.get(`session:${sessionId}`, { type: "json" });
      if (!thread) {
        return json({ ok: true, messages: [] });
      }
      thread = await syncReceivedSmsFromTextBee(thread, env);
      return json({
        ok: true,
        messages: thread.messages || [],
      });
    }

    return json({ ok: false, error: "Not found" }, 404);
  },
};
