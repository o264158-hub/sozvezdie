// ===== Резервная копия: сохранить прогресс в файл и загрузить обратно =====
// Нужно, чтобы перенести звёзды в другой браузер или на новый адрес сайта.

// Скачиваем всё состояние одним файлом .json (это обычный текст)
function exportProgress() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `sozvezdie-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// Проверяем, что файл действительно похож на наше сохранение,
// иначе случайный файл мог бы сломать сайт
function isValidSave(data) {
  const isText = value => typeof value === "string";
  return !!data && typeof data.skills === "object" && data.skills !== null
    && Object.values(data.skills).every(list => Array.isArray(list)
      && list.every(s => s && isText(s.id) && isText(s.name) && typeof s.done === "boolean"))
    && Array.isArray(data.events)
    && data.events.every(e => e && isText(e.id) && isText(e.branch) && isText(e.time)
      && isText(e.label) && Number.isFinite(e.xp))
    // ветки есть только в новых файлах
    && (data.branches === undefined || (Array.isArray(data.branches)
      && data.branches.every(b => b && /^[a-z0-9]+$/i.test(b.id) && isText(b.title)
        && /^#[0-9a-f]{6}$/i.test(b.color))));
}

// Заменяем прогресс содержимым файла
async function importProgress(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    data = null;
  }
  if (!isValidSave(data)) {
    alert("Это не похоже на файл сохранения «Созвездия».");
    return;
  }
  if (!confirm("Заменить весь прогресс в этом браузере тем, что в файле?")) return;
  try {
    // на всякий случай откладываем старый прогресс в сторону
    localStorage.setItem(SAVE_KEY + "-before-import", JSON.stringify(state));
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    alert("Браузер не дал сохранить прогресс.");
    return;
  }
  location.reload();     // перезагружаем страницу, чтобы всё нарисовалось заново
}

// Блок с двумя кнопками для панели 🏆
function backupBlock() {
  const picker = el("input", { type: "file", accept: ".json,application/json", hidden: true });
  picker.onchange = () => { if (picker.files[0]) importProgress(picker.files[0]); picker.value = ""; };
  return el("div", {},
    el("h3", { textContent: "Резервная копия" }),
    el("div", { className: "row" },
      el("button", { textContent: "⬇ Сохранить в файл", onclick: exportProgress }),
      el("button", { textContent: "⬆ Загрузить", onclick: () => picker.click() }),
    ),
    picker,
  );
}
