(() => {
  if (typeof HTMLDialogElement === "undefined" || !HTMLDialogElement.prototype.showModal) return;

  function imageLink(image) {
    const url = new URL(image.currentSrc || image.src, document.baseURI);
    if (location.protocol === "file:" ? url.protocol !== "file:" : url.origin !== location.origin) return null;
    return url.href;
  }

  // Article links to a survey, an author, or another page retain their own action.
  for (const article of document.querySelectorAll(".article-body")) {
    article.setAttribute("data-lightbox-group", "");
    for (const image of article.querySelectorAll("img[src]")) {
      if (image.closest("a, button")) continue;
      const href = imageLink(image);
      if (!href) continue;
      const link = document.createElement("a");
      link.href = href;
      link.dataset.lightbox = "";
      link.setAttribute("aria-label", "放大圖片" + (image.alt ? "：" + image.alt : ""));
      image.before(link);
      link.append(image);
    }
  }

  const triggers = document.querySelectorAll("a[data-lightbox]");
  if (!triggers.length) return;
  for (const link of triggers) link.setAttribute("aria-haspopup", "dialog");
  const dialog = document.createElement("dialog");
  dialog.className = "image-lightbox";
  dialog.setAttribute("aria-label", "圖片燈箱");
  dialog.innerHTML = `
    <button class="lightbox-close" type="button" autofocus aria-label="關閉燈箱">✕</button>
    <div class="lightbox-viewport" tabindex="0" role="region" aria-label="圖片檢視區">
      <img alt="" hidden>
      <p class="lightbox-status" role="status" hidden>圖片未能載入</p>
    </div>`;
  document.body.append(dialog);

  const viewport = dialog.querySelector(".lightbox-viewport");
  const image = viewport.querySelector("img");
  const status = dialog.querySelector(".lightbox-status");
  const magnifications = [1, 1.5, 2, 3, 4];
  let trigger = null;
  let entries = [];
  let position = 0;
  let level = 0;
  let touchStart = null;

  function serialEntry(link) {
    return {url: link.href, label: link.querySelector("img")?.alt || "圖片"};
  }

  function open(link) {
    const gallery = link.closest("[data-gallery]");
    const group = link.closest("[data-lightbox-group]");
    trigger = link;
    position = 0;
    if (gallery) {
      const slides = [...gallery.querySelectorAll(".gallery-thumbs button")];
      entries = slides.map(button => ({
        url: button.querySelector("img").src,
        label: button.getAttribute("aria-label") || "圖片",
        select: () => button.click(),
      }));
      position = Math.max(0, slides.findIndex(button => button.getAttribute("aria-pressed") === "true"));
    } else if (group) {
      const links = [...group.querySelectorAll("a[data-lightbox]")];
      entries = links.map(serialEntry);
      position = links.indexOf(link);
    } else {
      entries = [serialEntry(link)];
    }
    dialog.showModal();
    show();
  }

  function show() {
    level = 0;
    dialog.classList.remove("is-zoomed");
    const current = entries[position];
    current.select?.();
    image.hidden = true;
    status.hidden = true;
    image.alt = current.label;
    image.src = current.url;
    if (image.complete && image.naturalWidth) fit();
  }

  function fit() {
    if (!dialog.open || !image.naturalWidth) return;
    const middleX = (viewport.scrollLeft + viewport.clientWidth / 2 - image.offsetLeft + viewport.offsetLeft) / (image.offsetWidth || 1);
    const middleY = (viewport.scrollTop + viewport.clientHeight / 2 - image.offsetTop + viewport.offsetTop) / (image.offsetHeight || 1);
    const ratio = Math.min(viewport.clientWidth / image.naturalWidth, viewport.clientHeight / image.naturalHeight, 1);
    const scale = ratio * magnifications[level];
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    const centerX = image.hidden ? .5 : Math.min(1, Math.max(0, middleX));
    const centerY = image.hidden ? .5 : Math.min(1, Math.max(0, middleY));
    image.style.width = width + "px";
    image.style.height = height + "px";
    image.hidden = false;
    viewport.scrollLeft = width * centerX - viewport.clientWidth / 2;
    viewport.scrollTop = height * centerY - viewport.clientHeight / 2;
  }

  function step(direction) {
    if (entries.length < 2) return;
    position = (position + direction + entries.length) % entries.length;
    show();
  }

  function zoom(next) {
    const target = Math.min(magnifications.length - 1, Math.max(0, next));
    if (target === level || image.hidden) return;
    level = target;
    dialog.classList.toggle("is-zoomed", level > 0);
    fit();
  }

  document.addEventListener("click", event => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest("a[data-lightbox]");
    if (!link || event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    open(link);
  });

  dialog.querySelector(".lightbox-close").addEventListener("click", () => dialog.close());
  image.addEventListener("click", event => {
    if (event.pointerType !== "touch") zoom(level === 0 ? 2 : 0);
  });
  viewport.addEventListener("touchstart", event => {
    touchStart = event.touches.length === 1 ? {touch: event.touches[0], onImage: event.target === image} : null;
  }, {passive: true});
  viewport.addEventListener("touchcancel", () => { touchStart = null; });
  viewport.addEventListener("touchend", event => {
    const start = touchStart;
    touchStart = null;
    if (!start || event.touches.length) return;
    const end = [...event.changedTouches].find(touch => touch.identifier === start.touch.identifier);
    if (!end) return;
    const x = end.clientX - start.touch.clientX;
    const y = end.clientY - start.touch.clientY;
    if (start.onImage && Math.abs(x) <= 10 && Math.abs(y) <= 10) {
      if (event.cancelable) event.preventDefault();
      zoom(level === 0 ? 2 : 0);
    } else if (level === 0 && entries.length > 1 && Math.abs(x) >= 48 && Math.abs(x) > Math.abs(y)) {
      if (event.cancelable) event.preventDefault();
      step(x < 0 ? 1 : -1);
    }
  }, {passive: false});

  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("keydown", event => {
    if (event.target === viewport && level > 0 && ["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    if (event.key === "ArrowLeft") step(-1);
    else if (event.key === "ArrowRight") step(1);
    else if (event.key === "+" || event.key === "=") zoom(level + 1);
    else if (event.key === "-") zoom(level - 1);
    else if (event.key === "0") zoom(0);
    else return;
    event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    touchStart = null;
    image.hidden = true;
    image.removeAttribute("src");
    trigger?.focus({preventScroll: true});
    trigger = null;
  });
  image.addEventListener("load", fit);
  image.addEventListener("error", () => {
    if (!dialog.open) return;
    image.hidden = true;
    status.hidden = false;
  });
  window.addEventListener("resize", fit);
})();
