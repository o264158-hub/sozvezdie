// ===== Прогресс: что открыто, сколько опыта, и как это сохраняется =====
//
// state.skills — навыки по веткам: { networks: [ {id, name, done}, ... ], ... }
// state.events — ЖУРНАЛ опыта: каждая запись "когда, какая ветка, сколько, за что, откуда".
// Опыт нигде не хранится одним числом: он всегда считается по журналу.
// Потом бот, Steam и GitHub будут просто дописывать строки в этот же журнал.

const SAVE_KEY = "sozvezdie-v1";   // имя "ячейки" в памяти браузера

// Случайный короткий номер, чтобы различать навыки и записи
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// Читаем сохранение. Если его нет — берём стартовые навыки из data.js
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
  for (const branch of BRANCHES) {
    if (!result.skills[branch.id]) {
      result.skills[branch.id] = branch.skills.map(name => ({ id: newId(), name, done: false }));
    }
  }
  return result;
}

const state = loadState();

// Записываем всё в память браузера
function saveState() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch (error) {
    alert("Браузер не дал сохранить прогресс. Возможно, включён режим инкогнито.");
  }
}

// ===== Подсчёты =====
const branchXp = id => state.events.filter(e => e.branch === id).reduce((sum, e) => sum + e.xp, 0);
const branchLevel = id => Math.floor(branchXp(id) / XP_PER_LEVEL) + 1;
const doneCount = id => state.skills[id].filter(s => s.done).length;

// ===== Действия =====
function addEvent(branch, xp, label, skillId = null) {
  state.events.push({ id: newId(), time: new Date().toISOString(), branch, xp, label, source: "manual", skillId });
  saveState();
}

function removeEvent(eventId) {
  state.events = state.events.filter(e => e.id !== eventId);
  saveState();
}

// Можно ли переключить галочку? Открывать — только следующий по порядку,
// снимать — только последний открытый (иначе в цепочке появится дырка)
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
