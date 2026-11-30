// ===== Находим элементы на странице =====
const sky = document.getElementById("sky");
const background = document.getElementById("background");
const world = document.getElementById("world");
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");   // "меньше анимаций" в системе

// ===== Маленький помощник: создать SVG-фигуру с настройками и добавить в родителя =====
function make(tag, attrs, parent) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  parent.appendChild(el);
  return el;
}

// ===== Фон: туманности, звёздочки и падающие звёзды =====
function drawBackground() {
  for (let i = 0; i < 220; i++) {
    // мерцает только каждая четвёртая: так телефону и ноутбуку легче
    const blinks = i % 4 === 0;
    const dot = make("circle", {
      cx: Math.random() * 100 + "%",
      cy: Math.random() * 100 + "%",
      r: Math.random() * 1.3 + 0.3,
      class: blinks ? "dust blink" : "dust",
    }, background);
    if (blinks) dot.style.animationDelay = -Math.random() * 5 + "s";
  }
}

function shootingStar() {
  if (document.hidden || calm.matches) return;
  const star = document.createElement("div");
  star.className = "shooting";
  star.style.left = Math.random() * 80 + "vw";
  star.style.top = Math.random() * 40 + "vh";
  document.body.append(star);
  setTimeout(() => star.remove(), 1300);
}
setInterval(shootingStar, 6000);

// ===== Рисуем дерево =====
const FIRST_SLOT = 190;    // расстояние от центра до первого навыка
const SLOT_STEP = 92;      // расстояние между соседними навыками
const LABELS_FROM = 0.65;  // с какого приближения показывать названия навыков

// Переводим "угол + расстояние от центра + сдвиг вбок" в обычные координаты x, y
function pointAt(angle, distance, side = 0) {
  return {
    x: Math.cos(angle) * distance - Math.sin(angle) * side,
    y: Math.sin(angle) * distance + Math.cos(angle) * side,
  };
}

// Делим круг на равные части. -π/2 значит "начать сверху"
const branchAngle = index => -Math.PI / 2 + (index * 2 * Math.PI) / BRANCHES.length;
const zigzag = i => (i % 2 === 0 ? 22 : -22);
const skillPoint = (angle, i) => pointAt(angle, FIRST_SLOT + i * SLOT_STEP, zigzag(i));

// Название навыка рядом со звездой: у "горизонтальных" веток сверху/снизу,
// у "вертикальных" — слева/справа, чтобы подписи не наезжали друг на друга
function drawSkillLabel(skill, point, angle, shift, group) {
  const side = { x: -Math.sin(angle) * shift, y: Math.cos(angle) * shift };
  const horizontal = Math.abs(Math.cos(angle)) > Math.abs(Math.sin(angle));
  const attrs = horizontal
    ? { x: point.x, y: point.y + (side.y < 0 ? -20 : 31), "text-anchor": "middle" }
    : { x: point.x + (side.x < 0 ? -19 : 19), y: point.y + 5, "text-anchor": side.x < 0 ? "end" : "start" };
  make("text", { ...attrs, class: "skill-label" }, group).textContent = skill.name;
}

// Мягкое свечение цвета color (дешевле для телефона, чем фильтры)
function glowGradient(defs, id, color) {
  const gradient = make("radialGradient", { id }, defs);
  make("stop", { offset: "0%", "stop-color": color, "stop-opacity": 0.75 }, gradient);
  make("stop", { offset: "100%", "stop-color": color, "stop-opacity": 0 }, gradient);
  return `url(#${id})`;
}

