// ===== Прогресс: ветки, навыки, опыт и сохранение =====
//
// state.branches — ветки: [ {id, title, color}, ... ]
// state.skills   — навыки по веткам: { networks: [ {id, name, done}, ... ], ... }
// state.events   — ЖУРНАЛ опыта: когда, какая ветка, сколько, за что, откуда.
// Опыт нигде не хранится одним числом: он всегда считается по журналу.
// Потом бот, Steam и GitHub будут просто дописывать строки в этот же журнал.

const SAVE_KEY = "sozvezdie-v1";   // имя "ячейки" в памяти браузера
const MAX_BRANCHES = 14;           // больше веток на круге уже не помещается

// Случайный короткий номер, чтобы различать навыки и записи
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// Читаем сохранение. Если его нет — берём стартовые ветки и навыки из data.js
function loadState() {
  let saved = null;
  try {
    const text = localStorage.getItem(SAVE_KEY);
    if (text) saved = JSON.parse(text);
  } catch (error) {
    // Сохранение испорчено: откладываем копию в сторону, чтобы оно не пропало
    console.error("Не получилось прочитать сохранение", error);
    try { localStorage.setItem(SAVE_KEY + "-broken", localStorage.getItem(SAVE_KEY)); } catch {}
  }
  const result = saved || { skills: {}, events: [] };
  // Старые сохранения не знали про ветки — берём их из data.js
  if (!result.branches?.length) {
    result.branches = BRANCHES.map(({ id, title, color }) => ({ id, title, color }));
  }
  for (const branch of result.branches) {
    if (!result.skills[branch.id]) {
      const start = BRANCHES.find(b => b.id === branch.id)?.skills || [];
      result.skills[branch.id] = start.map(name => ({ id: newId(), name, done: false }));
    }
  }
  return result;
}

// Запоминаем стартовое дерево из data.js (нужно облаку, чтобы узнать "чистый" браузер)
const START_PLAN = BRANCHES.map(b => ({ ...b }));
let onSaved = () => {};            // sync.js подставит сюда отправку в облако

const state = loadState();
// BRANCHES из data.js заменяем на ветки из сохранения (это один и тот же список)
BRANCHES.splice(0, BRANCHES.length, ...state.branches);
state.branches = BRANCHES;

// Записываем всё в память браузера
function saveState() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch (error) {
    alert("Браузер не дал сохранить прогресс. Возможно, включён режим инкогнито.");
  }
  onSaved();
}

// ===== Подсчёты =====
const XP_PER_PLAYER_LEVEL = 500;   // сколько опыта на уровень всего персонажа
const skillsOf = id => state.skills[id] || [];
const branchXp = id => state.events.filter(e => e.branch === id).reduce((sum, e) => sum + e.xp, 0);
const branchLevel = id => Math.floor(branchXp(id) / XP_PER_LEVEL) + 1;
const doneCount = id => skillsOf(id).filter(s => s.done).length;
const totalXp = () => state.events.reduce((sum, e) => sum + e.xp, 0);
const playerLevel = () => Math.floor(totalXp() / XP_PER_PLAYER_LEVEL) + 1;

// Опыт за последние 7 дней
const weekXp = () => state.events
  .filter(e => Date.now() - new Date(e.time) < 7 * 24 * 3600 * 1000)
  .reduce((sum, e) => sum + e.xp, 0);

// Самая длинная серия дней подряд, в которые был опыт
function bestStreak() {
  // каждый день превращаем в порядковый номер, чтобы соседние дни отличались на 1
  const days = [...new Set(state.events.map(e => {
    const d = new Date(e.time);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
  }))].sort((a, b) => a - b);
  let best = 0, run = 0;
  days.forEach((day, i) => {
    run = i && day - days[i - 1] === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

// ===== Действия с опытом и навыками =====
function addEvent(branch, xp, label, skillId = null) {
  state.events.push({ id: newId(), time: new Date().toISOString(), branch, xp, label, source: "manual", skillId });
  saveState();
}

function removeEvent(eventId) {
  state.events = state.events.filter(e => e.id !== eventId);
  saveState();
}

// Открывать можно только следующий по порядку, снимать — только последний открытый
function canToggle(branch, index) {
  const list = state.skills[branch];
  if (list[index].done) return !list[index + 1]?.done;
  return index === 0 || list[index - 1].done;
}

function toggleSkill(branch, index) {
  if (!canToggle(branch, index)) return;
  const skill = state.skills[branch][index];
  skill.done = !skill.done;
  if (skill.done) {
    addEvent(branch, XP_PER_SKILL, skill.name, skill.id);
  } else {
    state.events = state.events.filter(e => e.skillId !== skill.id);   // забираем опыт назад
    saveState();
  }
}

function renameSkill(branch, index, name) {
  const skill = state.skills[branch][index];
  skill.name = name;
  state.events.filter(e => e.skillId === skill.id).forEach(e => e.label = name);
  saveState();
}

// Новый навык всегда встаёт в конец ветки
function addSkill(branch, name) {
  state.skills[branch].push({ id: newId(), name, done: false });
  saveState();
}

function deleteSkill(branch, index) {
  const [skill] = state.skills[branch].splice(index, 1);
  state.events = state.events.filter(e => e.skillId !== skill.id);
  saveState();
}

// Менять местами можно только два открытых или два закрытых навыка,
// иначе открытые перестали бы идти подряд
function canMove(branch, index, step) {
  const list = state.skills[branch];
  return !!list[index + step] && list[index + step].done === list[index].done;
}

function moveSkill(branch, index, step) {
  if (!canMove(branch, index, step)) return;
  const list = state.skills[branch];
  [list[index], list[index + step]] = [list[index + step], list[index]];
  saveState();
}

// ===== Действия с ветками =====
function addBranch(title, color) {
  if (BRANCHES.length >= MAX_BRANCHES) return null;
  const branch = { id: newId(), title, color };
  BRANCHES.push(branch);
  state.skills[branch.id] = [];
  saveState();
  return branch;
}

function editBranch(id, changes) {
  Object.assign(BRANCHES.find(b => b.id === id), changes);
  saveState();
}

// Удаляем ветку вместе с навыками и опытом
function deleteBranch(id) {
  if (BRANCHES.length <= 1) return;
  BRANCHES.splice(BRANCHES.findIndex(b => b.id === id), 1);
  delete state.skills[id];
  state.events = state.events.filter(e => e.branch !== id);
  saveState();
}
