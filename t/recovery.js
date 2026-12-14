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

  const notifyBanner = document.getElementById("notify-banner");
  const notifyBtn = document.getElementById("notify-btn");
  const notifyText = document.getElementById("notify-text");

  const delayDialog = document.getElementById("delay-dialog");
  const delayGpsBtn = document.getElementById("delay-gps-btn");
  const delayNoteForm = document.getElementById("delay-note-form");
  const delayNoteInput = document.getElementById("delay-note-input");
  const delayWaitBtn = document.getElementById("delay-wait-btn");
  const delayStatus = document.getElementById("delay-dialog-status");

  if (!form || !statusBox) return;

  const relayUrl = (form.dataset.relay || "").replace(/\/+$/, "");
  const tagId = form.dataset.tagId || "";
  const storageKey = `dastak_session_${tagId}`;
  const delayShownKey = `dastak_delay_shown_${tagId}`;
  let sessionId = sessionStorage.getItem(storageKey) || "";
  let pollTimer = null;
  let delayTimer = null;
  let swReg = null;
  const seenOwnerIds = new Set();

  function urlBase64ToUint8Array(base64String) {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  async function syncPushMeta() {
    if (!swReg || !sessionId || !relayUrl) return;
    const payload = { relayUrl, sessionId, pageUrl: location.href };
    const worker = swReg.active || swReg.waiting || swReg.installing;
    if (worker) {
      worker.postMessage({ type: "DASTAK_SET_META", payload });
    }
  }

  async function subscribePushIfReady() {
    if (!swReg || !sessionId || !relayUrl) return;
    if (!("PushManager" in window) || Notification.permission !== "granted") return;
    await syncPushMeta();
    try {
      let sub = await swReg.pushManager.getSubscription();
      if (!sub) {
        const keyRes = await fetch(`${relayUrl}/api/push-key`);
        if (!keyRes.ok) return;
        const keyData = await keyRes.json();
        if (!keyData.publicKey) return;
        sub = await swReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
        });
      }
      await fetch(`${relayUrl}/api/push-subscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          tagId,
          pageUrl: location.href,
          subscription: sub.toJSON(),
        }),
      });
    } catch {
      // Push subscription unavailable in this browser context
    }
  }

  function updateNotifyUI() {
    if (!notifyBanner || !notifyBtn || !notifyText) return;
    if (!("Notification" in window)) {
      notifyBanner.hidden = true;
      return;
    }
    if (Notification.permission === "granted") {
      notifyBtn.textContent = "Alerts enabled";
      notifyBtn.disabled = true;
      notifyText.textContent = "You'll be notified when the owner replies, even if you close this page.";
    } else if (Notification.permission === "denied") {
      notifyBtn.textContent = "Blocked";
      notifyBtn.disabled = true;
      notifyText.textContent = "Enable notifications in your browser site settings to get reply alerts.";
    }
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .register("../sw.js", { scope: "/t/" })
      .then((reg) => {
        swReg = reg;
        syncPushMeta();
        if (Notification.permission === "granted") {
          subscribePushIfReady();
        }
      })
      .catch(() => {});
  }

  updateNotifyUI();

  if (notifyBtn && "Notification" in window) {
    notifyBtn.addEventListener("click", async () => {
      try {
        const perm = await Notification.requestPermission();
        updateNotifyUI();
        if (perm === "granted") {
          await subscribePushIfReady();
        }
      } catch {
        // Ignore permission errors
      }
    });
  }

  function formatTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function notifyOwnerReply(text) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    if (!document.hidden) return;
    const opts = {
      body: text,
      icon: "../../assets/brand/favicon.svg",
      tag: `dastak-reply-${sessionId}`,
    };
    if (swReg && swReg.showNotification) {
      swReg.showNotification("Dastak: Owner replied!", opts).catch(() => {});
    } else {
      new Notification("Dastak: Owner replied!", opts);
    }
  }

  function cancelDelayPopup() {
    if (delayTimer) {
      clearTimeout(delayTimer);
      delayTimer = null;
    }
  }

  function scheduleDelayPopup(messages) {
    cancelDelayPopup();
    if (!delayDialog || typeof delayDialog.showModal !== "function") return;
    if (sessionStorage.getItem(delayShownKey) === sessionId) return;
    const hasOwnerReply = (messages || []).some((m) => m.from === "owner");
    if (hasOwnerReply) return;

    delayTimer = setTimeout(() => {
      if (!sessionId || sessionStorage.getItem(delayShownKey) === sessionId) return;
      sessionStorage.setItem(delayShownKey, sessionId);
      if (!delayDialog.open) {
        delayDialog.showModal();
      }
    }, 5000);
  }

  function renderMessages(messages, initialLoad = false) {
    if (!chatThread) return;
    chatThread.innerHTML = "";
    let hasOwner = false;
    messages.forEach((m) => {
      if (m.from === "owner") {
        hasOwner = true;
        if (!initialLoad && m.id && !seenOwnerIds.has(m.id)) {
          notifyOwnerReply(m.text || "The owner replied to your report.");
        }
        if (m.id) seenOwnerIds.add(m.id);
      }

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
    if (hasOwner) cancelDelayPopup();
    chatThread.scrollTop = chatThread.scrollHeight;
  }

  async function fetchMessages(initialLoad = false) {
    if (!relayUrl || !sessionId) return;
    try {
      const res = await fetch(
        `${relayUrl}/api/messages?sessionId=${encodeURIComponent(sessionId)}`
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data.ok && Array.isArray(data.messages)) {
        renderMessages(data.messages, initialLoad);
      }
    } catch {
      // Ignore transient polling errors
    }
  }

  async function sendFollowUpMessage(text) {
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
    await fetchMessages(false);
  }

  function openChat(initialMessages) {
    if (!chatPanel) return;
    form.hidden = true;
    statusBox.hidden = true;
    chatPanel.hidden = false;
    if (initialMessages) renderMessages(initialMessages, true);
    fetchMessages(true);
    syncPushMeta();
    subscribePushIfReady();
    scheduleDelayPopup(initialMessages || []);
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => fetchMessages(false), 2500);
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

  if (delayGpsBtn && "geolocation" in navigator) {
    delayGpsBtn.addEventListener("click", () => {
      delayGpsBtn.disabled = true;
      delayGpsBtn.textContent = "Getting GPS location...";
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude.toFixed(5);
          const lng = pos.coords.longitude.toFixed(5);
          try {
            await sendFollowUpMessage(`GPS Location: https://maps.google.com/?q=${lat},${lng}`);
            if (delayStatus) delayStatus.textContent = "GPS location shared with the owner.";
            delayGpsBtn.textContent = "GPS location shared";
          } catch {
            if (delayStatus) delayStatus.textContent = "Could not send GPS location.";
            delayGpsBtn.disabled = false;
            delayGpsBtn.textContent = "Share GPS location";
          }
        },
        () => {
          if (delayStatus) delayStatus.textContent = "Location permission unavailable.";
          delayGpsBtn.disabled = false;
          delayGpsBtn.textContent = "Share GPS location";
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });
  }

  if (delayNoteForm && delayNoteInput) {
    delayNoteForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const note = delayNoteInput.value.trim();
      if (!note || !sessionId) return;
      const btn = delayNoteForm.querySelector("button[type='submit']");
      if (btn) btn.disabled = true;
      try {
        await sendFollowUpMessage(note);
        delayNoteInput.value = "";
        if (delayDialog && delayDialog.open) delayDialog.close();
      } catch {
        if (delayStatus) delayStatus.textContent = "Could not send note. Try again.";
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  if (delayWaitBtn && delayDialog) {
    delayWaitBtn.addEventListener("click", () => {
      if (delayDialog.open) delayDialog.close();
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
    } catch {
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
        await sendFollowUpMessage(text);
        chatInput.value = "";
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
      cancelDelayPopup();
      sessionStorage.removeItem(storageKey);
      sessionStorage.removeItem(delayShownKey);
      sessionId = "";
      seenOwnerIds.clear();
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
