(() => {
  const form = document.getElementById("recovery-form");
  const statusBox = document.getElementById("recovery-status");
  const gpsBtn = document.getElementById("gps-btn");
  const locationInput = document.getElementById("finder-location");
  const chatPanel = document.getElementById("chat-panel");
  const chatThread = document.getElementById("chat-thread");
  const chatForm = document.getElementById("chat-composer");
  const chatInput = document.getElementById("chat-input");
  const resetBtn = document.getElementById("chat-reset");

  if (!form || !statusBox) return;

  const relayUrl = (form.dataset.relay || "").replace(/\/+$/, "");
  const tagId = form.dataset.tagId || "";
  const storageKey = `dastak_session_${tagId}`;
  let sessionId = sessionStorage.getItem(storageKey) || "";
  let pollTimer = null;

  function formatTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function renderMessages(messages) {
    if (!chatThread) return;
    chatThread.innerHTML = "";
    messages.forEach((m) => {
      const bubble = document.createElement("div");
      bubble.className = `chat-bubble ${
        m.from === "owner" ? "chat-bubble--owner" : "chat-bubble--finder"
      }`;
      const textNode = document.createTextNode(m.text || "");
      bubble.appendChild(textNode);

      const meta = document.createElement("span");
      meta.className = "chat-meta";
      meta.textContent = `${m.from === "owner" ? "Owner" : "You"} · ${formatTime(m.at)}`;
      bubble.appendChild(meta);

      chatThread.appendChild(bubble);
    });
    chatThread.scrollTop = chatThread.scrollHeight;
  }

  async function fetchMessages() {
    if (!relayUrl || !sessionId) return;
    try {
      const res = await fetch(
        `${relayUrl}/api/messages?sessionId=${encodeURIComponent(sessionId)}`
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data.ok && Array.isArray(data.messages)) {
        renderMessages(data.messages);
      }
    } catch {
      // Ignore transient polling errors
    }
  }

  function openChat(initialMessages) {
    if (!chatPanel) return;
    form.hidden = true;
    statusBox.hidden = true;
    chatPanel.hidden = false;
    if (initialMessages) renderMessages(initialMessages);
    fetchMessages();
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(fetchMessages, 2500);
  }

  if (gpsBtn && locationInput && "geolocation" in navigator) {
    gpsBtn.addEventListener("click", () => {
      gpsBtn.textContent = "Locating...";
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude.toFixed(5);
          const lng = pos.coords.longitude.toFixed(5);
          locationInput.value = `GPS Pin: ${lat}, ${lng}`;
          gpsBtn.textContent = "Pin added";
        },
        () => {
          gpsBtn.textContent = "Location unavailable";
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = form.querySelector("button[type='submit']");
    const finderName = form.finderName.value.trim();
    const location = form.location.value.trim();

    if (submitBtn) submitBtn.disabled = true;
    statusBox.hidden = true;

    try {
      const res = await fetch(`${relayUrl}/api/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tagId,
          finderName,
          location,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      sessionId = data.sessionId;
      sessionStorage.setItem(storageKey, sessionId);
      form.reset();
      openChat(data.message ? [data.message] : []);
    } catch (err) {
      statusBox.hidden = false;
      statusBox.textContent =
        "Could not reach the SMS gateway right now. Please make sure the Dastak Android phone is online and try again.";
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  if (chatForm && chatInput) {
    chatForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = chatInput.value.trim();
      if (!text || !sessionId) return;

      const sendBtn = chatForm.querySelector("button[type='submit']");
      if (sendBtn) sendBtn.disabled = true;

      try {
        const res = await fetch(`${relayUrl}/api/send`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tagId,
            sessionId,
            message: text,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error("Send failed");
        chatInput.value = "";
        await fetchMessages();
      } catch {
        statusBox.hidden = false;
        statusBox.textContent = "Message failed to send. Please try again.";
      } finally {
        if (sendBtn) sendBtn.disabled = false;
      }
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      sessionStorage.removeItem(storageKey);
      sessionId = "";
      if (pollTimer) clearInterval(pollTimer);
      if (chatPanel) chatPanel.hidden = true;
      form.hidden = false;
      statusBox.hidden = true;
    });
  }

  if (sessionId && relayUrl) {
    openChat();
  }
})();
