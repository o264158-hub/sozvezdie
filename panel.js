// ===== Панель: ветка, профиль и достижения =====

const panel = document.getElementById("panel");
let openBranch = null;     // что открыто: id ветки, "profile", "achievements" или null
let editing = false;       // включён ли режим редактирования

// Помощник: создать HTML-элемент. Текст кладём через textContent —
// так название навыка никогда не превратится в код на странице
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function openPanel(id) {
  if (openBranch !== id) { editing = false; panel.scrollTop = 0; }
  openBranch = id;
  renderPanel();
  panel.hidden = false;
}

function closePanel() {
  openBranch = null;
  panel.hidden = true;
}

// Нажали на ветку на карте
function tapBranch(branchId, skillId) {
  // Повторное нажатие на следующую звезду открытой ветки сразу открывает навык
  const next = skillsOf(branchId)[doneCount(branchId)];
  if (openBranch === branchId && !editing && next && next.id === skillId) {
    openNext(branchId);
    return;
  }
  openPanel(branchId);
  focusBranch(branchId);
}

// После любого изменения перерисовываем всё и проверяем, есть ли повод для праздника
function refresh() {
  drawTree();
  renderHud();
  renderPanel();
  celebrate();
}

// Поставить или снять галочку (со вспышкой и звуком при открытии)
function flip(branchId, index) {
  const skill = skillsOf(branchId)[index];
  toggleSkill(branchId, index);
  refresh();
  if (skill.done) { flashStar(skill.id); soundStar(); }
}

function openNext(branchId) {
  const index = doneCount(branchId);
  if (!skillsOf(branchId)[index]) return;
  flip(branchId, index);
  focusBranch(branchId);       // камера переезжает к следующей звезде
}

// ===== Общие кусочки =====
const header = (title, ...extra) => el("div", { className: "panel-header" },
  el("h2", { textContent: title }),
  el("div", { className: "header-buttons" }, ...extra,
    el("button", { className: "icon", textContent: "✕", title: "Закрыть", onclick: closePanel })),
);

function progressBar(part, color) {
  const fill = el("div", { className: "bar-fill" });
  fill.style.width = part * 100 + "%";
  if (color) fill.style.background = color;
  return el("div", { className: "bar" }, fill);
}

const muted = text => el("p", { className: "muted", textContent: text });
const iconButton = (text, title, onclick, disabled = false) =>
  el("button", { className: "icon", textContent: text, title, onclick, disabled });

function show(...parts) {
  const scroll = panel.scrollTop;                 // запоминаем прокрутку
  panel.replaceChildren(...parts);
  panel.scrollTop = scroll;
}

// ===== Счётчик персонажа в углу =====
function renderHud() {
  const hud = document.getElementById("hud");
  const inLevel = totalXp() % XP_PER_PLAYER_LEVEL;
  hud.replaceChildren(
    el("strong", { textContent: `${MY_NAME} · ур. ${playerLevel()}` }),
    progressBar(inLevel / XP_PER_PLAYER_LEVEL, "#ffd966"),
    el("span", { textContent: `за 7 дней: +${weekXp()}` }),
  );
}

