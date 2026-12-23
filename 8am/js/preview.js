(() => {
  const morning = document.querySelector("[data-morning]");
  const opening = morning.closest("[data-scene]");
  const experience = opening.closest("[data-morning-round]");
  const title = document.getElementById("game-title");
  const prologue = morning.querySelector("[data-prologue]");
  const room = morning.querySelector("[data-room]");
  const wake = prologue.querySelector("[data-wake]");
  const replay = prologue.querySelector("[data-replay]");
  const explore = opening.querySelector('[data-go="intro"]');
  const introTitle = document.getElementById("intro-title");
  const lines = [...prologue.querySelectorAll("[data-prologue-line]")];
  const rounds = lines.map(line => [line.textContent, line.dataset.second, line.dataset.third]);
  const doorFadeDuration = 750;
  opening.style.setProperty("--morning-exit-duration", `${doorFadeDuration}ms`);
  const art = room.querySelector(".room-art");
  const stage = art.parentElement;
  const roomWidth = 192;
  const roomHeight = 216;
  const objects = [...art.querySelectorAll("[data-object]")];
  const targets = [...art.querySelectorAll("[data-bounds]")].reverse().map(layer => {
    const [x, y, width, height] = layer.dataset.bounds.split(" ").map(Number);
    const button = objects.find(object => object.dataset.object === (layer.dataset.layer || layer.dataset.object)) || null;
    const mask = layer.dataset.mask ? atob(layer.dataset.mask) : null;
    if (button) {
      button.style.left = (x + width / 2) / roomWidth * 100 + "%";
      button.style.top = (y + height / 2) / roomHeight * 100 + "%";
    }
    return {button, x, y, width, height, mask};
  });
  const objectTitle = room.querySelector("[data-object-title]");
  const objectText = room.querySelector("[data-object-text]");
  const roomAction = room.querySelector("[data-room-action]");
  const tasks = [...room.querySelectorAll("[data-room-task]")];
  const roomHint = objectText.textContent;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let selection = null;
  let hoveredObject = null;
  let completedTasks = 0;
  let transitioning = false;
  let round = 0;

  function sizeRoom() {
    const available = stage.clientWidth;
    if (!available) return;
    const scale = Math.max(1, Math.min(3, Math.floor(available / roomWidth)));
    room.style.setProperty("--room-scale", scale);
  }
  new ResizeObserver(sizeRoom).observe(stage);

  function taskIndex(object) {
    return tasks.findIndex(task => task.dataset.roomTask === object?.dataset.object);
  }

  function setTaskProgress(count) {
    completedTasks = count;
    tasks.forEach((task, index) => {
      const done = index < count;
      task.toggleAttribute("data-done", done);
      task.querySelector(".room-task-status").textContent = done ? "已完成" : "未完成";
    });
  }

  function roomDialogue(object, field) {
    const data = object?.dataset;
    if (!data?.[field]) return roomHint;
    return [data[field], data[field + "Second"], data[field + "Third"]]
      .slice(0, round + 1)
      .filter(Boolean)
      .join("\n\n");
  }

  function select(object) {
    selection = object;
    for (const button of objects) button.setAttribute("aria-pressed", String(button === selection));
    objectTitle.textContent = object?.getAttribute("aria-label") || "房間";
    const index = taskIndex(object);
    const done = index >= 0 && index < completedTasks;
    const actionAvailable = index >= completedTasks;
    objectText.textContent = roomDialogue(object, done ? "confirmed" : "description");
    objectText.parentElement.scrollTop = 0;
    roomAction.textContent = actionAvailable ? tasks[index].querySelector("[data-task-label]").textContent : "";
    roomAction.dataset.available = String(actionAvailable);
  }

  function objectAt(event) {
    const bounds = art.getBoundingClientRect();
    const x = Math.floor((event.clientX - bounds.left) * roomWidth / bounds.width);
    const y = Math.floor((event.clientY - bounds.top) * roomHeight / bounds.height);
    for (const target of targets) {
      const column = x - target.x;
      const row = y - target.y;
      if (column < 0 || row < 0 || column >= target.width || row >= target.height) continue;
      // The PNG alpha masks are packed row by row so local file pages never need canvas access.
      const pixel = row * target.width + column;
      if (!target.mask || (target.mask.charCodeAt(pixel >> 3) & (1 << (pixel & 7)))) {
        return target.button;
      }
    }
    return null;
  }

  for (const button of objects) {
    button.addEventListener("click", () => select(button));
  }

  function setHoveredObject(object) {
    if (object === hoveredObject) return;
    hoveredObject?.removeAttribute("data-hover");
    object?.setAttribute("data-hover", "");
    hoveredObject = object;
    art.classList.toggle("has-hotspot", Boolean(object));
  }

  art.addEventListener("pointermove", event => {
    if (event.pointerType === "mouse") setHoveredObject(objectAt(event));
  });
  art.addEventListener("pointerleave", () => setHoveredObject(null));
  art.addEventListener("click", event => {
    if (!event.detail) return;
    const object = objectAt(event);
    if (!object) return;
    object.focus({preventScroll:true});
    select(object);
  });

  roomAction.addEventListener("click", () => {
    if (transitioning) return;
    const index = taskIndex(selection);
    if (index < completedTasks) return;
    if (index > completedTasks) {
      objectText.textContent = "還不是時候。";
      objectText.parentElement.scrollTop = 0;
      return;
    }
    if (selection.dataset.object === "door") {
      leaveRoom();
      return;
    }
    setTaskProgress(index + 1);
    selection.focus({preventScroll:true});
    select(selection);
  });

  function showRoom() {
    if (transitioning || !room.hidden || wake.hidden) return;
    transitioning = true;
    wake.setAttribute("aria-disabled", "true");

    function openRoom() {
      room.hidden = false;
      room.inert = false;
      prologue.hidden = true;
      morning.classList.add("in-room");
      sizeRoom();
      morning.classList.remove("changing");
      opening.classList.remove("warming");
      wake.removeAttribute("aria-disabled");
      opening.scrollIntoView({block: "start"});
      title.focus({preventScroll:true});
      transitioning = false;
    }

    if (reduced.matches) {
      openRoom();
      return;
    }
    window.setTimeout(() => {
      opening.classList.add("warming");
      morning.classList.add("changing");
    }, 340);
    window.setTimeout(openRoom, 770);
  }

  function setRound(index) {
    round = index;
    experience.dataset.morningRound = String(round + 1);
    lines.forEach((line, index) => { line.textContent = rounds[index][round]; });
  }

  function leaveRoom() {
    transitioning = true;
    room.inert = true;
    setHoveredObject(null);
    opening.classList.add("leaving-room");

    window.setTimeout(() => {
      const finished = round === rounds[0].length - 1;
      if (finished) {
        setTaskProgress(tasks.length);
        wake.hidden = true;
        replay.hidden = false;
      } else {
        setRound(round + 1);
        setTaskProgress(0);
      }
      select(null);
      room.hidden = true;
      prologue.hidden = false;
      morning.classList.remove("in-room");
      opening.classList.remove("leaving-room");
      transitioning = false;

      if (finished) {
        explore.click();
        introTitle.focus({preventScroll:true});
      } else {
        opening.scrollIntoView({block: "start"});
        opening.focus({preventScroll:true});
      }
    }, doorFadeDuration);
  }

  wake.addEventListener("click", showRoom);
  replay.addEventListener("click", () => {
    setRound(0);
    setTaskProgress(0);
    replay.hidden = true;
    wake.hidden = false;
    opening.scrollIntoView({block: "start"});
    opening.focus({preventScroll:true});
  });

  const nodes = [...document.querySelectorAll(".timeline button")];
  for (const node of nodes) {
    node.addEventListener("click", () => {
      for (const item of nodes) {
        item.setAttribute("aria-pressed", String(item === node));
        document.getElementById(item.getAttribute("aria-controls")).hidden = item !== node;
      }
    });
  }
})();

(() => {
  const intro = document.getElementById("intro");
  const slot = intro.querySelector("[data-trailer-frame]");
  const play = slot.querySelector("[data-trailer-play]");
  let frame = null;

  play.hidden = false;
  play.addEventListener("click", () => {
    if (frame) return;
    frame = document.createElement("iframe");
    frame.title = "8:00 AM – Still Morning 預告片";
    frame.src = "https://www.youtube-nocookie.com/embed/" + play.dataset.videoId + "?autoplay=1";
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.allow = "autoplay; encrypted-media; picture-in-picture";
    frame.allowFullscreen = true;
    slot.append(frame);
    play.hidden = true;
    frame.focus({preventScroll:true});
  });

  const observer = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting || !frame) return;
    frame.remove();
    frame = null;
    play.hidden = false;
  });
  observer.observe(slot);
})();
