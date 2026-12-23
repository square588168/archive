(() => {
  const dialog = document.getElementById("project-pin-dialog");
  const choose = document.getElementById("choose-project-page");
  const fileInput = document.getElementById("project-page-file");
  const status = document.getElementById("project-pin-status");
  const cards = document.getElementById("project-pin-cards");
  const actions = document.getElementById("project-pin-actions");
  const save = document.getElementById("save-project-pins");
  const download = document.getElementById("download-project-pins");
  const pinFields = [
    ["data-showcase-pinned", "精選置頂"],
    ["data-list-pinned", "列表置頂"],
  ];
  let project;
  let busy = false;

  function parseProject(source) {
    const openings = [];
    // Annotate an inert copy to locate article tags, leaving the original source untouched.
    const tags = /<!--[\s\S]*?(?:-->|$)|<(script|style|title|textarea|iframe|xmp|noembed|noframes)(?=[\s>])(?:"[^"]*"|'[^']*'|[^"'<>])*>[\s\S]*?(?:<\/\1\s*>|$)|<[a-z](?:"[^"]*"|'[^']*'|[^"'<>])*>/gi;
    const annotated = source.replace(tags, (tag, rawContent, offset) => {
      if (!/^<li(?=[\s/>])/i.test(tag)) return tag;
      const index = openings.push({ tag, offset }) - 1;
      return tag.slice(0, 3) + ` data-editor-li="${index}"` + tag.slice(3);
    });
    const template = document.createElement("template");
    template.innerHTML = annotated;
    const page = template.content.querySelector("#article-previews[data-project-key]");
    const list = page?.querySelector(".article-preview-list");
    if (!list || isArticleSection(page.dataset.projectKey)) {
      throw new Error("請選擇含有專案文章清單的專案 index.html。");
    }
    const entries = [...list.querySelectorAll(":scope > li")].map(card => {
      const title = card.querySelector(".article-preview h3")?.textContent.trim();
      const opening = openings[card.dataset.editorLi];
      if (!title || !opening) throw new Error("這份專案的文章卡片格式無法辨識。");
      const initial = pinFields.map(([attribute]) => card.getAttribute(attribute) === "true");
      return { ...opening, title, initial, pins: [...initial] };
    });
    const title = template.content.querySelector("title")?.textContent.trim().replace(/｜Azer_$/i, "");
    return { source, title: title || page.dataset.projectKey, entries };
  }

  function changed(entry) {
    return entry.pins.some((value, index) => value !== entry.initial[index]);
  }

  function updatedSource() {
    const parts = [];
    let end = 0;
    for (const entry of project.entries.filter(changed).sort((a, b) => a.offset - b.offset)) {
      const fields = pinFields.filter((_, index) => entry.pins[index] !== entry.initial[index]);
      const names = new Set(fields.map(([attribute]) => attribute));
      const attributes = /\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>]+))?/g;
      const clean = entry.tag.replace(attributes, (match, name) => names.has(name.toLowerCase()) ? "" : match);
      const added = pinFields.map(([attribute], index) => names.has(attribute) && entry.pins[index] ? ` ${attribute}="true"` : "").join("");
      parts.push(project.source.slice(end, entry.offset), clean.replace(/\/?\s*>$/, ending => added + ending));
      end = entry.offset + entry.tag.length;
    }
    parts.push(project.source.slice(end));
    return parts.join("");
  }

  function updateActions() {
    const dirty = project?.entries.some(changed);
    save.hidden = !project?.handle;
    const rows=project?.entries.map(r=>({title:r.title,pins:{showcase:r.pins[0]}}))||[];
    const used=ArticlePins.counts(rows).cards.length;
    const counts=document.getElementById("project-counts");
    counts.hidden=!rows.length;
    ArticlePins.preview(counts,rows,false);
    cards.querySelectorAll("[data-pin-slot]").forEach(input=>{input.disabled=!input.checked && used>=ArticlePins.limit;});
    save.disabled = download.disabled = busy || !dirty || used>ArticlePins.limit;
    choose.disabled = fileInput.disabled = cards.disabled = busy;
  }

  function renderProject() {
    cards.replaceChildren();
    cards.hidden = actions.hidden = !project.entries.length;
    for (const entry of project.entries) {
      const card = document.createElement("fieldset");
      card.className = "library-pick project-pin-card";
      const heading = document.createElement("legend");
      heading.textContent = entry.title;
      const options = document.createElement("div");
      options.className = "library-chips";
      pinFields.forEach(([, title], index) => {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "checkbox";
        input.checked = entry.pins[index];
        if(!index)input.dataset.pinSlot="";
        input.addEventListener("change", () => {
          entry.pins[index] = input.checked;
          updateActions();
        });
        label.append(input, title);
        options.append(label);
      });
      card.append(heading, options);
      cards.append(card);
    }
    updateActions();
  }

  async function readText(file) {
    const bytes = await file.arrayBuffer();
    try {
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch {
      throw new Error("請選擇 UTF-8 編碼的專案 HTML。");
    }
  }

  async function openProject(file, handle) {
    project = { ...parseProject(await readText(file)), name: file.name, handle };
    renderProject();
    status.textContent = project.entries.length ? `${project.title}，共 ${project.entries.length} 篇文章。` : `${project.title} 目前沒有文章。`;
  }

  function canSwitch() {
    return !project?.entries.some(changed) || window.confirm("要放棄尚未儲存的置頂設定，改開另一個專案頁嗎？");
  }

  document.getElementById("open-project-pins").addEventListener("click", () => dialog.showModal());
  choose.addEventListener("click", async () => {
    if (!window.showOpenFilePicker) {
      fileInput.click();
      return;
    }
    if (!canSwitch()) return;
    busy = true;
    updateActions();
    try {
      const [handle] = await window.showOpenFilePicker({
        types: [{ description: "專案 HTML", accept: { "text/html": [".html", ".htm"] } }],
        multiple: false,
      });
      await openProject(await handle.getFile(), handle);
    } catch (error) {
      if (error.name === "SecurityError" || error.name === "NotAllowedError") {
        fileInput.hidden = false;
        status.textContent = "請使用下方的檔案選擇欄載入專案頁。";
      } else if (error.name !== "AbortError") {
        status.textContent = error.message;
      }
    } finally {
      busy = false;
      updateActions();
    }
  });

  fileInput.addEventListener("change", async () => {
    const [file] = fileInput.files;
    fileInput.value = "";
    if (!file || !canSwitch()) return;
    busy = true;
    updateActions();
    try {
      await openProject(file, null);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      updateActions();
    }
  });

  save.addEventListener("click", async () => {
    if (save.disabled) return;
    const { source, handle, name } = project;
    const edited = updatedSource();
    let writable;
    busy = true;
    updateActions();
    try {
      if (await handle.requestPermission({ mode: "readwrite" }) !== "granted") {
        throw new Error("寫入權限未授予。可以下載更新的專案頁。");
      }
      writable = await handle.createWritable({ mode: "exclusive" });
      if (await readText(await handle.getFile()) !== source) {
        throw new Error("原檔已有變更。請重新選擇專案頁後再儲存。");
      }
      await writable.write(edited);
      await writable.close();
      project = { ...parseProject(edited), name, handle };
      renderProject();
      status.textContent = `已儲存到「${project.title}」的 ${name}。請重新整理專案頁。`;
    } catch (error) {
      await writable?.abort().catch(() => {});
      status.textContent = error.message;
    } finally {
      busy = false;
      updateActions();
    }
  });

  download.addEventListener("click", () => {
    if (download.disabled) return;
    const url = URL.createObjectURL(new Blob([updatedSource()], { type: "text/html;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = project.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = `已下載 ${project.name}。請放回「${project.title}」原本的專案資料夾。`;
  });
})();
