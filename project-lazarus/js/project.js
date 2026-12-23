(() => {
  const screen = document.querySelector("#screen");
  const opening = document.querySelector("#opening");
  const prelude = document.querySelector("#prelude");
  const play = document.querySelector("#play-record");
  const launch = document.querySelector("#launch-plan");
  const toggle = document.querySelector("#screen-toggle");
  const previous = document.querySelector("#previous-slide");
  const next = document.querySelector("#next-slide");
  const feedback = document.querySelector("#play-feedback");
  const track = document.querySelector("#film-track");
  const announcement = document.querySelector("#film-announcement");
  const nodes = [...track.querySelectorAll("button")];
  const slides = [...screen.querySelectorAll("[data-slide]")];
  const finalIndex = slides.length - 1;
  const questionIndex = finalIndex - 1;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const slideTransition = parseFloat(getComputedStyle(screen).getPropertyValue("--slide-transition"));
  const readingTime = index => index === questionIndex ? 7000 : 4500;

  let index = -1;
  let playing = false;
  let inView = opening.getBoundingClientRect().bottom > innerHeight / 2;
  let frame = 0;
  let deadline = 0;
  let remaining = 0;
  let launchTimer = 0;
  let departing = null;

  function paint(ratio = 0) {
    track.style.setProperty("--progress", Math.max(0, (index + ratio) / finalIndex) * 100 + "%");
  }

  function settle() {
    if (!departing) return;
    departing.hidden = true;
    departing.classList.remove("departing");
    slides[index].removeEventListener("animationend", onCoverEnd);
    slides[index].classList.remove("incoming");
    departing = null;
  }

  function stopClock() {
    if (frame) {
      remaining = Math.max(0, deadline - performance.now());
      cancelAnimationFrame(frame);
      frame = 0;
    }
    screen.classList.toggle("film-suspended", playing);
  }

  function tick(time) {
    frame = 0;
    if (time >= deadline) {
      if (departing) {
        settle();
        remaining = readingTime(index);
        startClock();
      } else {
        select(index + 1, true);
      }
      return;
    }
    if (!departing) paint(1 - (deadline - time) / readingTime(index));
    frame = requestAnimationFrame(tick);
  }

  function startClock() {
    if (frame || !playing || !inView || document.hidden || reduced.matches) return;
    screen.classList.remove("film-suspended");
    deadline = performance.now() + remaining;
    frame = requestAnimationFrame(tick);
  }

  function syncVisibility() {
    const visible = inView && !document.hidden;
    screen.classList.toggle("crt-active", visible);
    if (visible) startClock();
    else stopClock();
  }

  function select(target, auto) {
    if (target < 0 || target > finalIndex) return;
    stopClock();
    settle();
    screen.classList.remove("film-suspended");
    const oldSlide = index === -1 ? prelude : slides[index];
    const newSlide = slides[target];
    index = target;
    playing = auto && !reduced.matches && target < finalIndex;
    remaining = readingTime(index);
    if (oldSlide !== newSlide) {
      window.clearTimeout(launchTimer);
      oldSlide.inert = true;
      newSlide.inert = false;
      newSlide.hidden = false;
      newSlide.classList.remove("fully-visible");
      if (!reduced.matches) {
        departing = oldSlide;
        oldSlide.classList.add("departing");
        newSlide.classList.add("incoming");
      } else {
        oldSlide.hidden = true;
      }
    }

    const controlsVisible = index < finalIndex;
    previous.hidden = !controlsVisible;
    previous.disabled = index === 0;
    next.hidden = !controlsVisible;
    toggle.hidden = !controlsVisible || reduced.matches;
    toggle.setAttribute("aria-label", playing ? "暫停播放" : "繼續播放");
    nodes.forEach((node, position) => {
      node.disabled = false;
      node.classList.toggle("passed", position < index);
      if (position === index) node.setAttribute("aria-current", "step");
      else node.removeAttribute("aria-current");
    });
    announcement.textContent = nodes[index].getAttribute("aria-label");
    paint();

    if (playing) {
      remaining = departing ? slideTransition : readingTime(index);
      startClock();
    } else if (departing) {
      // Manual selections and the final title retain the visual transition without restarting playback.
      newSlide.addEventListener("animationend", onCoverEnd);
    }
    if (index === finalIndex && oldSlide !== newSlide) {
      launch.disabled = !reduced.matches;
      if (launch.disabled) launchTimer = window.setTimeout(() => { launch.disabled = false; }, 5500);
    }
  }

  function onCoverEnd(event) {
    if (event.target !== event.currentTarget || event.animationName !== "slide-in") return;
    event.currentTarget.removeEventListener("animationend", onCoverEnd);
    settle();
  }

  function togglePlayback() {
    if (index < 0 || index >= finalIndex || reduced.matches) return;
    if (playing) {
      stopClock();
      if (departing) {
        settle();
        remaining = readingTime(index);
      }
      playing = false;
      screen.classList.remove("film-suspended");
      slides[index].classList.add("fully-visible");
    } else {
      playing = true;
      if (departing) {
        settle();
        remaining = readingTime(index);
      }
      startClock();
    }
    toggle.setAttribute("aria-label", playing ? "暫停播放" : "繼續播放");
    feedback.classList.remove("show");
    const state = playing ? "play" : "pause";
    requestAnimationFrame(() => {
      feedback.dataset.state = state;
      feedback.classList.add("show");
    });
  }

  if (reduced.matches) play.disabled = false;
  else window.setTimeout(() => { play.disabled = false; }, 2500);

  play.addEventListener("click", () => {
    select(0, true);
    (reduced.matches ? next : toggle).focus({preventScroll: true});
  });
  toggle.addEventListener("click", togglePlayback);
  previous.addEventListener("click", () => select(index - 1, false));
  next.addEventListener("click", () => select(index + 1, false));
  nodes.forEach((node, position) => node.addEventListener("click", () => select(position, false)));

  screen.addEventListener("keydown", event => {
    if (index < 0 || index >= finalIndex || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    select(index + (event.key === "ArrowRight" ? 1 : -1), false);
  });

  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting && entry.intersectionRatio >= .5;
    syncVisibility();
  }, {threshold: .5}).observe(opening);
  document.addEventListener("visibilitychange", syncVisibility);
  reduced.addEventListener("change", () => {
    if (reduced.matches) {
      play.disabled = false;
      launch.disabled = false;
      if (index >= 0) select(index, false);
    } else if (index >= 0 && index < finalIndex) {
      toggle.hidden = false;
    }
  });
})();

