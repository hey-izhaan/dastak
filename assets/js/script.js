const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function setupQRShowcase() {
  const canvas = document.querySelector("#qr-code");
  const context = canvas?.getContext("2d");
  if (!context) return;

  const showcase = canvas.closest(".qr-showcase");
  const track = showcase.querySelector(".qr-showcase__track");
  const layout = showcase.querySelector(".qr-showcase__layout");
  const header = layout.querySelector(".ecosystem__header");
  const stage = layout.querySelector(".qr-stage");
  const field = stage.querySelector(".qr-particles");
  const fieldContext = field.getContext("2d");
  const mobileLayout = window.matchMedia("(max-width: 48rem)");

  // Version 2 QR payload: https://dastak.pages.dev
  const matrix = [
    "1111111011000000101111111",
    "1000001000000100101000001",
    "1011101010011110101011101",
    "1011101011010111001011101",
    "1011101011110011101011101",
    "1000001001001110101000001",
    "1111111010101010101111111",
    "0000000001010000000000000",
    "1111001010000010010011101",
    "0100000011000010100100010",
    "1000111010000110010010000",
    "1000100010011111010001100",
    "1001001001010100011010111",
    "0001100101110111001110001",
    "0111111001101010000010110",
    "1001000011001000010110001",
    "1101001100110101111111111",
    "0000000011001100100010101",
    "1111111000011010101010111",
    "1000001001101011100010010",
    "1011101001110010111111001",
    "1011101011001000011011111",
    "1011101010110000001010110",
    "1000001011011110010010100",
    "1111111010100110001111111"
  ];

  const quietZone = 4;
  const gridSize = matrix.length + quietZone * 2;
  const moduleSize = canvas.width / gridSize;
  const modules = [];
  let seed = 47;
  function scatterValue() {
    // Keep the scatter stable when the user scrolls back through it.
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const scatterParticle = () => ({
    startX: scatterValue(),
    startY: scatterValue(),
    radius: 0.9 + scatterValue() * 1.2
  });
  matrix.forEach((row, y) => {
    Array.from(row).forEach((module, x) => {
      if (module !== "1") return;
      modules.push({
        x: x + quietZone + 0.5,
        y: y + quietZone + 0.5,
        ...scatterParticle()
      });
    });
  });
  const extraParticles = Array.from({ length: 700 }, (_, index) => {
    const { x, y } = modules[index % modules.length];
    return { x, y, ...scatterParticle() };
  });

  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#000";
  for (const { x, y } of modules) {
    context.fillRect((x - 0.5) * moduleSize, (y - 0.5) * moduleSize, moduleSize, moduleSize);
  }

  let lastProgress;
  let fieldWidth;
  let fieldHeight;
  let qrSize;
  let centerX;
  let centerY;
  let ambientParticles = [];
  const smooth = (value) => {
    const t = clamp(value, 0, 1);
    return t * t * (3 - 2 * t);
  };

  function addDot(x, y, radius) {
    fieldContext.moveTo(x + radius, y);
    fieldContext.arc(x, y, radius, 0, Math.PI * 2);
  }

  function draw(progress) {
    if (progress === lastProgress) return;
    lastProgress = progress;
    canvas.style.visibility = progress === 1 ? "visible" : "hidden";
    if (!fieldContext || !fieldWidth) return;
    fieldContext.clearRect(0, 0, fieldWidth, fieldHeight);
    if (progress === 0 || progress === 1) return;

    const fade = smooth(progress / 0.18);
    const travel = smooth((progress - 0.12) / 0.88);
    const assemble = smooth((progress - 0.68) / 0.32);
    const unit = qrSize / gridSize;
    const size = unit * (0.45 + 0.55 * assemble);
    const mix = (start, end) => start + (end - start) * travel;

    fieldContext.fillStyle = "#1672aa";
    fieldContext.globalAlpha = fade * (1 - smooth((progress - 0.55) / 0.4)) * 0.48;
    fieldContext.beginPath();
    for (const { x, y, startX, startY, radius } of ambientParticles) {
      const px = mix(startX * fieldWidth, centerX + (x - gridSize / 2) * unit);
      const py = mix(startY * fieldHeight, centerY + (y - gridSize / 2) * unit);
      addDot(px, py, radius);
    }
    fieldContext.fill();

    const color = (1 - assemble) * 100;
    fieldContext.fillStyle = `rgb(${Math.round(color * 0.18)} ${Math.round(color * 0.76)} ${color})`;
    fieldContext.globalAlpha = fade * (0.7 + 0.3 * assemble);
    fieldContext.beginPath();
    for (const { x, y, startX, startY, radius } of modules) {
      const px = mix(startX * fieldWidth, centerX + (x - gridSize / 2) * unit);
      const py = mix(startY * fieldHeight, centerY + (y - gridSize / 2) * unit);
      const shape = radius * (1 - assemble) + size * assemble / 2;
      fieldContext.roundRect(px - shape, py - shape, shape * 2, shape * 2, shape * (1 - assemble));
    }
    fieldContext.fill();
  }

  let scrub = false;
  let progressRoot = track;
  let startInset = 0;
  let travelDistance = 1;
  let frame = 0;

  function update() {
    frame = 0;
    const offset = startInset - progressRoot.getBoundingClientRect().top;
    draw(scrub ? clamp(offset / (travelDistance * 0.82), 0, 1) : 1);
  }

  function measure() {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const mobile = mobileLayout.matches;
    if (!mobile) showcase.classList.remove("qr-showcase--compact");
    const gap = parseFloat(getComputedStyle(layout).rowGap);
    const stageOffset = header.getBoundingClientRect().height + gap;
    scrub = Boolean(fieldContext) && !reducedMotion.matches;
    const compact = scrub && (
      mobile || stageOffset + stage.offsetHeight > window.innerHeight - 3 * rem
    );
    showcase.classList.toggle("qr-showcase--scrub", scrub && !compact);
    showcase.classList.toggle("qr-showcase--compact", compact);

    if (scrub) {
      if (compact) {
        let pinStart = 0.75 * rem;
        if (!mobile) {
          const freeSpace = window.innerHeight - stage.offsetHeight;
          pinStart = Math.min(freeSpace / 2, freeSpace - pinStart);
        }
        stage.style.setProperty("--qr-pin-start", `${pinStart}px`);
        progressRoot = layout;
        startInset = pinStart - stageOffset;
        travelDistance = Math.max(1, layout.clientHeight - stageOffset - stage.offsetHeight);
      } else {
        const trackStyle = getComputedStyle(track);
        const topPadding = parseFloat(trackStyle.paddingTop);
        const bottomPadding = parseFloat(trackStyle.paddingBottom);
        progressRoot = track;
        startInset = 1.5 * rem - topPadding;
        travelDistance = Math.max(1, track.clientHeight - topPadding - bottomPadding - layout.offsetHeight);
      }

      const bounds = field.getBoundingClientRect();
      const qrBounds = canvas.getBoundingClientRect();
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      fieldWidth = bounds.width;
      fieldHeight = bounds.height;
      field.width = Math.round(fieldWidth * scale);
      field.height = Math.round(fieldHeight * scale);
      fieldContext.setTransform(scale, 0, 0, scale, 0, 0);
      qrSize = qrBounds.width;
      centerX = qrBounds.left - bounds.left + qrSize / 2;
      centerY = qrBounds.top - bounds.top + qrSize / 2;
      const extraCount = clamp(Math.round(fieldWidth * fieldHeight / 1800), 200, extraParticles.length);
      ambientParticles = extraParticles.slice(0, extraCount);
    }
    lastProgress = undefined;
    update();
  }

  window.addEventListener("scroll", () => {
    if (scrub && !frame) frame = requestAnimationFrame(update);
  }, { passive: true });
  window.addEventListener("resize", measure, { passive: true });
  reducedMotion.addEventListener("change", measure);
  measure();
}

function setupLanyard() {
  const lanyard = document.querySelector("#lanyard");
  if (!lanyard) return;

  let drag;
  let didDrag = false;
  const setPose = (yaw, tilt, swing) => {
    lanyard.style.setProperty("--yaw", yaw + "deg");
    lanyard.style.setProperty("--tilt", tilt + "deg");
    lanyard.style.setProperty("--swing", swing + "deg");
    lanyard.style.setProperty("--reflection", 129 - yaw * 1.6 + "deg");
  };

  lanyard.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    didDrag = false;
    if (reducedMotion.matches || drag) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    lanyard.setPointerCapture(drag.id);
  });

  lanyard.addEventListener("pointermove", (event) => {
    if (reducedMotion.matches) return;
    if (drag) {
      if (drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!didDrag && Math.hypot(dx, dy) < 6) return;
      didDrag = true;
      lanyard.classList.add("is-dragging");
      setPose(clamp(dx / 9, -12, 12), clamp(-dy / 12, -8, 8), clamp(dx / 20, -6, 6));
    } else if (event.pointerType === "mouse") {
      const bounds = lanyard.getBoundingClientRect();
      const horizontal = clamp((event.clientX - bounds.left) / bounds.width, 0, 1) - 0.5;
      const vertical = clamp((event.clientY - bounds.top) / bounds.height, 0, 1) - 0.5;
      setPose(horizontal * 8, -vertical * 6, 0);
    }
  });

  const endDrag = (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    drag = undefined;
    lanyard.classList.remove("is-dragging");
    setPose(0, 0, 0);
  };
  lanyard.addEventListener("lostpointercapture", endDrag);
  lanyard.addEventListener("pointercancel", endDrag);
  lanyard.addEventListener("pointerleave", () => {
    if (!drag) setPose(0, 0, 0);
  });
  lanyard.addEventListener("click", (event) => {
    if (event.detail && didDrag) return;
    const showingBack = lanyard.getAttribute("aria-pressed") === "true";
    lanyard.setAttribute("aria-pressed", String(!showingBack));
    setPose(0, 0, 0);
  });
  reducedMotion.addEventListener("change", () => {
    if (drag) lanyard.releasePointerCapture(drag.id);
    setPose(0, 0, 0);
  });
}

