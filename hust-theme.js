(() => {
  "use strict";

  const LOGO_ID = "hust-navbar-logo";
  const LOGO_SRC = "./static/hust-logo.svg";

  function attachLogo() {
    if (document.getElementById(LOGO_ID)) return;

    const titleEl = document.querySelector(".j61 .k04 .k2b .l01");
    if (!titleEl) return;

    const badge = document.createElement("span");
    badge.className = "hust-logo-badge";

    const img = document.createElement("img");
    img.id = LOGO_ID;
    img.className = "hust-logo-img";
    img.src = LOGO_SRC;
    img.alt = "Logo Đại học Bách khoa Hà Nội (HUST)";

    badge.appendChild(img);
    titleEl.prepend(badge);
  }

  function init() {
    attachLogo();

    const observer = new MutationObserver(() => {
      if (!document.getElementById(LOGO_ID)) {
        attachLogo();
      }
    });

    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