function drawTree() {
  world.replaceChildren();               // стираем старый рисунок и рисуем заново
  const defs = make("defs", {}, world);

  BRANCHES.forEach((branch, index) => {
    const angle = branchAngle(index);
    // data-branch нужен, чтобы по нажатию понять, какую ветку открыть
    const group = make("g", { "data-branch": branch.id, class: "branch" }, world);
    group.style.setProperty("--color", branch.color);

    const skills = skillsOf(branch.id);
    const points = skills.map((_, i) => skillPoint(angle, i));
    const end = pointAt(angle, FIRST_SLOT + skills.length * SLOT_STEP);
    const toText = list => list.map(p => `${p.x},${p.y}`).join(" ");

    // Тусклая линия через всю ветку
    make("polyline", { points: toText([{ x: 0, y: 0 }, ...points, end]), class: "branch-line" }, group);

    // Яркая линия поверх — созвездие из открытых навыков (широкая бледная + узкая яркая = свечение)
    const opened = doneCount(branch.id);
    if (opened) {
      const lit = toText([{ x: 0, y: 0 }, ...points.slice(0, opened)]);
      make("polyline", { points: lit, class: "lit-glow" }, group);
      make("polyline", { points: lit, class: "lit-line" }, group);
    }

    const glow = glowGradient(defs, "glow-" + branch.id, branch.color);

    // Звёзды-навыки
    skills.forEach((skill, i) => {
      const p = points[i];
      const status = skill.done ? "done" : i === opened ? "next" : "locked";
      const star = make("g", { class: "skill " + status, "data-skill": skill.id }, group);
      make("title", {}, star).textContent = skill.name;                 // подсказка при наведении
      make("circle", { cx: p.x, cy: p.y, r: 28, class: "hit" }, star);  // невидимая зона для пальца
      if (status !== "locked") make("circle", { cx: p.x, cy: p.y, r: 28, fill: glow, class: "halo" }, star);
      make("circle", { cx: p.x, cy: p.y, r: skill.done ? 14 : 10, class: "dot" }, star);
      if (skill.done) {
        make("path", { d: `M ${p.x - 6} ${p.y} l 4 5 l 8 -10`, class: "check" }, star);
      }
      drawSkillLabel(skill, p, angle, zigzag(i), star);
    });

    // Большая звезда на конце, название и уровень ветки
    make("circle", { cx: end.x, cy: end.y, r: 48, fill: glow }, group);
    make("circle", { cx: end.x, cy: end.y, r: 18, class: "branch-star" }, group);
    // В верхней половине подпись над звездой, в нижней — под ней
    const upper = end.y < 0;
    const label = make("text", { y: end.y + (upper ? -34 : 24), class: "branch-label" }, group);
    make("tspan", { x: end.x, dy: upper ? "-1.1em" : "1em" }, label).textContent = branch.title;
    make("tspan", { x: end.x, dy: "1.3em", class: "branch-level" }, label).textContent =
      `ур. ${branchLevel(branch.id)} · ${opened}/${skills.length}`;
  });

  // Центр рисуем последним, чтобы он лежал поверх линий
  make("circle", { r: 120, fill: glowGradient(defs, "glow-me", "#ffd966"), class: "me-glow" }, world);
  make("circle", { r: 34, class: "me-star" }, world);
  make("text", { x: 0, y: 80, class: "me-label" }, world).textContent = MY_NAME;
}

// ===== Камера =====
// view — где камера сейчас, target — куда она плавно летит
const view = { x: 0, y: 0, scale: 1 };
const target = { x: 0, y: 0, scale: 1 };
const speed = { x: 0, y: 0 };      // скорость для инерции после перетаскивания
const MIN_SCALE = 0.12;
const MAX_SCALE = 4;
let userMoved = false;
let frame = null;                  // идёт ли сейчас анимация камеры

function applyView() {
  world.setAttribute("transform", `translate(${view.x} ${view.y}) scale(${view.scale})`);
  // Названия навыков видны только вблизи, иначе получается каша из букв
  sky.classList.toggle("near", view.scale >= LABELS_FROM);
  // Издалека названия веток делаем крупнее, чтобы читались на телефоне
  sky.style.setProperty("--branch-font", Math.round(Math.min(62, Math.max(30, 11 / view.scale))) + "px");
}

// Каждый кадр подвигаем камеру чуть ближе к цели
function animate(last) {
  frame = requestAnimationFrame(now => {
    const dt = Math.min(0.05, (now - last) / 1000);
    // инерция: карта ещё немного скользит и тормозит
    if (!fingers.size && (speed.x || speed.y)) {
      target.x += speed.x * dt;
      target.y += speed.y * dt;
      const friction = Math.exp(-5 * dt);
      speed.x *= friction;
      speed.y *= friction;
      if (Math.hypot(speed.x, speed.y) < 15) speed.x = speed.y = 0;
    }
    const k = calm.matches ? 1 : 1 - Math.exp(-14 * dt);
    for (const key of ["x", "y", "scale"]) view[key] += (target[key] - view[key]) * k;
    const arrived = !speed.x && !speed.y && Math.abs(target.x - view.x) < 0.3
      && Math.abs(target.y - view.y) < 0.3 && Math.abs(target.scale - view.scale) < 0.001;
    if (arrived) Object.assign(view, target);
    applyView();
    if (arrived) frame = null; else animate(now);
  });
}

// Лететь к target (плавно) или прыгнуть сразу
function go(smooth = true) {
  if (!smooth) {
    Object.assign(view, target);
    applyView();
  } else if (!frame) {
    animate(performance.now());
  }
}

// Показать всё дерево по центру экрана
function resetView(smooth = true) {
  const width = sky.clientWidth;
  const height = sky.clientHeight;
  // Самая длинная ветка решает, насколько большое дерево (+ место под подписи)
  const longest = Math.max(...BRANCHES.map(b => skillsOf(b.id).length));
  const radius = FIRST_SLOT + longest * SLOT_STEP;
  target.scale = Math.min(width / (radius * 2 + 260), height / (radius * 2 + 200));
  target.x = width / 2;
  target.y = height / 2;
  speed.x = speed.y = 0;
  userMoved = false;
  go(smooth);
}

