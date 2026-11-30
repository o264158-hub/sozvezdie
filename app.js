// ===== Находим элементы на странице =====
const sky = document.getElementById("sky");
const background = document.getElementById("background");
const world = document.getElementById("world");

// ===== Маленький помощник: создать SVG-фигуру с настройками и добавить в родителя =====
function make(tag, attrs, parent) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  parent.appendChild(el);
  return el;
}

// ===== Фон: 220 далёких звёздочек в случайных местах =====
function drawBackground() {
  for (let i = 0; i < 220; i++) {
    const dot = make("circle", {
      cx: Math.random() * 100 + "%",
      cy: Math.random() * 100 + "%",
      r: Math.random() * 1.3 + 0.3,
      class: "dust",
    }, background);
    // у каждой своя задержка, чтобы мерцали не хором
    dot.style.animationDelay = -Math.random() * 5 + "s";
  }
}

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

// Название навыка рядом со звездой: у "горизонтальных" веток сверху/снизу,
// у "вертикальных" — слева/справа, чтобы подписи не наезжали друг на друга
function drawSkillLabel(skill, point, angle, zigzag, group) {
  const side = { x: -Math.sin(angle) * zigzag, y: Math.cos(angle) * zigzag };
  const horizontal = Math.abs(Math.cos(angle)) > Math.abs(Math.sin(angle));
  const attrs = horizontal
    ? { x: point.x, y: point.y + (side.y < 0 ? -20 : 31), "text-anchor": "middle" }
    : { x: point.x + (side.x < 0 ? -19 : 19), y: point.y + 5, "text-anchor": side.x < 0 ? "end" : "start" };
  make("text", { ...attrs, class: "skill-label" }, group).textContent = skill.name;
}

function drawTree() {
  world.replaceChildren();               // стираем старый рисунок и рисуем заново
  BRANCHES.forEach((branch, index) => {
    // Делим круг (2π) на равные части. -π/2 значит "начать сверху"
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / BRANCHES.length;

    // data-branch нужен, чтобы по нажатию понять, какую ветку открыть
    const group = make("g", { "data-branch": branch.id, class: "branch" }, world);
    group.style.setProperty("--color", branch.color);

    // Точки навыков: чуть-чуть влево-вправо, чтобы было похоже на созвездие
    const skills = state.skills[branch.id];
    const zigzag = i => (i % 2 === 0 ? 22 : -22);
    const points = skills.map((_, i) => pointAt(angle, FIRST_SLOT + i * SLOT_STEP, zigzag(i)));
    const end = pointAt(angle, FIRST_SLOT + skills.length * SLOT_STEP);

    // Тусклая линия через всю ветку
    const toText = list => list.map(p => `${p.x},${p.y}`).join(" ");
    make("polyline", { points: toText([{ x: 0, y: 0 }, ...points, end]), class: "branch-line" }, group);

    // Яркая линия поверх — созвездие из открытых навыков
    const opened = doneCount(branch.id);
    if (opened) {
      make("polyline", { points: toText([{ x: 0, y: 0 }, ...points.slice(0, opened)]), class: "lit-line" }, group);
    }

    // Звёзды-навыки
    skills.forEach((skill, i) => {
      const p = points[i];
      const status = skill.done ? "done" : i === opened ? "next" : "locked";
      const star = make("g", { class: "skill " + status, "data-skill": skill.id }, group);
      make("title", {}, star).textContent = skill.name;                 // подсказка при наведении
      make("circle", { cx: p.x, cy: p.y, r: 24, class: "hit" }, star);  // невидимая зона, чтобы легче попасть пальцем
      make("circle", { cx: p.x, cy: p.y, r: skill.done ? 14 : 10, class: "dot" }, star);
      if (skill.done) {
        make("path", { d: `M ${p.x - 6} ${p.y} l 4 5 l 8 -10`, class: "check" }, star);
      }
      drawSkillLabel(skill, p, angle, zigzag(i), star);
    });

    // Большая звезда, название ветки и уровень
    make("circle", { cx: end.x, cy: end.y, r: 18, class: "branch-star" }, group);
    // В верхней половине подпись над звездой, в нижней — под ней
    const labelY = end.y < 0 ? end.y - 62 : end.y + 56;
    make("text", { x: end.x, y: labelY, class: "branch-label" }, group).textContent = branch.title;
    make("text", { x: end.x, y: labelY + 28, class: "branch-level" }, group).textContent =
      `ур. ${branchLevel(branch.id)} · ${opened}/${skills.length}`;
  });

  // Центр рисуем последним, чтобы он лежал поверх линий
  const glow = make("radialGradient", { id: "glow" }, make("defs", {}, world));
  make("stop", { offset: "0%", "stop-color": "#ffd966", "stop-opacity": 0.7 }, glow);
  make("stop", { offset: "100%", "stop-color": "#ffd966", "stop-opacity": 0 }, glow);
  make("circle", { r: 100, fill: "url(#glow)", class: "me-glow" }, world);
  make("circle", { r: 34, class: "me-star" }, world);
  make("text", { x: 0, y: 80, class: "me-label" }, world).textContent = MY_NAME;
}