// ===== Профиль персонажа и новые ветки =====
function renderProfile() {
  panel.style.setProperty("--color", "#ffd966");
  const opened = BRANCHES.reduce((sum, b) => sum + doneCount(b.id), 0);
  const inLevel = totalXp() % XP_PER_PLAYER_LEVEL;

  const branches = el("ul", { className: "branch-list" }, ...BRANCHES.map(b => {
    const button = el("button", { onclick: () => { openPanel(b.id); focusBranch(b.id); } },
      el("span", { textContent: b.title }),
      el("span", { className: "muted", textContent: `ур. ${branchLevel(b.id)} · ${doneCount(b.id)}/${skillsOf(b.id).length}` }),
    );
    button.style.borderLeft = `4px solid ${b.color}`;
    return el("li", {}, button);
  }));

  // Форма новой ветки
  const name = el("input", { placeholder: "Название новой ветки", maxLength: 22, required: true });
  const color = el("input", { type: "color", value: "#c0ff5c", title: "Цвет ветки" });
  const form = el("form", { className: "row" }, name, color, el("button", { textContent: "＋" }));
  form.onsubmit = event => {
    event.preventDefault();
    if (!name.value.trim()) return;
    const branch = addBranch(name.value.trim(), color.value);
    if (!branch) { alert(`Больше ${MAX_BRANCHES} веток не помещается.`); return; }
    refresh();
    openPanel(branch.id);
    editing = true;          // сразу предлагаем добавить навыки
    renderPanel();
    focusBranch(branch.id);
  };

  show(
    header(MY_NAME),
    progressBar(inLevel / XP_PER_PLAYER_LEVEL),
    muted(`Уровень ${playerLevel()} · ${inLevel}/${XP_PER_PLAYER_LEVEL} до следующего`),
    muted(`Всего ${totalXp()} опыта · за 7 дней +${weekXp()} · звёзд открыто ${opened} · лучшая серия ${bestStreak()} дн.`),
    el("h3", { textContent: "Ветки" }), branches,
    el("h3", { textContent: "Новая ветка" }), form,
    accountBlock(),         // вход и синхронизация (sync.js)
    backupBlock(),
  );
}

// ===== Список достижений =====
function renderAchievements() {
  panel.style.setProperty("--color", "#ffd966");
  const earned = state.achievements || {};
  const count = ACHIEVEMENTS.filter(a => earned[a.id]).length;
  const list = el("ul", { className: "achievements" }, ...ACHIEVEMENTS.map(a => {
    const got = earned[a.id];
    const secret = a.hidden && !got;      // скрытое и ещё не получено
    return el("li", { className: got ? "got" : "" },
      el("span", { className: "badge", textContent: secret ? "❔" : a.icon }),
      el("div", {},
        el("strong", { textContent: secret ? "???" : a.title }),
        el("div", { className: "muted", textContent: secret ? "Секретное достижение" : a.text
          + (got ? ` · ${new Date(got).toLocaleDateString("ru-RU")}` : "") }),
      ));
  }));
  show(header("Достижения"), muted(`Получено ${count} из ${ACHIEVEMENTS.length}`),
    progressBar(count / ACHIEVEMENTS.length), list);
}