document.querySelectorAll("[data-switcher]").forEach(group => {
  const controls = [...group.querySelectorAll("button[aria-controls]")];
  const panels = controls.map(control => document.getElementById(control.getAttribute("aria-controls")));
  const reader = group.querySelector(".file-body");
  controls.forEach((control, index) => control.addEventListener("click", () => {
    if (control.getAttribute("aria-pressed") === "true") return;
    controls.forEach((item, position) => {
      const active = position === index;
      item.setAttribute("aria-pressed", String(active));
      panels[position].hidden = !active;
    });
    if (reader) reader.scrollTop = 0;
  }));
});

function openTranslationLink() {
  if (location.hash === "#translation") {
    document.querySelector('button[aria-controls="case-world"]').click();
  }
}

window.addEventListener("hashchange", openTranslationLink);
openTranslationLink();

const withoutHover = matchMedia("(hover: none)");
document.querySelectorAll("[data-photo-carousel]").forEach(carousel => {
  const slides = [...carousel.querySelectorAll("[data-photo-slide]")];
  const frame = slides[0].closest("[data-photo-frame]");
  const images = slides.map(slide => slide.querySelector("img"));
  const caption = carousel.querySelector("[data-photo-caption]");
  const count = carousel.querySelector("[data-photo-count]");
  const tray = carousel.querySelector("[data-photo-thumbs]");
  let index = 0;

  const thumbnails = images.map((image, position) => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", image.alt);
    button.setAttribute("aria-pressed", String(position === 0));
    const thumb = document.createElement("img");
    thumb.src = image.getAttribute("src");
    thumb.alt = "";
    thumb.loading = "lazy";
    button.append(thumb);
    tray.append(button);
    button.addEventListener("click", () => selectPhoto(position));
    return button;
  });

  function selectPhoto(next) {
    const restoreImageFocus = document.activeElement === slides[index];
    index = (next + slides.length) % slides.length;
    slides.forEach((slide, position) => { slide.hidden = position !== index; });
    thumbnails.forEach((button, position) => button.setAttribute("aria-pressed", String(position === index)));
    caption.textContent = images[index].alt;
    if (count) count.textContent = `${index + 1} / ${slides.length}`;
    if (restoreImageFocus) slides[index].focus({preventScroll: true});
  }

  carousel.querySelectorAll("[data-photo-step]").forEach(control => {
    control.addEventListener("click", () => selectPhoto(index + Number(control.dataset.photoStep)));
  });
  frame.addEventListener("click", event => {
    if (!event.target.closest("[data-photo-slide]") || frame.classList.contains("show-controls")) return;
    if (event.pointerType === "touch" || (event.detail > 0 && withoutHover.matches)) {
      event.preventDefault();
      frame.classList.add("show-controls");
    }
  });
  carousel.addEventListener("keydown", event => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      selectPhoto(index + (event.key === "ArrowRight" ? 1 : -1));
    } else if (event.key === "Escape") frame.classList.remove("show-controls");
  });
});

document.addEventListener("pointerdown", event => {
  for (const frame of document.querySelectorAll("[data-photo-frame].show-controls")) {
    if (!frame.contains(event.target)) frame.classList.remove("show-controls");
  }
});

document.querySelectorAll("[data-trailer]").forEach(trailer => {
  const scene = trailer.closest("[data-scene]");
  const slot = trailer.querySelector("[data-trailer-frame]");
  const play = trailer.querySelector("[data-trailer-play]");
  const playbackOverride = trailer.dataset.trailerStart;
  const youtube = new URL(playbackOverride || trailer.querySelector("[data-trailer-link]").href);
  const videoId = youtube.searchParams.get("v");
  const embed = new URL("https://www.youtube-nocookie.com/embed/" + encodeURIComponent(videoId));
  if (playbackOverride) {
    for (const parameter of ["list", "index"]) {
      const value = youtube.searchParams.get(parameter);
      if (value !== null) embed.searchParams.set(parameter, value);
    }
  }
  embed.searchParams.set("autoplay", "1");
  let player = null;

  function stop() {
    if (!player) return;
    const restoreFocus = document.activeElement === player;
    player.remove();
    player = null;
    play.hidden = false;
    if (restoreFocus) play.focus({preventScroll: true});
  }

  play.addEventListener("click", () => {
    if (player) return;
    player = document.createElement("iframe");
    player.title = trailer.querySelector("h3")?.textContent || "《拉撒路計畫》前導影片";
    player.src = embed.href;
    player.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    player.allowFullscreen = true;
    player.referrerPolicy = "strict-origin-when-cross-origin";
    play.hidden = true;
    slot.append(player);
    player.focus({preventScroll: true});
  });
  new IntersectionObserver(([entry]) => {
    if (entry.intersectionRatio < .01) stop();
  }, {threshold: .01}).observe(scene);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });
});