function setupWaitlist() {
  const dialog = document.querySelector("#join-waitlist");
  if (!dialog) return;

  const form = dialog.querySelector(".waitlist-form");
  const status = form.querySelector(".waitlist-form__status");
  const launchers = document.querySelectorAll("[data-waitlist-open]");
  let opener;
  let closing = false;

  function open(trigger) {
    if (dialog.open) return;
    opener = trigger;
    dialog.showModal();
    // Establish the off-screen starting position before transitioning in.
    dialog.getBoundingClientRect();
    dialog.classList.add("is-visible");
  }

  async function close() {
    if (!dialog.open || closing) return;
    closing = true;
    dialog.classList.remove("is-visible");
    dialog.getBoundingClientRect();
    await Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished));
    dialog.close();
    if (location.hash === "#join-waitlist") {
      history.replaceState(history.state, "", "#waitlist");
    }
    (opener || launchers[0])?.focus({ preventScroll: true });
    closing = false;
  }

  launchers.forEach((launcher) => {
    launcher.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      open(launcher);
    });
  });
  dialog.querySelector("[data-waitlist-close]").addEventListener("click", close);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    close();
  });

  function isOutside(event) {
    const bounds = dialog.getBoundingClientRect();
    return event.target === dialog && (
      event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom
    );
  }
  let pressedOutside = false;
  dialog.addEventListener("pointerdown", (event) => { pressedOutside = isOutside(event); });
  dialog.addEventListener("click", (event) => {
    if (pressedOutside && isOutside(event)) close();
  });

  form.addEventListener("input", () => { status.textContent = ""; });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    form.reset();
    status.textContent = "Demo complete. This was a preview of joining the waitlist.";
  });

  const followHash = () => {
    if (location.hash === "#join-waitlist") open();
  };
  window.addEventListener("hashchange", followHash);
  followHash();
}