// ===== Панель ветки =====
function renderPanel() {
  if (openBranch === "achievements") return renderAchievements();
  if (openBranch === "profile") return renderProfile();
  const branch = BRANCHES.find(b => b.id === openBranch);
  if (!branch) return;
  panel.style.setProperty("--color", branch.color);

  const skills = skillsOf(branch.id);
  const inLevel = branchXp(branch.id) % XP_PER_LEVEL;

  // Стрелки: перейти к соседней ветке без возврата на карту
  const neighbour = step => () => {
    const index = BRANCHES.indexOf(branch);
    const other = BRANCHES[(index + step + BRANCHES.length) % BRANCHES.length];
    openPanel(other.id);
    focusBranch(other.id);
  };
  const parts = [
    header(branch.title, iconButton("‹", "Предыдущая ветка", neighbour(-1)), iconButton("›", "Следующая ветка", neighbour(1))),
    progressBar(inLevel / XP_PER_LEVEL),
    muted(`Уровень ${branchLevel(branch.id)} · ${inLevel}/${XP_PER_LEVEL} до следующего · всего ${branchXp(branch.id)} опыта`),
  ];

  // Большая кнопка: открыть следующий навык одним нажатием
  const next = skills[doneCount(branch.id)];
  if (!editing && next) {
    parts.push(el("button", { className: "wide primary", textContent: `✓ Открыть: ${next.name}`,
      onclick: () => openNext(branch.id) }));
  }

  // --- Список навыков ---
  const list = el("ol", { className: "skills" });
  skills.forEach((skill, index) => {
    if (editing) {
      const input = el("input", { value: skill.name, maxLength: 40 });
      input.onchange = () => {
        const name = input.value.trim();
        if (name) renameSkill(branch.id, index, name);
        drawTree();
        input.value = skill.name;
      };
      const move = step => () => { moveSkill(branch.id, index, step); refresh(); };
      const remove = () => {
        if (!confirm(`Удалить навык «${skill.name}»?` + (skill.done ? " Опыт за него тоже пропадёт." : ""))) return;
        deleteSkill(branch.id, index);
        refresh();
      };
      list.append(el("li", {}, input,
        iconButton("↑", "Выше", move(-1), !canMove(branch.id, index, -1)),
        iconButton("↓", "Ниже", move(1), !canMove(branch.id, index, 1)),
        iconButton("🗑", "Удалить навык", remove)));
    } else {
      const box = el("input", { type: "checkbox", checked: skill.done, disabled: !canToggle(branch.id, index) });
      box.onchange = () => flip(branch.id, index);
      const locked = !skill.done && box.disabled;
      list.append(el("li", { className: skill.done ? "done" : locked ? "locked" : "next" },
        el("label", {}, box, el("span", { textContent: skill.name }))));
    }
  });
  parts.push(list);

  // --- Редактирование: навыки и сама ветка ---
  if (editing) {
    const input = el("input", { placeholder: "Новый навык", maxLength: 40, required: true });
    const form = el("form", { className: "row" }, input, el("button", { textContent: "Добавить" }));
    form.onsubmit = event => {
      event.preventDefault();
      if (!input.value.trim()) return;
      addSkill(branch.id, input.value.trim());
      refresh();
      panel.querySelector("form input").focus();     // можно сразу писать следующий
    };

    const title = el("input", { value: branch.title, maxLength: 22 });
    title.onchange = () => { if (title.value.trim()) editBranch(branch.id, { title: title.value.trim() }); refresh(); };
    const color = el("input", { type: "color", value: branch.color, title: "Цвет ветки" });
    color.onchange = () => { editBranch(branch.id, { color: color.value }); refresh(); };
    const removeBranch = el("button", { className: "wide", textContent: "🗑 Удалить ветку", disabled: BRANCHES.length <= 1 });
    removeBranch.onclick = () => {
      if (!confirm(`Удалить ветку «${branch.title}» вместе с навыками и опытом? Вернуть будет нельзя.`)) return;
      deleteBranch(branch.id);
      closePanel();
      drawTree();
      renderHud();
      resetView();
    };
    parts.push(form, el("h3", { textContent: "Сама ветка" }), el("div", { className: "row" }, title, color), removeBranch);
  }
  parts.push(el("button", { className: "wide",
    textContent: editing ? "✓ Готово" : "✎ Редактировать",
    onclick: () => { editing = !editing; renderPanel(); } }));

  // --- Кнопки "+опыт" с короткой подписью ---
  const note = el("input", { placeholder: "За что? (например: сделал лабу)", maxLength: 60 });
  const buttons = XP_BUTTONS.map(amount => el("button", { textContent: `+${amount}`,
    onclick: () => { addEvent(branch.id, amount, note.value.trim() || "Без подписи"); refresh(); soundStar(); } }));
  parts.push(el("h3", { textContent: "Добавить опыт" }), note, el("div", { className: "row" }, ...buttons));

  // --- Журнал: последние 5 ручных записей, можно отменить ошибочную ---
  const recent = state.events.filter(e => e.branch === branch.id && !e.skillId).slice(-5).reverse();
  if (recent.length) {
    parts.push(el("h3", { textContent: "Последний опыт" }));
    parts.push(el("ul", { className: "log" }, ...recent.map(e => el("li", {},
      el("span", { textContent: `+${e.xp} · ${e.label} · ${new Date(e.time).toLocaleDateString("ru-RU")}` }),
      iconButton("↶", "Отменить запись", () => { removeEvent(e.id); refresh(); }),
    ))));
  }

  show(...parts);
}

// Клавиша Esc закрывает панель
window.addEventListener("keydown", event => { if (event.key === "Escape") closePanel(); });

// Кнопки 🏆, звука и счётчик персонажа
const switchPanel = id => () => openBranch === id ? closePanel() : openPanel(id);
document.getElementById("trophies").onclick = switchPanel("achievements");
document.getElementById("hud").onclick = switchPanel("profile");
document.getElementById("sound").onclick = toggleSound;
showSoundButton();
renderHud();

// При запуске молча записываем уже заслуженное, чтобы не салютовать за старое
updateAchievements();
