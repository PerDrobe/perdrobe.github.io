const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const wrap = (value, length) => ((value % length) + length) % length;

function enhanceDocuments(root) {
  const list = root.querySelector(".docs__list");
  const controls = root.querySelector(".docs__controls");
  const status = root.querySelector(".docs__status");
  const documents = Array.from(list.children, (item) => ({
    item,
    link: item.querySelector(".docs__card"),
    title: item.querySelector(".docs__title").textContent,
  }));
  const count = documents.length;

  for (const image of list.querySelectorAll(".docs__preview img")) {
    const showFileIcon = () => { image.hidden = true; };
    image.addEventListener("error", showFileIcon, { once: true });
    if (image.complete && !image.naturalWidth) showFileIcon();
  }
  if (count < 2) return;

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const compact = matchMedia("(max-width: 699px)");
  const angularStep = 2 * Math.PI / count;
  const name = document.createElement("span");
  name.className = "sr-only";
  let turn = 0;
  let target = 0;
  let animation = 0;
  let stageWidth = 0;
  let cardWidth = 0;
  let orbitHeight = 0;
  let drag = null;
  let suppressClick = false;

  function paint() {
    const narrow = compact.matches;
    const backScale = narrow ? 0.54 : 0.68;
    for (const [index, { item }] of documents.entries()) {
      const angle = (index - turn) * angularStep;
      const cosine = Math.cos(angle);
      const depth = (1 + cosine) / 2;
      const scale = backScale + (1 - backScale) * (narrow ? depth ** 3 : depth);
      // Allow overlap inside the ring while keeping the outer edges on stage.
      const room = (stageWidth - scale * cardWidth) / 2 - 4;
      const radius = narrow ? room : room * (0.94 + 0.1 * cosine);
      const horizontal = Math.sin(angle) * radius;
      const vertical = (narrow ? depth ** 0.75 : depth) * orbitHeight;
      item.style.transform = `translate(${horizontal}px, ${vertical}px) scale(${scale})`;
      item.style.zIndex = String(Math.round(100 * depth));
    }
  }

  function commit(focusCard = false) {
    const current = wrap(target, count);
    for (const [index, { item, link }] of documents.entries()) {
      item.toggleAttribute("data-current", index === current);
      link.tabIndex = index === current ? 0 : -1;
    }
    name.textContent = ` ${documents[current].title}`;
    status.replaceChildren(`${current + 1} / ${count}`, name);
    if (focusCard) documents[current].link.focus({ preventScroll: true });
  }

  function settle(destination, { velocity = 0, instant = false, focusCard = false } = {}) {
    cancelAnimationFrame(animation);
    target = destination;
    if (instant || (turn === target && velocity === 0)) {
      turn = target;
      paint();
      commit(focusCard);
      return;
    }

    const start = performance.now();
    const displacement = turn - target;
    const damping = 18;
    const initialVelocity = clamp(velocity, -4, 4);
    function frame(now) {
      const elapsed = (now - start) / 1000;
      const remaining = (displacement + (initialVelocity + damping * displacement) * elapsed)
        * Math.exp(-damping * elapsed);
      turn = target + remaining;
      if (elapsed < 0.6 && Math.abs(remaining) > 0.001) {
        paint();
        animation = requestAnimationFrame(frame);
      } else {
        turn = target;
        paint();
        commit(focusCard);
      }
    }
    animation = requestAnimationFrame(frame);
  }

  function measure() {
    if (!root.hasAttribute("data-orbit")) return;
    stageWidth = list.clientWidth;
    cardWidth = documents[0].item.offsetWidth;
    orbitHeight = Math.round(compact.matches
      ? cardWidth * 0.96 * Math.max(1, Math.min(1.5, count / 5))
      : cardWidth * 0.25 * Math.min(1.5, count / 5));
    list.style.setProperty("--orbit-height", orbitHeight + "px");
    paint();
  }

  function updateMotion() {
    const enabled = !reducedMotion.matches && document.documentElement.dataset.motion !== "off";
    cancelAnimationFrame(animation);
    drag = null;
    suppressClick = false;
    root.removeAttribute("data-dragging");
    root.toggleAttribute("data-orbit", enabled);
    controls.hidden = !enabled;
    if (enabled) {
      root.setAttribute("role", "group");
      root.setAttribute("aria-labelledby", "documents-h");
      root.setAttribute("aria-roledescription", "carousel");
      turn = target;
      measure();
      commit();
    } else {
      list.style.removeProperty("--orbit-height");
      root.removeAttribute("role");
      root.removeAttribute("aria-labelledby");
      root.removeAttribute("aria-roledescription");
      for (const { item, link } of documents) {
        item.removeAttribute("style");
        item.removeAttribute("data-current");
        link.removeAttribute("tabindex");
      }
    }
  }

  controls.addEventListener("click", (event) => {
    const button = event.target.closest("[data-doc-step]");
    if (button && !drag?.active) settle(target + Number(button.dataset.docStep));
  });
  root.addEventListener("keydown", (event) => {
    if (!root.hasAttribute("data-orbit") || drag?.active || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    settle(target + step, { instant: true, focusCard: Boolean(event.target.closest(".docs__card")) });
  });

  list.addEventListener("pointerdown", (event) => {
    if (!root.hasAttribute("data-orbit") || !event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    drag = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      previousX: event.clientX, previousTime: event.timeStamp, velocity: 0, active: false,
    };
  });
  list.addEventListener("pointermove", (event) => {
    if (drag?.id !== event.pointerId) return;
    const distance = event.clientX - drag.x;
    if (!drag.active) {
      if (Math.abs(distance) < 7 || Math.abs(distance) <= Math.abs(event.clientY - drag.y)) return;
      cancelAnimationFrame(animation);
      drag.active = true;
      drag.start = turn;
      drag.stepWidth = Math.max(120, stageWidth * 0.27);
      suppressClick = true;
      list.setPointerCapture(event.pointerId);
      root.setAttribute("data-dragging", "");
    }
    const elapsed = Math.max(1, event.timeStamp - drag.previousTime);
    const speed = (drag.previousX - event.clientX) / (elapsed * drag.stepWidth);
    drag.velocity = (drag.velocity + speed) / 2;
    drag.previousX = event.clientX;
    drag.previousTime = event.timeStamp;
    turn = drag.start - distance / drag.stepWidth;
    paint();
  });

  function finishDrag(event, cancelled = false) {
    if (drag?.id !== event.pointerId) return;
    const gesture = drag;
    drag = null;
    if (!gesture.active) return;
    root.removeAttribute("data-dragging");
    const velocity = !cancelled && event.timeStamp - gesture.previousTime < 95 ? gesture.velocity : 0;
    const carry = clamp(velocity * 120, -0.75, 0.75);
    settle(Math.round(turn + carry), { velocity: velocity * 1000 });
  }

  list.addEventListener("pointerup", (event) => finishDrag(event));
  list.addEventListener("pointercancel", (event) => finishDrag(event, true));
  list.addEventListener("lostpointercapture", (event) => {
    if (event.target === list) finishDrag(event, true);
  });
  list.addEventListener("pointerleave", (event) => {
    if (!drag?.active && drag?.id === event.pointerId) drag = null;
  });
  list.addEventListener("dragstart", (event) => {
    if (root.hasAttribute("data-orbit")) event.preventDefault();
  });
  list.addEventListener("click", (event) => {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
  }, true);

  reducedMotion.addEventListener("change", updateMotion);
  compact.addEventListener("change", measure);
  new ResizeObserver(measure).observe(list);
  updateMotion();
}

document.querySelectorAll("[data-documents-carousel]").forEach(enhanceDocuments);