// Подлететь к следующему навыку ветки (в свободную от панели часть экрана)
function focusBranch(id) {
  const index = BRANCHES.findIndex(b => b.id === id);
  if (index < 0) return;
  const count = skillsOf(id).length;
  const i = Math.min(doneCount(id), Math.max(0, count - 1));
  const p = count ? skillPoint(branchAngle(index), i) : pointAt(branchAngle(index), FIRST_SLOT);
  const phone = window.innerWidth <= 700;
  const freeWidth = phone ? sky.clientWidth : sky.clientWidth - 360;
  const freeHeight = phone ? sky.clientHeight * 0.42 : sky.clientHeight;
  target.scale = 0.8;
  target.x = freeWidth / 2 - p.x * target.scale;
  target.y = freeHeight / 2 - p.y * target.scale;
  speed.x = speed.y = 0;
  userMoved = true;
  go();
}

// Увеличить/уменьшить так, чтобы точка (px, py) на экране осталась на месте
function zoomAt(px, py, factor, smooth = true) {
  const newScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, target.scale * factor));
  const real = newScale / target.scale;     // во сколько раз получилось на самом деле
  target.x = px - (px - target.x) * real;
  target.y = py - (py - target.y) * real;
  target.scale = newScale;
  userMoved = true;
  go(smooth);
}

// ===== Колесо мыши — зум в то место, где курсор =====
sky.addEventListener("wheel", event => {
  event.preventDefault();
  speed.x = speed.y = 0;
  zoomAt(event.clientX, event.clientY, Math.exp(-event.deltaY * 0.0015));
}, { passive: false });

// ===== Перетаскивание мышью и пальцами =====
const fingers = new Map();   // все пальцы (или мышь), которые сейчас нажаты
let tap = null;              // это пока ещё "нажатие" или уже перетаскивание?
let lastMove = 0;

sky.addEventListener("pointerdown", event => {
  if (event.button !== 0) return;         // только левая кнопка или палец
  // Взяли карту рукой — останавливаем полёт там, где он есть
  Object.assign(target, view);
  speed.x = speed.y = 0;
  // Запоминаем, где и по чему нажали. Второй палец отменяет нажатие
  tap = fingers.size === 0
    ? { x: event.clientX, y: event.clientY,
        branch: event.target.closest("[data-branch]")?.dataset.branch,
        skill: event.target.closest("[data-skill]")?.dataset.skill }
    : null;
  sky.setPointerCapture(event.pointerId);
  fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  lastMove = performance.now();
  sky.classList.add("dragging");
});

sky.addEventListener("pointermove", event => {
  const old = fingers.get(event.pointerId);
  if (!old) return;                       // кнопка не нажата — ничего не делаем
  const now = { x: event.clientX, y: event.clientY };
  // Сдвинулись дальше 8 пикселей — это уже не нажатие
  if (tap && Math.hypot(now.x - tap.x, now.y - tap.y) > 8) tap = null;

  if (fingers.size === 1) {
    // Один палец или мышь: двигаем карту и запоминаем скорость
    const dx = now.x - old.x;
    const dy = now.y - old.y;
    const seconds = Math.max(0.008, (performance.now() - lastMove) / 1000);
    speed.x = dx / seconds;
    speed.y = dy / seconds;
    target.x += dx;
    target.y += dy;
    userMoved = true;
    go(false);
  } else if (fingers.size === 2) {
    // Два пальца: "щипок" — зум плюс сдвиг
    const other = [...fingers.entries()].find(([id]) => id !== event.pointerId)[1];
    const oldGap = Math.hypot(old.x - other.x, old.y - other.y);
    const newGap = Math.hypot(now.x - other.x, now.y - other.y);
    speed.x = speed.y = 0;
    target.x += (now.x - old.x) / 2;
    target.y += (now.y - old.y) / 2;
    if (oldGap > 0) zoomAt((now.x + other.x) / 2, (now.y + other.y) / 2, newGap / oldGap, false);
  }
  lastMove = performance.now();
  fingers.set(event.pointerId, now);
});

// Палец убрали (или система отменила жест)
function release(event) {
  fingers.delete(event.pointerId);
  if (fingers.size > 0) return;
  sky.classList.remove("dragging");
  // Если перед отпусканием палец стоял на месте — инерции нет
  if (performance.now() - lastMove > 80 || calm.matches) speed.x = speed.y = 0;
  if (speed.x || speed.y) go();
}
sky.addEventListener("pointerup", event => {
  release(event);
  // Короткое нажатие: по ветке — открыть панель, по пустому небу — закрыть
  if (tap) tap.branch ? tapBranch(tap.branch, tap.skill) : closePanel();
  tap = null;
});
sky.addEventListener("pointercancel", event => { tap = null; release(event); });

// ===== Кнопки в углу =====
const zoomCenter = factor => zoomAt(sky.clientWidth / 2, sky.clientHeight / 2, factor);
document.getElementById("zoom-in").addEventListener("click", () => zoomCenter(1.4));
document.getElementById("zoom-out").addEventListener("click", () => zoomCenter(1 / 1.4));
document.getElementById("reset").addEventListener("click", () => resetView());

// Повернули телефон или изменили окно — заново вписываем дерево (если сам не двигал)
window.addEventListener("resize", () => { if (!userMoved) resetView(false); });

// ===== Старт =====
drawBackground();
drawTree();
resetView(false);