// ===== Камера: где мы сейчас и насколько приблизили =====
const view = { x: 0, y: 0, scale: 1 };
const MIN_SCALE = 0.15;
const MAX_SCALE = 4;
let userMoved = false;     // трогал ли пользователь карту сам

// Применяем положение камеры к "миру"
function applyView() {
  world.setAttribute("transform", `translate(${view.x} ${view.y}) scale(${view.scale})`);
  // Названия навыков видны только вблизи, иначе получается каша из букв
  sky.classList.toggle("near", view.scale >= LABELS_FROM);
}

// Показать всё дерево по центру экрана
function resetView() {
  const width = sky.clientWidth;
  const height = sky.clientHeight;
  // Самая длинная ветка решает, насколько большое дерево (+ место под подписи)
  const longest = Math.max(...BRANCHES.map(b => state.skills[b.id].length));
  const radius = FIRST_SLOT + longest * SLOT_STEP;
  view.scale = Math.min(width / (radius * 2 + 260), height / (radius * 2 + 200));
  view.x = width / 2;
  view.y = height / 2;
  userMoved = false;
  applyView();
}

// Увеличить/уменьшить так, чтобы точка (px, py) на экране осталась на месте
function zoomAt(px, py, factor) {
  const newScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * factor));
  const real = newScale / view.scale;     // во сколько раз получилось на самом деле
  view.x = px - (px - view.x) * real;
  view.y = py - (py - view.y) * real;
  view.scale = newScale;
  userMoved = true;
  applyView();
}

// ===== Колесо мыши — зум в то место, где курсор =====
sky.addEventListener("wheel", event => {
  event.preventDefault();
  zoomAt(event.clientX, event.clientY, Math.exp(-event.deltaY * 0.0015));
}, { passive: false });

// ===== Перетаскивание мышью и пальцами =====
const fingers = new Map();   // все пальцы (или мышь), которые сейчас нажаты
let tap = null;              // это пока ещё "нажатие" или уже перетаскивание?

sky.addEventListener("pointerdown", event => {
  if (event.button !== 0) return;         // только левая кнопка или палец
  // Запоминаем, где и по какой ветке нажали. Второй палец отменяет нажатие
  tap = fingers.size === 0
    ? { x: event.clientX, y: event.clientY, branch: event.target.closest("[data-branch]")?.dataset.branch }
    : null;
  sky.setPointerCapture(event.pointerId);
  fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  sky.classList.add("dragging");
});

sky.addEventListener("pointermove", event => {
  const old = fingers.get(event.pointerId);
  if (!old) return;                       // кнопка не нажата — ничего не делаем
  const now = { x: event.clientX, y: event.clientY };
  // Сдвинулись дальше 8 пикселей — это уже не нажатие
  if (tap && Math.hypot(now.x - tap.x, now.y - tap.y) > 8) tap = null;

  if (fingers.size === 1) {
    // Один палец или мышь: двигаем карту
    view.x += now.x - old.x;
    view.y += now.y - old.y;
    userMoved = true;
    applyView();
  } else if (fingers.size === 2) {
    // Два пальца: "щипок" — зум плюс сдвиг
    const other = [...fingers.entries()].find(([id]) => id !== event.pointerId)[1];
    const oldGap = Math.hypot(old.x - other.x, old.y - other.y);
    const newGap = Math.hypot(now.x - other.x, now.y - other.y);
    view.x += (now.x - old.x) / 2;
    view.y += (now.y - old.y) / 2;
    if (oldGap > 0) zoomAt((now.x + other.x) / 2, (now.y + other.y) / 2, newGap / oldGap);
  }
  fingers.set(event.pointerId, now);
});

// Палец убрали (или система отменила жест)
function release(event) {
  fingers.delete(event.pointerId);
  if (fingers.size === 0) sky.classList.remove("dragging");
}
sky.addEventListener("pointerup", event => {
  release(event);
  // Короткое нажатие: по ветке — открыть панель, по пустому небу — закрыть
  if (tap) tap.branch ? openPanel(tap.branch) : closePanel();
  tap = null;
});
sky.addEventListener("pointercancel", event => { tap = null; release(event); });

// ===== Кнопки в углу =====
const zoomCenter = factor => zoomAt(sky.clientWidth / 2, sky.clientHeight / 2, factor);
document.getElementById("zoom-in").addEventListener("click", () => zoomCenter(1.3));
document.getElementById("zoom-out").addEventListener("click", () => zoomCenter(1 / 1.3));
document.getElementById("reset").addEventListener("click", resetView);

// Повернули телефон или изменили окно — заново вписываем дерево (если сам не двигал)
window.addEventListener("resize", () => { if (!userMoved) resetView(); });

// ===== Старт =====
drawBackground();
drawTree();
resetView();
