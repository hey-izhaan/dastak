(() => {
  const form = document.getElementById("recovery-form");
  const statusBox = document.getElementById("recovery-status");
  const gpsBtn = document.getElementById("gps-btn");
  const locationInput = document.getElementById("finder-location");
  if (!form || !statusBox) return;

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
    const webhook = form.dataset.webhook || "";
    const payload = {
      tagId: form.dataset.tagId || "",
      finderName: form.finderName.value.trim(),
      location: form.location.value.trim(),
      timestamp: new Date().toISOString(),
    };

    if (submitBtn) submitBtn.disabled = true;

    try {
      const isConfigured = webhook && !webhook.includes("YOUR_MAKE_WEBHOOK_URL");
      if (isConfigured) {
        const res = await fetch(webhook, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      }

      statusBox.hidden = false;
      statusBox.innerHTML =
        `<strong>Alert sent!</strong> The owner has been notified via masked SMS about your note (${payload.location}). Thank you for helping return it.`;
      form.reset();
    } catch {
      statusBox.hidden = false;
      statusBox.textContent =
        "Could not reach the SMS gateway right now. Please try again in a moment.";
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
})();
