// ===== Панель ветки: галочки, опыт, редактирование =====

const panel = document.getElementById("panel");
let openBranch = null;     // какая ветка сейчас открыта (id) или null
let editing = false;       // включён ли режим редактирования

// Помощник: создать HTML-элемент. Текст кладём через textContent —
// так название навыка никогда не превратится в код на странице
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function openPanel(branchId) {
  if (openBranch !== branchId) editing = false;
  openBranch = branchId;
  renderPanel();
  panel.hidden = false;
}

function closePanel() {
  openBranch = null;
  panel.hidden = true;
}

// После любого изменения перерисовываем и панель, и дерево
function refresh() {
  renderPanel();
  drawTree();
  celebrate();      // вдруг это новый уровень или достижение
}

// ===== Список достижений (открывается кнопкой 🏆) =====
function renderAchievements() {
  panel.style.setProperty("--color", "#ffd966");
  const earned = state.achievements || {};
  const header = el("div", { className: "panel-header" },
    el("h2", { textContent: "Достижения" }),
    el("button", { className: "icon", textContent: "✕", title: "Закрыть", onclick: closePanel }),
  );
  const count = ACHIEVEMENTS.filter(a => earned[a.id]).length;
  const info = el("p", { className: "muted", textContent: `Получено ${count} из ${ACHIEVEMENTS.length}` });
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
  panel.replaceChildren(header, info, list, backupBlock());
}

function renderPanel() {
  if (openBranch === "achievements") return renderAchievements();
  const branch = BRANCHES.find(b => b.id === openBranch);
  if (!branch) return;
  const scroll = panel.scrollTop;                 // запоминаем прокрутку
  panel.style.setProperty("--color", branch.color);

  const xp = branchXp(branch.id);
  const inLevel = xp % XP_PER_LEVEL;

  // --- Заголовок и полоска уровня ---
  const header = el("div", { className: "panel-header" },
    el("h2", { textContent: branch.title }),
    el("button", { className: "icon", textContent: "✕", title: "Закрыть", onclick: closePanel }),
  );
  const bar = el("div", { className: "bar" }, el("div", { className: "bar-fill" }));
  bar.firstChild.style.width = (inLevel / XP_PER_LEVEL) * 100 + "%";
  const info = el("p", { className: "muted",
    textContent: `Уровень ${branchLevel(branch.id)} · ${inLevel}/${XP_PER_LEVEL} до следующего · всего ${xp} опыта` });

  // --- Список навыков ---
  const list = el("ol", { className: "skills" });
  state.skills[branch.id].forEach((skill, index) => {
    if (editing) {
      const input = el("input", { value: skill.name, maxLength: 40 });
      input.onchange = () => {
        const name = input.value.trim();
        if (name) renameSkill(branch.id, index, name);
        drawTree();
        input.value = skill.name;
      };
      const remove = el("button", { className: "icon", textContent: "🗑", title: "Удалить навык" });
      remove.onclick = () => {
        if (!confirm(`Удалить навык «${skill.name}»?` + (skill.done ? " Опыт за него тоже пропадёт." : ""))) return;
        deleteSkill(branch.id, index);
        refresh();
      };
      list.append(el("li", {}, input, remove));
    } else {
      const box = el("input", { type: "checkbox", checked: skill.done, disabled: !canToggle(branch.id, index) });
      box.onchange = () => {
        toggleSkill(branch.id, index);
        refresh();
        if (skill.done) { flashStar(skill.id); soundStar(); }   // только при открытии
      };
      const locked = !skill.done && box.disabled;
      list.append(el("li", { className: skill.done ? "done" : locked ? "locked" : "next" },
        el("label", {}, box, el("span", { textContent: skill.name }))));
    }
  });

  // --- Добавить навык (только в режиме редактирования) и кнопка режима ---
  const parts = [header, bar, info, list];
  if (editing) {
    const input = el("input", { placeholder: "Новый навык", maxLength: 40, required: true });
    const form = el("form", { className: "row" }, input, el("button", { textContent: "Добавить" }));
    form.onsubmit = event => {
      event.preventDefault();
      if (!input.value.trim()) return;
      addSkill(branch.id, input.value.trim());
      refresh();
    };
    parts.push(form);
  }
  parts.push(el("button", { className: "wide",
    textContent: editing ? "✓ Готово" : "✎ Редактировать навыки",
    onclick: () => { editing = !editing; renderPanel(); } }));

  // --- Кнопки "+опыт" с короткой подписью ---
  const note = el("input", { placeholder: "За что? (например: сделал лабу)", maxLength: 60 });
  const buttons = XP_BUTTONS.map(amount => el("button", { textContent: `+${amount}`,
    onclick: () => { addEvent(branch.id, amount, note.value.trim() || "Без подписи"); refresh(); } }));
  parts.push(el("h3", { textContent: "Добавить опыт" }), note, el("div", { className: "row" }, ...buttons));

  // --- Журнал: последние 5 ручных записей, можно отменить ошибочную ---
  const recent = state.events.filter(e => e.branch === branch.id && !e.skillId).slice(-5).reverse();
  if (recent.length) {
    parts.push(el("h3", { textContent: "Последний опыт" }));
    parts.push(el("ul", { className: "log" }, ...recent.map(e => el("li", {},
      el("span", { textContent: `+${e.xp} · ${e.label} · ${new Date(e.time).toLocaleDateString("ru-RU")}` }),
      el("button", { className: "icon", textContent: "↶", title: "Отменить запись",
        onclick: () => { removeEvent(e.id); refresh(); } }),
    ))));
  }

  panel.replaceChildren(...parts);
  panel.scrollTop = scroll;
}

// Клавиша Esc закрывает панель
window.addEventListener("keydown", event => { if (event.key === "Escape") closePanel(); });

// Кнопки 🏆 и звука
document.getElementById("trophies").onclick = () =>
  openBranch === "achievements" ? closePanel() : openPanel("achievements");
document.getElementById("sound").onclick = toggleSound;
showSoundButton();

// При запуске молча записываем уже заслуженное, чтобы не салютовать за старое
updateAchievements();
