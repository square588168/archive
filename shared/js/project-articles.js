(() => {
  const section = document.getElementById("article-previews");
  const filters = document.getElementById("article-filters");
  const list = section.querySelector(".article-preview-list");
  const results = document.getElementById("article-filter-results");
  const tagFilter = document.getElementById("article-filter-tags");
  const query = document.getElementById("article-filter-query");
  const year = document.getElementById("article-filter-year");
  const month = document.getElementById("article-filter-month");
  const order = document.getElementById("article-filter-order");
  const featured = document.getElementById("article-filter-featured");
  const storageKey = "personal-site:" + section.dataset.projectKey + ":article-filters-v2";
  const normalize = text => text.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
  const searchBody = JSON.parse(document.getElementById("article-search-text").textContent);
  const tagNames = new Map();
  const tagRanks = new Map();

  // Use the existing time node when it contains a calendar date.
  function calendarDate(value) {
    const label = normalize(value).replace(/\s*[年月./-]\s*/g, "-").replace(/(?:\s*日|-)$/, "");
    const parts = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(label);
    if (!parts) return null;
    const [, year, month, day] = parts;
    const y = Number(year);
    const m = Number(month ?? 0);
    const d = Number(day ?? 0);
    const leapYear = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
    const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (y === 0 || (month && (m < 1 || m > 12)) || (day && (d < 1 || d > daysInMonth[m - 1]))) return null;
    return {year, month: month ? String(m) : "", key: y * 10000 + m * 100 + d};
  }

  const entries = [...list.children].map((card, index) => {
    const link = card.querySelector(".article-preview");
    const heading = link.querySelector("h3");
    const node = card.querySelector("time, [data-article-node]");
    const tags = new Set();
    for (const tag of card.querySelectorAll("[data-article-tag]")) {
      const key = tag.dataset.articleTag;
      tags.add(key);
      tagNames.set(key, tag.textContent.trim());
      const rank=Number(tag.dataset.tagRank);
      if (Number.isInteger(rank) && rank>=0) tagRanks.set(key,rank);
    }
    return {
      card, link, heading, index,
      terms: normalize([link.textContent, searchBody[link.getAttribute("href")] || ""].join(" ")),
      date: calendarDate(node?.getAttribute("datetime") || node?.textContent || ""),
      tags,
      featured: card.dataset.projectFeatured === "true",
      showcasePinned: card.dataset.showcasePinned === "true",
      listPinned: card.dataset.listPinned === "true",
      anyPinned: card.dataset.listPinned === "true" || card.dataset.showcasePinned === "true" || card.dataset.bannerPinned === "true",
    };
  });

  function compareDates(a, b, direction) {
    if (a.date && b.date) return direction * (a.date.key - b.date.key) || a.index - b.index;
    return Number(!a.date) - Number(!b.date) || direction * (a.index - b.index);
  }

  const showcase = entries.filter(entry => entry.showcasePinned || (!["design", "journal"].includes(section.dataset.projectKey) && entry.featured));
  showcase.sort((a, b) => Number(b.showcasePinned) - Number(a.showcasePinned) || compareDates(a, b, -1));
  const showcaseSection = section.querySelector(".article-featured");
  showcaseSection?.querySelectorAll("[data-featured-grid] article").forEach((card, index) => {
    const entry = showcase[index];
    if (!entry) { card.hidden = true; return; }
    const link = document.createElement("a");
    link.href = entry.link.href;
    const image = entry.link.querySelector("img");
    const summary = entry.link.querySelector("p");
    if (image) link.append(image.cloneNode());
    link.append(entry.heading.cloneNode(true));
    if (summary) link.append(summary.cloneNode(true));
    card.removeAttribute("aria-hidden");
    card.append(link);
  });
  if (showcaseSection) showcaseSection.hidden = !showcase.length;

  const selectedTags = new Set();
  const years = [...new Set(entries.map(entry => entry.date?.year).filter(Boolean))].sort().reverse();
  year.append(...years.map(value => new Option(value + " 年", value)));
  for (let index = 1; index <= 12; index++) month.add(new Option(index + " 月", index));
  let renderedOrder = "";

  try {
    const state = JSON.parse(sessionStorage.getItem(storageKey)) || {};
    if (typeof state.query === "string") query.value = state.query;
    if (years.includes(state.year)) year.value = state.year;
    if ([...month.options].some(option => option.value === state.month)) month.value = state.month;
    if (state.order === "old") order.value = "old";
    if (state.featured === "featured") featured.value = "featured";
    if (Array.isArray(state.tags)) {
      for (const tag of state.tags) if (tagNames.has(tag)) selectedTags.add(tag);
    }
  } catch {
    // Filters still work when session storage is disabled.
  }

  const tagButtons = new Map();
  const rankOf=key=>tagRanks.get(key) ?? Number.MAX_SAFE_INTEGER;
  for (const [key, label] of [...tagNames].sort(([a],[b])=>rankOf(a)-rankOf(b))) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.setAttribute("aria-controls", list.id);
    button.addEventListener("click", () => {
      if (selectedTags.has(key)) selectedTags.delete(key);
      else selectedTags.add(key);
      applyFilters();
    });
    tagFilter.append(button);
    tagButtons.set(key, button);
  }

  function applyFilters() {
    const words = normalize(query.value).split(" ").filter(Boolean);
    const onlyFeatured = featured.value === "featured";
    const tags = [...selectedTags];
    const pin = words.length || year.value || month.value || onlyFeatured || tags.length ? "anyPinned" : "listPinned";
    const sorted = order.value + ":" + pin;

    if (renderedOrder !== sorted) {
      renderedOrder = sorted;
      const direction = order.value === "new" ? -1 : 1;
      const cards = [...entries].sort((a, b) => Number(b[pin]) - Number(a[pin]) || compareDates(a, b, direction));
      list.append(...cards.map(entry => entry.card));
    }

    let count = 0;
    for (const entry of entries) {
      const visible = (!year.value || entry.date?.year === year.value)
        && (!month.value || entry.date?.month === month.value)
        && (!onlyFeatured || entry.featured)
        && words.every(word => entry.terms.includes(word))
        && tags.every(tag => entry.tags.has(tag));
      entry.card.hidden = !visible;
      if (visible) count++;
    }

    for (const [tag, button] of tagButtons) {
      button.setAttribute("aria-pressed", String(selectedTags.has(tag)));
    }
    results.textContent = !entries.length ? "目前尚無文章。" : count
      ? "顯示 " + count + "／" + entries.length + " 篇"
      : onlyFeatured && !entries.some(entry => entry.featured)
        ? "目前沒有精選文章。"
        : "沒有符合條件的文章。";
    results.toggleAttribute("data-empty", count === 0);

    try {
      sessionStorage.setItem(storageKey, JSON.stringify({
        query: query.value, year: year.value, month: month.value, order: order.value,
        featured: featured.value, tags: [...selectedTags],
      }));
    } catch {
      // Filter changes still take effect in the current page.
    }
  }

  for (const control of [query, year, month, order, featured]) control.addEventListener("input", applyFilters);
  applyFilters();
  tagFilter.hidden = !tagButtons.size;
  filters.hidden = false;
  results.hidden = false;
})();
