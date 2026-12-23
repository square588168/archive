function renderArticleSection(articles, sectionTitle) {
  const items = document.body.hasAttribute("data-design-reader") ? articles : ArticlePins.normalize(articles);
  const href = item => "article.html?id=" + encodeURIComponent(item.slug);
  const element = (name, text = "", attributes = {}) => Object.assign(document.createElement(name), {textContent: text}, attributes);

  if (document.body.hasAttribute("data-design-reader")) {
    const slug = new URLSearchParams(location.search).get("id");
    const item = items.find(article => article.slug === slug);
    if (item) {
      document.title = item.title + "｜" + sectionTitle;
      document.querySelector("[data-reading-title]").textContent = item.title;
      document.querySelector("[data-reading-meta]").append(...[item.node, ...item.tags].filter(Boolean).map(label => element("li", label)));
      document.querySelector("[data-reading-body]").innerHTML = item.body;
    }
    return;
  }

  function image(src) {
    return element("img", "", {src, alt: "", loading: "lazy", decoding: "async"});
  }

  const search = {};
  const list = document.getElementById("article-preview-list");
  for (const item of items) {
    const article = element("li");
    article.dataset.projectFeatured = String(item.featured);
    article.dataset.showcasePinned = String(item.pins.showcase);
    article.dataset.listPinned = String(item.pins.list);
    article.dataset.bannerPinned = String(item.pins.banner);
    const meta = element("div", "", {className: "article-meta"});
    if (item.node) {
      const date = /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(item.node);
      const node = element(date ? "time" : "span", item.node);
      if (date) node.dateTime = item.node;
      else node.dataset.articleNode = "";
      meta.append(node);
    }
    for (const [index,tag] of item.tags.entries()) {
      const label = element("span", tag);
      label.dataset.articleTag = tag;
      if(Number.isInteger(item.tagRanks?.[index])) label.dataset.tagRank=item.tagRanks[index];
      meta.append(label);
    }
    const link = element("a", "", {className: "article-preview", href: href(item)});
    const copy = element("div");
    copy.append(meta, element("h3", item.title));
    if (item.summary) copy.append(element("p", item.summary));
    copy.append(element("span", "閱讀全文 →", {className: "article-preview-more"}));
    if (item.cover) link.append(image(item.cover));
    link.append(copy);
    article.append(link);
    search[href(item)] = item.search;
    list.append(article);
  }
  document.getElementById("article-search-text").textContent = JSON.stringify(search);

  const slides = [...items].reverse().filter(item => item.pins.banner && item.cover);
  if (!slides.length) return;
  const banner = document.querySelector(".design-banner");
  const art = document.querySelector("[data-banner-link]");
  let photo = banner.querySelector("[data-banner-image]");
  const title = banner.querySelector("[data-banner-title]");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let current = 0;
  let requested = 0;
  let revision = 0;
  let timer;
  let hovered = false;
  let focused = false;
  let gesture = null;
  let dragged = false;
  let transition;

  function label(item) {
    art.href = title.href = href(item);
    // Use the author's punctuation as the only cue to introduce a second line.
    const split = /^(.{2,}[！？!?]+)([^！？!?].*)$/u.exec(item.title);
    title.setAttribute("aria-label", item.title);
    title.title = item.title;
    title.replaceChildren();
    if (split && split[2].trim().length > 1) {
      title.append(element("span", split[1], {className:"banner-lead"}), element("span", split[2], {className:"banner-main"}));
    } else {
      title.append(element("span", item.title, {className:"banner-main"}));
    }
  }

  art.tabIndex = -1;
  art.setAttribute("aria-hidden", "true");
  art.draggable = photo.draggable = title.draggable = false;
  art.hidden = title.hidden = false;
  label(slides[0]);
  photo.src = slides[0].cover;
  if (slides.length < 2) return;

  banner.classList.add("is-carousel");
  for (const button of banner.querySelectorAll("[data-banner-step]")) {
    button.hidden = false;
    button.addEventListener("click", () => step(Number(button.dataset.bannerStep)));
  }
  title.setAttribute("aria-keyshortcuts", "ArrowLeft ArrowRight");
  function schedule() {
    clearTimeout(timer);
    if (!hovered && !focused && !gesture && !document.hidden && !reducedMotion.matches) {
      timer = setTimeout(() => step(1), 6000);
    }
  }

  function display(next, item, direction) {
    transition?.finish();
    const previous = photo;
    const caption = title.cloneNode(true);
    caption.removeAttribute("href");
    caption.removeAttribute("data-banner-title");
    caption.removeAttribute("aria-keyshortcuts");
    caption.setAttribute("aria-hidden", "true");
    caption.className = "outgoing-caption";
    previous.removeAttribute("data-banner-image");
    next.setAttribute("data-banner-image", "");
    art.append(next);
    photo = next;
    label(item);
    if (reducedMotion.matches || !next.animate) {
      previous.remove();
      return;
    }

    title.before(caption);
    const timing = {duration: 720, easing: "cubic-bezier(.35,0,.2,1)"};
    const offset = sign => "translateX(" + (sign * direction * 2) + "%) scale(1.05)";
    // Keep both images in the same 4:1 viewport until the dissolve finishes.
    const animations = [
      previous.animate([{opacity: 1, transform: "none"}, {opacity: 0, transform: offset(-1)}], timing),
      next.animate([{opacity: 0, transform: offset(1)}, {opacity: 1, transform: "none"}], timing),
      caption.animate([{opacity: 1}, {opacity: 0, offset: .42}, {opacity: 0}], timing),
      title.animate([{opacity: 0}, {opacity: 0, offset: .4}, {opacity: 1}], timing),
    ];
    function finish() {
      previous.remove();
      caption.remove();
      for (const animation of animations) animation.cancel();
      transition = null;
    }
    transition = {finish};
    animations[1].onfinish = () => {
      if (transition?.finish === finish) finish();
    };
  }

  async function step(direction) {
    const id = ++revision;
    clearTimeout(timer);
    // Decode offscreen first. An earlier load must never undo a later swipe.
    do {
      requested = (requested + direction + slides.length) % slides.length;
      if (requested === current) break;
      const item = slides[requested];
      const next = new Image();
      next.alt = "";
      next.draggable = false;
      next.src = item.cover;
      try { await next.decode(); }
      catch {
        if (revision !== id) return;
        continue;
      }
      if (revision !== id) return;
      current = requested;
      display(next, item, direction);
      break;
    } while (true);
    schedule();
  }

  banner.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0 || gesture) return;
    dragged = false;
    if (event.target.closest("button")) return;
    gesture = {id: event.pointerId, x: event.clientX, y: event.clientY};
    event.target.setPointerCapture(event.pointerId);
    clearTimeout(timer);
  });
  banner.addEventListener("pointermove", event => {
    if (gesture?.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 9) dragged = true;
  });
  function end(event) {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    gesture = null;
    const threshold = Math.min(76, Math.max(32, banner.clientWidth * .075));
    if (event.type === "pointerup" && Math.abs(dx) >= threshold && Math.abs(dx) > Math.abs(dy) * 1.3) {
      dragged = true;
      step(dx < 0 ? 1 : -1);
    } else schedule();
  }
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) banner.addEventListener(name, end);
  banner.addEventListener("click", event => {
    if (dragged && event.detail > 0) event.preventDefault();
  }, true);
  banner.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    step(event.key === "ArrowLeft" ? -1 : 1);
  });
  banner.addEventListener("pointerenter", event => {
    if (event.pointerType === "mouse") { hovered = true; schedule(); }
  });
  banner.addEventListener("pointerleave", event => {
    if (event.pointerType === "mouse") { hovered = false; schedule(); }
  });
  banner.addEventListener("focusin", () => { focused = true; schedule(); });
  banner.addEventListener("focusout", event => {
    if (!banner.contains(event.relatedTarget)) { focused = false; schedule(); }
  });
  reducedMotion.addEventListener("change", () => {
    if (reducedMotion.matches) transition?.finish();
    schedule();
  });
  document.addEventListener("visibilitychange", schedule);
  schedule();
}
