for (const gallery of document.querySelectorAll("[data-gallery]")) {
  const slides = [...gallery.querySelectorAll(".gallery-thumbs button")];
  const mainImage = gallery.querySelector("[data-gallery-main]");
  const count = gallery.querySelector("[data-gallery-count]");
  const toggle = gallery.querySelector("[data-gallery-toggle]");
  let current = 0;
  const setControls = open => {
    gallery.classList.toggle("show-controls", open);
    toggle.setAttribute("aria-expanded", String(open));
  };

  toggle.addEventListener("click", () => setControls(toggle.getAttribute("aria-expanded") !== "true"));
  document.addEventListener("click", event => {
    if (!gallery.contains(event.target)) setControls(false);
  });
  gallery.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      setControls(false);
      if (getComputedStyle(toggle).display !== "none") toggle.focus();
    }
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    selectSlide(current + (event.key === "ArrowRight" ? 1 : -1));
  });

  function selectSlide(index) {
    current = (index + slides.length) % slides.length;
    const active = slides[current];
    mainImage.src = active.querySelector("img").src;
    mainImage.closest("a[data-lightbox]").href = mainImage.src;
    mainImage.alt = active.getAttribute("aria-label");
    count.textContent = `${current + 1} / ${slides.length}`;
    slides.forEach((slide, position) => {
      slide.classList.toggle("on", position === current);
      slide.setAttribute("aria-pressed", String(position === current));
    });
  }

  slides.forEach((slide, index) => {
    slide.addEventListener("click", () => selectSlide(index));
  });
  for (const step of gallery.querySelectorAll("[data-gallery-step]")) {
    step.addEventListener("click", () => selectSlide(current + Number(step.dataset.galleryStep)));
  }
}

const milestones = [...document.querySelectorAll(".milestone")];
for (const button of milestones) {
  button.addEventListener("click", () => {
    for (const item of milestones) {
      const selected = item === button;
      item.classList.toggle("on", selected);
      item.setAttribute("aria-pressed", String(selected));
      document.getElementById(item.getAttribute("aria-controls")).hidden = !selected;
    }
  });
}