async function setupManifestoScrub() {
  const container = document.querySelector(".manifesto__inner");
  const paragraphs = document.querySelectorAll(".manifesto__copy");
  if (!container || !paragraphs.length) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  try {
    const [{ default: gsap }, { ScrollTrigger }, { SplitText }] = await Promise.all([
      import("https://cdn.jsdelivr.net/npm/gsap@3.13.0/index.js"),
      import("https://cdn.jsdelivr.net/npm/gsap@3.13.0/ScrollTrigger.js"),
      import("https://cdn.jsdelivr.net/npm/gsap@3.13.0/SplitText.js"),
    ]);

    gsap.registerPlugin(ScrollTrigger, SplitText);
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    let scrubTween;
    SplitText.create(paragraphs, {
      type: "lines",
      autoSplit: true,
      onSplit(self) {
        if (scrubTween) {
          scrubTween.scrollTrigger?.kill();
          scrubTween.kill();
        }
        scrubTween = gsap.fromTo(
          self.lines,
          { opacity: 0.2 },
          {
            opacity: 1,
            stagger: 0.18,
            ease: "none",
            scrollTrigger: {
              trigger: container,
              start: "top 75%",
              end: "bottom 55%",
              scrub: true,
            },
          }
        );
        return scrubTween;
      },
    });
  } catch (err) {
    console.warn("Manifesto GSAP scrub skipped:", err);
  }
}

function setupTrailer() {
  const dialog = document.querySelector("#trailer");
  if (!dialog) return;

  const video = dialog.querySelector(".trailer-modal__video");
  const launchers = document.querySelectorAll("[data-trailer-open]");

  function open() {
    if (dialog.open) return;
    dialog.showModal();
    video?.play().catch(() => {});
  }

  launchers.forEach((launcher) => {
    launcher.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      open();
    });
  });

  dialog.querySelector("[data-trailer-close]")?.addEventListener("click", () => {
    dialog.close();
  });

  dialog.addEventListener("close", () => {
    video?.pause();
    if (location.hash === "#trailer") {
      history.replaceState(history.state, "", location.pathname + location.search);
    }
  });

  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const outside = (event) => {
      const bounds = dialog.getBoundingClientRect();
      return (
        event.clientX < bounds.left ||
        event.clientX > bounds.right ||
        event.clientY < bounds.top ||
        event.clientY > bounds.bottom
      );
    };
    let pressedOutside = false;
    dialog.addEventListener("pointerdown", (event) => {
      pressedOutside = outside(event);
    });
    dialog.addEventListener("pointerup", (event) => {
      if (pressedOutside && outside(event)) dialog.close();
    });
  }

  const followHash = () => {
    if (location.hash === "#trailer") open();
  };
  window.addEventListener("hashchange", followHash);
  followHash();
}

setupQRShowcase();
setupLanyard();
setupWaitlist();
setupTrailer();
setupManifestoScrub();
