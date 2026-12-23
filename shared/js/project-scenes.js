// Document scrolling behavior from the 0.6.3 project page.
(() => {
  const stages = [...document.querySelectorAll("[data-scene]")];
  const archive = document.querySelector("[data-archive]");
  const stops = archive ? [...stages, archive] : stages;
  const dots = [...document.querySelectorAll("[data-dot]")];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const choice = "[data-native-scroll], input, select, textarea, iframe, video, dialog, [contenteditable]";
  const fixed = "header, .site-header, .scene-dots";
  let animation = 0;
  let lockUntil = 0;
  let lastWheel = -Infinity;
  let wheelDistance = 0;
  let wheelConsumed = false;
  let gesture = null;
  let crossfade = [];

  const topOf = element => Math.round(element.getBoundingClientRect().top + scrollY);
  const bottomOf = element => Math.max(topOf(element), topOf(element) + element.offsetHeight - innerHeight);
  const indexAt = value => stops.reduce((current, element, index) =>
    value >= topOf(element) - 3 ? index : current, 0);
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  const writeScroll = value => window.scrollTo({top:value, behavior:"instant"});

  function sync() {
    const current = stops[indexAt(scrollY)];
    dots.forEach(dot => {
      const active = dot.dataset.dot === current.id;
      dot.classList.toggle("on", active);
      if (active) dot.setAttribute("aria-current", "location");
      else dot.removeAttribute("aria-current");
    });
  }

  function go(id, end = false) {
    const element = stops.find(stop => stop.id === id);
    if (!element) return;
    cancelAnimationFrame(animation);
    animation = 0;
    crossfade.forEach(scene => scene.style.removeProperty("--scene-opacity"));
    crossfade = [];
    if (reduced.matches) {
      lockUntil = 0;
      writeScroll(end ? bottomOf(element) : topOf(element));
      sync();
      return;
    }
    const start = performance.now();
    const from = scrollY;
    const currentIndex = indexAt(from);
    const current = stops[currentIndex];
    const fadeGroup = current.closest("[data-crossfade-scenes]");
    const adjacent = Math.abs(stops.indexOf(element) - currentIndex) === 1;
    if ((adjacent && fadeGroup?.contains(element)) ||
        current.dataset.crossfadeTo === id || element.dataset.crossfadeTo === current.id) {
      crossfade = [current, element];
    }
    lockUntil = start + 1420;
    function frame(time) {
      const progress = Math.min(1, (time - start) / 1200);
      const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
      const destination = end ? bottomOf(element) : topOf(element);
      writeScroll(from + (destination - from) * eased);
      if (crossfade.length) {
        current.style.setProperty("--scene-opacity", 1 - eased * .85);
        element.style.setProperty("--scene-opacity", .15 + eased * .85);
      }
      if (progress < 1) animation = requestAnimationFrame(frame);
      else {
        writeScroll(destination);
        lockUntil = performance.now() + 220;
        animation = 0;
        crossfade.forEach(scene => scene.style.removeProperty("--scene-opacity"));
        crossfade = [];
        sync();
      }
    }
    animation = requestAnimationFrame(frame);
  }

  function readingAt(position, direction) {
    const index = indexAt(position);
    const element = stops[index];
    const top = topOf(element);
    if (element === archive) {
      if (position > top + 3 || direction > 0) return null;
      return {top, bottom:top, destination:stages.at(-1)};
    }
    const bottom = bottomOf(element);
    const atEdge = direction > 0 ? position >= bottom - 3 : position <= top + 3;
    return {top, bottom, destination:atEdge ? stops[index + direction] : null};
  }

  document.addEventListener("click", event => {
    if (!(event.target instanceof Element)) return;
    const control = event.target.closest("[data-go], [data-dot]");
    if (!control || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(control.dataset.go || control.dataset.dot);
  });
  window.addEventListener("scroll", sync, {passive:true});
  window.addEventListener("resize", sync);
  sync();

  window.addEventListener("wheel", event => {
    if (reduced.matches || event.ctrlKey || event.target.closest(choice + ", " + fixed)) return;
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
    const delta = event.deltaY * scale;
    if (!delta || Math.abs(event.deltaX * scale) >= Math.abs(delta)) return;
    const now = performance.now();
    if (now - lastWheel > 175) {
      wheelDistance = 0;
      wheelConsumed = false;
    }
    lastWheel = now;
    const direction = Math.sign(delta);
    const reading = readingAt(scrollY, direction);
    if (animation || now < lockUntil) {
      event.preventDefault();
      return;
    }
    if (!reading) return;
    if (wheelConsumed) {
      event.preventDefault();
      return;
    }
    if (reading.destination) {
      event.preventDefault();
      wheelDistance += delta;
      if (Math.abs(wheelDistance) >= 35) {
        wheelConsumed = true;
        go(reading.destination.id, direction < 0);
      }
      return;
    }
    const next = scrollY + delta;
    if (next > reading.bottom || next < reading.top) {
      event.preventDefault();
      writeScroll(clamp(next, reading.top, reading.bottom));
      wheelConsumed = true;
    }
  }, {passive:false});

  window.addEventListener("touchstart", event => {
    gesture = null;
    if (reduced.matches || event.touches.length !== 1 || event.target.closest(choice + ", " + fixed)) return;
    const finger = event.touches[0];
    gesture = {x:finger.clientX, y:finger.clientY, scroll:scrollY,
      locked:Boolean(animation) || performance.now() < lockUntil, direction:0, reading:null};
  }, {passive:true});

  window.addEventListener("touchmove", event => {
    if (!gesture || reduced.matches || event.touches.length !== 1) {
      gesture = null;
      return;
    }
    const finger = event.touches[0];
    const x = finger.clientX - gesture.x;
    const y = gesture.y - finger.clientY;
    if (!gesture.direction) {
      if (Math.max(Math.abs(x), Math.abs(y)) < 8) return;
      if (Math.abs(x) >= Math.abs(y)) {
        gesture = null;
        return;
      }
      gesture.direction = Math.sign(y);
      gesture.reading = readingAt(gesture.scroll, gesture.direction);
    }
    if (!gesture.reading && !gesture.locked) return;
    if (event.cancelable) event.preventDefault();
    if (gesture.locked || gesture.reading.destination) return;
    const {top,bottom} = gesture.reading;
    writeScroll(clamp(gesture.scroll + y, top, bottom));
  }, {passive:false});

  window.addEventListener("touchend", event => {
    if (gesture?.reading?.destination && !gesture.locked && event.changedTouches.length) {
      const y = gesture.y - event.changedTouches[0].clientY;
      if (Math.abs(y) >= 45 && Math.sign(y) === gesture.direction)
        go(gesture.reading.destination.id, gesture.direction < 0);
    }
    gesture = null;
  }, {passive:true});
  window.addEventListener("touchcancel", () => { gesture = null; }, {passive:true});

  window.addEventListener("keydown", event => {
    if (reduced.matches || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
      event.target.closest(choice + ", button, a")) return;
    if (!["ArrowUp","ArrowDown","PageUp","PageDown"," "].includes(event.key)) return;
    const direction = ["ArrowUp","PageUp"].includes(event.key) || (event.key === " " && event.shiftKey) ? -1 : 1;
    if (animation || performance.now() < lockUntil) {
      event.preventDefault();
      return;
    }
    const reading = readingAt(scrollY, direction);
    if (!reading) return;
    event.preventDefault();
    if (reading.destination) go(reading.destination.id, direction < 0);
    else writeScroll(clamp(scrollY + direction * (event.key.startsWith("Arrow") ? 40 : innerHeight * .85),reading.top,reading.bottom));
  });
})();
