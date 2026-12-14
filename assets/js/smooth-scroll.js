import Lenis from "../vendor/lenis/lenis.mjs";

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const drawer = document.querySelector(".waitlist-drawer");
let lenis;

function syncDrawer() {
  if (drawer?.open) {
    lenis?.stop();
  } else {
    lenis?.start();
  }
}

function updateScrolling() {
  if (reducedMotion.matches) {
    lenis?.destroy();
    lenis = undefined;
  } else if (!lenis) {
    lenis = new Lenis({ autoRaf: true, lerp: 0.12, syncTouch: false, stopInertiaOnNavigate: true });
    syncDrawer();
  }
}

if (drawer) {
  new MutationObserver(syncDrawer).observe(drawer, { attributes: true, attributeFilter: ["open"] });
}

document.addEventListener("click", (event) => {
  if (!lenis || lenis.isStopped || event.defaultPrevented || event.button !== 0 ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

  const anchor = event.target.closest("a[href]");
  if (!anchor || anchor.hasAttribute("data-waitlist-open") || anchor.hasAttribute("download") ||
      (anchor.target && anchor.target !== "_self")) return;

  const url = new URL(anchor.href);
  const top = anchor.getAttribute("href") === "#";
  if ((!url.hash && !top) || url.origin !== location.origin ||
      url.pathname !== location.pathname || url.search !== location.search) return;

  const target = top ? document.body : document.getElementById(url.hash.slice(1));
  if (!target) return;

  event.preventDefault();
  if (url.href !== location.href) history.pushState(null, "", url);
  if (target.tabIndex < 0 && !target.hasAttribute("tabindex")) {
    target.tabIndex = -1;
    target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true });
  }
  target.focus({ preventScroll: true });
  lenis.resize();
  lenis.scrollTo(top ? 0 : target);
});

reducedMotion.addEventListener("change", updateScrolling);
addEventListener("pageshow", updateScrolling);
addEventListener("pagehide", () => {
  lenis?.destroy();
  lenis = undefined;
});
updateScrolling();
