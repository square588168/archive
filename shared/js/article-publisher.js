(() => {
  const projects = [
    { key: "8am", title: "8:00 AM – Still Morning", librarySlug: "8am-still-morning" },
    { key: "ash-of-fire-zero", title: "灰燼之火：零" },
    { key: "project-lazarus", title: "拉撒路計畫" },
  ];
  const pinAttributes = { showcase: "data-showcase-pinned", list: "data-list-pinned" };
  const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const localArticle = /^articles\/([a-z0-9-]+)\.html$/;
  const virtualOrigin = "https://website.invalid";
  const escape = text => text.replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
  const safeJSON = value => JSON.stringify(value, null, 2).replaceAll("<", "\\u003c");
  const matchesProject = (hub, project) => hub.slug === project.key || hub.slug === project.librarySlug || hub.title === project.title;

  // Parse a marked copy so replacements can preserve the surrounding source exactly.
  function readMarkup(source) {
    const tokens = /<!--[\s\S]*?(?:-->|$)|(<(script|style|title|textarea|iframe|xmp|noembed|noframes)(?=[\s>])(?:"[^"]*"|'[^']*'|[^"'<>])*>)[\s\S]*?(<\/\2\s*>|$)|<(\/?)([a-z][\w:-]*)(?=[\s/>])(?:"[^"]*"|'[^']*'|[^"'<>])*>/gi;
    const tracked = new Set(["ul", "li", "h1", "title", "script", "article", "meta"]);
    const offsets = [];
    const opened = new Map();
    const marked = source.replace(tokens, (token, rawOpening, rawName, rawClosing, closing, name, start) => {
      const tag = (rawName || name)?.toLowerCase();
      if (!tracked.has(tag)) return token;
      if (closing) {
        const range = opened.get(tag)?.pop();
        if (range) {
          range.contentEnd = start;
          range.end = start + token.length;
        }
        return token;
      }
      const opening = rawOpening || token;
      const range = { start, contentStart: start + opening.length };
      if (rawOpening || tag === "meta") {
        range.end = start + token.length;
        range.contentEnd = range.end - (rawClosing?.length || 0);
      } else {
        if (!opened.has(tag)) opened.set(tag, []);
        opened.get(tag).push(range);
      }
      const id = offsets.push(range) - 1;
      const prefix = opening.match(/^<[a-z][\w:-]*/i)[0];
      return prefix + ' data-publisher-offset="' + id + '"' + token.slice(prefix.length);
    });
    const template = document.createElement("template");
    template.innerHTML = marked;
    function locate(node) {
      const range = offsets[node?.dataset.publisherOffset];
      if (!range || range.end === undefined) throw new Error("找不到網站範本的文章欄位。");
      return range;
    }
    return { root: template.content, locate, source };
  }

  function replace(source, changes) {
    for (const { start, end, text } of changes.sort((a, b) => b.start - a.start)) {
      source = source.slice(0, start) + text + source.slice(end);
    }
    return source;
  }

  function replaceContent(page, node, text) {
    const { contentStart, contentEnd } = page.locate(node);
    return { start: contentStart, end: contentEnd, text };
  }

  function projectEntries(page, key) {
    const section = page.root.querySelector("#article-previews");
    const list = section?.querySelector("ul#article-preview-list");
    if (section?.dataset.projectKey !== key || !list) throw new Error("選取的資料夾缺少對應的專案文章列表。");
    const entries = [...list.children].map(card => {
      const link = card.querySelector(".article-preview[href]");
      const href = link?.getAttribute("href");
      const slug = localArticle.exec(href || "")?.[1];
      const title = link?.querySelector("h3")?.textContent.trim();
      return { card, href, slug, title };
    }).filter(item => item.slug && item.title);
    return { list, entries };
  }

  function sectionEntries(source,target) {
    const data = /^\s*window\.(designArticles|journalArticles)\s*=\s*(\[[\s\S]*\])\s*;?\s*$/.exec(source);
    if (!data || data[1] !== target.dataName) throw new Error("「"+target.title+"」資料格式或所屬區域不符。");
    const entries = JSON.parse(data[2]);
    if (!Array.isArray(entries) || entries.some(item => !item || !slugPattern.test(item.slug || "") || typeof item.title !== "string") ||
        new Set(entries.map(item => item.slug)).size !== entries.length) {
      throw new Error("「"+target.title+"」的文章資料有重複或格式不符。");
    }
    return ArticlePins.normalize(entries);
  }

  async function readFile(directory, name, optional = false) {
    try {
      const handle = await directory.getFileHandle(name);
      const file = await handle.getFile();
      const before = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
      return { directory, name, before, handle };
    } catch (error) {
      if (!optional || error.name !== "NotFoundError") throw error;
      return { directory, name, before: null };
    }
  }

  async function verifyFile(file, before = file.before) {
    if ((await readFile(file.directory, file.name, true)).before !== before) {
      throw new Error(file.name + " 已被其他程式變更。請重新選擇網站資料夾後再上架。");
    }
  }

  async function commit(files) {
    const staged = [];
    try {
      for (const file of files) await verifyFile(file);
      // Lock the index first, then commit it after its article file is ready.
      for (const file of [...files].reverse()) {
        const handle = file.handle || await file.directory.getFileHandle(file.name, { create: true });
        const record = { file, handle };
        staged.push(record);
        record.writer = await handle.createWritable({ mode: "exclusive" });
        await verifyFile(file, file.before ?? "");
        await record.writer.write(file.after);
      }
      for (const { file } of staged) await verifyFile(file, file.before ?? "");
      for (const record of [...staged].reverse()) {
        await record.writer.close();
        record.committed = true;
      }
    } catch (error) {
      let restored = true;
      for (const { file, handle, writer, committed } of staged.reverse()) {
        try {
          if (!committed) await writer?.abort().catch(() => {});
          if (file.before === null) {
            await verifyFile(file, committed ? file.after : "");
            await file.directory.removeEntry(file.name);
          } else if (committed) {
            await verifyFile(file, file.after);
            const rollback = await handle.createWritable({ mode: "exclusive" });
            try {
              await rollback.write(file.before);
              await rollback.close();
            } catch (failure) {
              await rollback.abort().catch(() => {});
              throw failure;
            }
          }
        } catch {
          restored = false;
        }
      }
      if (!restored) throw new Error("寫入未完成，部分檔案無法還原。請查閱網站資料夾後再重試。");
      throw error;
    }
  }

  async function sitePicture(root, base, src) {
    const url = new URL(src, virtualOrigin + "/" + base + "/");
    const parts = url.pathname.split("/").slice(1).map(decodeURIComponent);
    const filename = parts.pop();
    if (url.origin !== virtualOrigin || !filename || parts.some(p=>p.toLowerCase()==="_azer_private") || [...parts, filename].some(part => /[\\/\u0000]/.test(part))) {
      throw new Error("請使用網站資料夾內的圖片，或選取本機圖片。");
    }
    try {
      let directory = root;
      for (const part of parts) directory = await directory.getDirectoryHandle(part);
      return await directory.getFileHandle(filename);
    } catch {
      throw new Error("找不到圖片「" + filename + "」。請補上同名圖片，或確認網站內的相對路徑。");
    }
  }

  // Batch review is read-only. Write the images before the articles that reference them.
  class PicturePlan {
    constructor(root) {
      this.root = root;
      this.files = new Map();
      this.references = [];
    }
    async resolve(target,draft,src) {
      if (!src) return "";
      const key = target.key;
      const base = isArticleSection(key) ? key : key + "/articles";
      const ref = imageReference(src,draft.images);
      if (ref.kind==="external") return src;
      let blob;
      if (ref.data) {
        const [meta,bytes] = ref.data.split(",");
        blob = new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],{type:meta.slice(5).split(";")[0]});
      } else {
        const file = await sitePicture(this.root,base,src);
        if (!/^(?:\.\.\/){1,2}shared\/article-images\/[a-f0-9]{20}\.\w+$/i.test(src)) {
          return src.startsWith("/") ? "../".repeat(base.split("/").length) + src.slice(1) : src;
        }
        blob = await file.getFile();
      }
      const picture=await localPicture(key,blob);
      const path=key+"/"+picture.name;
      if(this.files.has(path) && this.files.get(path).digest!==picture.digest) throw Error("圖片名稱衝突，已停止上架。");
      this.files.set(path,picture);
      const url=articlePicturePath(key,picture.name);
      this.references.push({key, entry:draft.entry, src, url});
      return url;
    }
    async publish(files) {
      const created=[];
      for (const file of files) await verifyFile(file);
      try {
        for (const picture of this.files.values()) {
          const record=await savePictureFile(this.root,picture);
          if(record) created.push(record);
        }
        await commit(files);
      } catch(e) {
        if(!e.message.includes("部分檔案無法還原")) for(const {dir,name,digest} of created) {
          try {
            if(await pictureHash(await (await dir.getFileHandle(name)).getFile())===digest) await dir.removeEntry(name);
          } catch { /* An unreferenced image may be kept if the folder is no longer writable. */ }
        }
        throw e;
      }
    }
  }

  async function materialize(plan, target, draft, customCover) {
    const { entry, node, tags, safeReference } = draft;
    const base = isArticleSection(target.key) ? target.key : target.key + "/articles";
    const template = document.createElement("template");
    template.innerHTML = entry.body;
    const pictures = [...template.content.querySelectorAll("img[src]")];
    for (const image of pictures) {
      image.setAttribute("src", await plan.resolve(target, draft, image.getAttribute("src")));
    }
    for (const link of template.content.querySelectorAll('a[href^="/"]')) {
      link.setAttribute("href", "../".repeat(base.split("/").length) + link.getAttribute("href").slice(1));
    }
    const search = [...template.content.childNodes].map(part => part.textContent).join(" ").replace(/\s+/g, " ").trim();
    if (!search && !template.content.querySelector("img[src], iframe[src]")) throw new Error("請先在編輯器輸入正文。");
    const explicit = safeReference(customCover, true);
    if (customCover.trim() && !explicit) throw new Error("請輸入有效的預覽圖網址或相對路徑。");
    const cover = await plan.resolve(target, draft, explicit) || pictures[0]?.getAttribute("src") || "";
    const summary = search.length <= 110 ? search : search.slice(0, 109) + "…";
    return { title: entry.title, node, tags, body: template.innerHTML, search, summary, cover };
  }

  function timeLabel(node) {
    if (!node) return "";
    return /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(node)
      ? '<time datetime="' + node + '">' + node + '</time>'
      : "<span data-article-node>" + escape(node) + "</span>";
  }

  function readingMarkup(item, target) {
    return '<!doctype html>\n<html lang="zh-Hant">\n<head>\n' +
      '  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n' +
      '  <meta name="robots" content="noindex, nofollow">\n' +
      '  <meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\' file:; style-src \'self\' file: \'unsafe-inline\'; img-src \'self\' file: https: http: data:; frame-src https://www.youtube-nocookie.com https://player.vimeo.com; object-src \'none\'; base-uri \'none\'; form-action \'none\'">\n' +
      "  <title>" + escape(item.title) + "｜AZER_</title>\n" +
      ["article-reading", "site-chrome", "image-lightbox"].map(name => '  <link rel="stylesheet" href="../../shared/css/' + name + '.css">\n').join("") +
      '  <script src="../../shared/js/image-lightbox.js" defer></script>\n' +
      '</head>\n<body id="top">\n  <header class="site-header site-header--sticky"><a class="site-brand" href="../../index.html" aria-label="AZER_，回到首頁">AZER_</a><a href="../index.html#article-previews">回到專案文章</a></header>\n' +
      '  <main class="reading">\n    <header class="article-heading">\n      <p class="article-project"><a href="../index.html">' + escape(target.title) + '</a></p>\n' +
      "      <h1>" + escape(item.title) + "</h1>\n" +
      '      <ul class="article-meta" aria-label="文章資料">' + readingMeta(item) + "</ul>\n    </header>\n" +
      '    <article class="article-body" aria-label="文章正文">\n' + item.body + "\n    </article>\n  </main>\n" +
      '  <footer class="site-footer"><span class="site-brand">AZER_</span><a href="#top">返回頂部 ↑</a></footer>\n</body>\n</html>\n';
  }

  function readingMeta(item) {
    return (item.node ? "<li>" + timeLabel(item.node) + "</li>" : "") +
      item.tags.map(tag => "<li>" + escape(tag.name) + "</li>").join("");
  }

  function updatedReading(source, item) {
    const page = readMarkup(source);
    const heading = page.root.querySelector(".article-heading");
    const title = page.root.querySelector("title");
    const suffix = title?.textContent.match(/｜[^｜]+$/)?.[0] || "｜AZER_";
    const articleImages = document.createElement("template");
    articleImages.innerHTML = item.body;
    const images = [...articleImages.content.querySelectorAll("img[src]")].map(img => img.getAttribute("src"));
    return replace(source, [
      replaceContent(page, title, escape(item.title + suffix)),
      replaceContent(page, heading?.querySelector("h1"), escape(item.title)),
      replaceContent(page, heading?.querySelector("ul.article-meta"), readingMeta(item)),
      replaceContent(page, page.root.querySelector("article.article-body"), "\n" + item.body + "\n    "),
      ...imagePolicyChanges(page, images),
    ]);
  }

  function imagePolicyChanges(page, images) {
    const schemes = new Set(images.map(src => /^https?:/i.exec(src)?.[0].toLowerCase()).filter(Boolean));
    if (!schemes.size) return [];
    const meta = page.root.querySelector('meta[http-equiv="Content-Security-Policy" i]');
    const policy = meta?.getAttribute("content") || "";
    const directive = /(^|;)(\s*img-src\s+)([^;]+)/i;
    const match = directive.exec(policy);
    if (!match) return [];
    const sources = new Set(match[3].trim().split(/\s+/));
    const size = sources.size;
    for (const scheme of schemes) sources.add(scheme);
    if (size === sources.size) return [];
    sources.delete("'none'");
    const { start, end } = page.locate(meta);
    const opening = page.source.slice(start, end);
    const changed = policy.replace(directive, (_, boundary, prefix) => boundary + prefix + [...sources].join(" "));
    return [{ start, end, text: opening.replace(/\bcontent\s*=\s*(?:"[^"]*"|'[^']*')/i, () => 'content="' + escape(changed) + '"') }];
  }

  function cardCover(item, target) {
    if (!item.cover) return "";
    const url = new URL(item.cover, virtualOrigin + "/" + target.key + "/articles/");
    if (url.origin !== virtualOrigin) return item.cover;
    const prefix = "/" + target.key + "/";
    const path = url.pathname.startsWith(prefix) ? url.pathname.slice(prefix.length) : ".." + url.pathname;
    return path + url.search + url.hash;
  }

  function updatedIndex(state, item, href, existing, featured, pins) {
    const { page, list, target } = state;
    const tagKeys = new Map([...list.querySelectorAll("[data-article-tag]")].map(tag => [tag.textContent.trim(), tag.dataset.articleTag]));
    const label = timeLabel(item.node) + item.tags.map(tag =>
      '<span data-article-tag="' + escape(tagKeys.get(tag.name) || tag.id) + '" data-tag-rank="' + tag.rank + '">' + escape(tag.name) + "</span>").join("");
    const image = cardCover(item, target);
    const inner = '\n            <a class="article-preview" href="' + escape(href) + '">' +
      (image ? '\n              <img src="' + escape(image) + '" alt="" loading="lazy">' : "") +
      '\n              <div>\n                <div class="article-meta">' + label + "</div>\n" +
      "                <h3>" + escape(item.title) + "</h3>\n" +
      (item.summary ? "                <p>" + escape(item.summary) + "</p>\n" : "") +
      '                <span class="article-preview-more">閱讀全文 →</span>\n              </div>\n            </a>\n          ';
    const settings = { "data-project-featured": featured };
    for (const [name, attribute] of Object.entries(pinAttributes)) settings[attribute] = pins[name];
    const names = new Set([...Object.keys(settings),"data-filter-pinned"]);
    const flags = Object.entries(settings).filter(([, value]) => value).map(([name]) => ' ' + name + '="true"').join("");
    let change;
    if (existing) {
      const { start, contentStart, end } = page.locate(existing.card);
      const opening = page.source.slice(start, contentStart).replace(/\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>]+))?/g,
        (match, name) => names.has(name.toLowerCase()) ? "" : match);
      change = { start, end, text: opening.slice(0, -1) + flags + ">" + inner + "</li>" };
    } else {
      const { contentEnd } = page.locate(list);
      change = { start: contentEnd, end: contentEnd, text: '  <li' + flags + ">" + inner + "</li>\n        " };
    }
    const searchNode = page.root.querySelector("script#article-search-text[type='application/json']");
    const search = JSON.parse(searchNode?.textContent || "{}");
    if (!search || typeof search !== "object" || Array.isArray(search)) throw new Error("專案搜尋索引格式無法辨識。");
    search[href] = item.search;
    return replace(page.source, [change, replaceContent(page, searchNode, "\n" + safeJSON(search) + "\n  "), ...imagePolicyChanges(page, [image])]);
  }

  async function pickRoot(mode) {
    const selected = await window.showDirectoryPicker({ mode, id: "personal-site-publisher" });
    try {
      await selected.getFileHandle("article-preview.html");
      await selected.getFileHandle("index.html");
    } catch {
      throw new Error("請選擇解壓後的網站根資料夾，裡面應有 article-preview.html 與 index.html。");
    }
    return selected;
  }

  const targets = [...projects, ...Object.values(ArticleSections)];
  async function readTarget(root, key) {
    const target = targets.find(item => item.key === key);
    const directory = await root.getDirectoryHandle(key);
    if (isArticleSection(target.key)) {
      const file = await readFile(await directory.getDirectoryHandle("articles"), "articles-data.js");
      return { target, file, entries: sectionEntries(file.before,target) };
    }
    const file = await readFile(directory, "index.html");
    const page = readMarkup(file.before);
    return { target, file, page, ...projectEntries(page, key), articles: await directory.getDirectoryHandle("articles") };
  }

  async function readArticle(state, article) {
    if (isArticleSection(state.target.key)) {
      if (typeof article.body !== "string" || !Array.isArray(article.tags) ||
          article.tags.some(tag => typeof tag !== "string") || typeof article.node !== "string") {
        throw new Error("文章內容格式無法辨識。");
      }
      return { item: article, original: JSON.stringify(article) };
    }
    const file = await readFile(state.articles, article.slug + ".html");
    const page = readMarkup(file.before);
    const { contentStart, contentEnd } = page.locate(page.root.querySelector("article.article-body"));
    const meta = article.card.querySelector(".article-meta");
    const date = meta?.querySelector("time, [data-article-node]");
    const item = {
      title: page.root.querySelector(".article-heading h1")?.textContent.trim() || article.title,
      slug: article.slug, body: file.before.slice(contentStart, contentEnd).trim(),
      tags: [...(meta?.querySelectorAll("[data-article-tag]") || [])].map(node => node.textContent.trim()).filter(Boolean),
      node: date?.dateTime || date?.textContent.trim() || "",
      featured: article.card.dataset.projectFeatured === "true",
    };
    return { item, original: file.before };
  }

  async function readPictures(root, target, body) {
    const base = isArticleSection(target.key) ? target.key : target.key + "/articles";
    const template = document.createElement("template");
    template.innerHTML = body;
    const previews = new Map();
    for (const image of template.content.querySelectorAll("img[src]")) {
      const src = image.getAttribute("src");
      if (previews.has(src) || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(src)) continue;
      try {
        const handle = await sitePicture(root, base, src);
        const file = await handle.getFile();
        if (file.type.startsWith("image/")) previews.set(src, await readPicture(file));
      } catch {
        // A missing image stays editable and is checked again before publication.
      }
    }
    return previews;
  }

  // Data-only scan, no page scripts run and no change is made to the site's article files.
  window.scanSiteArticles=async root=>{
    const rows=[],errors=[],totals=[];
    for (const target of targets) {
      const key=target.key;
      let count=0;
      try {
        const state=await readTarget(root,key);
        for(const article of state.entries) {
          try {
            const {item}=await readArticle(state,article);
            if(!item.title.trim() || !item.body.trim()) throw Error("缺少標題或內容");
            let ranks=item.tagRanks;
            if(article.card) ranks=[...article.card.querySelectorAll(".article-meta [data-article-tag]")].map(t=>t.dataset.tagRank);
            rows.push({key,title:target.title,slug:target.librarySlug||key,item,ranks});
            count++;
          } catch(err){errors.push(target.title+" / "+article.slug+" 無法讀取");}
        }
      } catch(err) { errors.push(target.title+" 的文章清單無法讀取"); }
      totals.push(target.title+" "+count+" 篇");
    }
    return {rows,errors,totals};
  };


  window.bindArticlePublisher = (getDraft, openArticle, getBatch, syncPictures) => {
    const get = id => document.getElementById(id);
    const bulk = get("batch-dialog");
    const many = get("batch-items");
    const summary = get("batch-status");
    const choose = get("batch-review");
    const writeBatch = get("batch-write");
    const all = get("batch-all");
    const filter = get("batch-filter");
    const searchInput = get("batch-query");
    let rows = [], review = null, working = false;
    const selected = () => rows.filter(r => r.check.checked);
    const line = (type,text="",className="") => Object.assign(document.createElement(type),{textContent:text,className});

    function updateChecked() {
      const visible = rows.filter(r => !r.row.hidden && !r.check.disabled);
      const picked = visible.filter(r => r.check.checked);
      all.checked = !!visible.length && picked.length === visible.length;
      all.indeterminate = !all.checked && !!picked.length;
      all.disabled = !visible.length;
      const count = selected().length;
      choose.disabled = !count || !window.showDirectoryPicker;
      get("batch-download").disabled = !count;
      summary.textContent = rows.length ? "已選 " + count + " / " + rows.length + " 篇" +
        (picked.length < count ? "（含篩選外的 " + (count-picked.length) + " 篇）" : "") +
        (!window.showDirectoryPicker ? "。寫入網站需使用桌面版 Chrome 或 Edge。" : "")
        : "文章庫還沒有文章，請先儲存或匯入 JSON 備份。";
    }
    function filterRows() {
      const q = searchInput.value.trim().toLowerCase();
      for (const {row,draft,location} of rows) {
        row.hidden = (!!filter.value && filter.value !== location.value) ||
          !(draft.entry.title+" "+draft.entry.slug).toLowerCase().includes(q);
      }
      updateChecked();
    }
    function showChoices() {
      review = null;
      writeBatch.disabled=true;
      get("batch-tools").hidden = get("batch-download").hidden = choose.hidden = false;
      get("batch-back").hidden = writeBatch.hidden = get("batch-warning").hidden = get("batch-done").hidden = true;
      many.replaceChildren(...rows.map(r=>r.row));
      filterRows();
    }
    function newRow(draft) {
      const { entry, hubs, node } = draft;
      const row = line("div","","batch-row");
      const label = line("label");
      const info = line("span",entry.title);
      info.append(line("small",[node,entry.slug].filter(Boolean).join("  ·  ")));
      const check = Object.assign(line("input"),{type:"checkbox",value:entry.id});
      const location = line("select");
      location.setAttribute("aria-label",entry.title+" 的上架位置");
      const options = isArticleSection(entry.group) ? [ArticleSections[entry.group]] : entry.group === "projects" ? projects : [];
      const related = options.filter(target=>hubs.some(hub => matchesProject(hub,target)));
      if (!isArticleSection(entry.group)) location.add(new Option(options.length ? "請選擇專案" : "尚無對應頁面",""));
      for (const target of options) location.add(new Option(target.title,target.key));
      if (related.length === 1) location.value = related[0].key;
      if (draft.openedSite && options.some(target=>target.key===draft.openedSite.key)) location.value = draft.openedSite.key;
      location.disabled = options.length <= 1;
      check.disabled = !location.value;
      check.addEventListener("change",updateChecked);
      location.addEventListener("change",()=>{
        check.disabled = !location.value;
        if (check.disabled) check.checked = false;
        filterRows();
      });
      label.append(check,info);
      row.append(label,location);
      return {draft,check,location,row};
    }
    get("open-batch").addEventListener("click",()=>{
      const items = getBatch();
      if (!items) return;
      searchInput.value = "";
      filter.replaceChildren(new Option("全部位置",""),...targets.map(t=>new Option(t.title,t.key)));
      rows = items.map(newRow);
      showChoices();
      bulk.showModal();
    });
    get("backup-batch").onclick = () => {get("backup-dialog").close();get("open-batch").click();};
    get("batch-clear").onclick = () => {rows.forEach(r=>r.check.checked=false);updateChecked();};
    all.onchange = () => {
      for (const r of rows) if (!r.row.hidden && !r.check.disabled) r.check.checked = all.checked;
      updateChecked();
    };
    filter.onchange = searchInput.oninput = filterRows;
    get("batch-back").onclick = showChoices;
    get("batch-done").onclick = () => bulk.close();
    get("batch-replace").onchange = event => {writeBatch.disabled=!event.target.checked;};
    get("batch-download").onclick = () => {
      const ids = selected().map(r=>r.draft.entry.id);
      document.dispatchEvent(new CustomEvent("export-selection",{detail:ids}));
      summary.textContent = "已匯出 "+ids.length+" 篇的編輯器備份。圖片請連同原圖資料夾保存。";
    };
    async function prepare(root,choices) {
      const plan = new PicturePlan(root);
      const states = new Map(), files = [], notes = [], origins = [];
      let updates = 0, online = 0;
      for (const {draft,location} of choices) {
        const key = location.value;
        const {entry,openedSite:origin} = draft;
        const {slug,title} = entry;
        try {
          if (!states.has(key)) states.set(key,await readTarget(root,key));
          const state = states.get(key);
          const matches = state.entries.filter(record=>record.slug === slug);
          if (matches.length > 1) throw new Error("同一專案有重複的網址短名。");
          const old = matches[0];
          const current = old?.card;
          const hub = draft.hubs.find(h => matchesProject(h,state.target));
          const oldCover = current?.querySelector("img[src]")?.getAttribute("src") || "";
          const customCover = entry.designDisplay?.cover ?? (!oldCover || /^(data:|https?:)/i.test(oldCover)
            ? oldCover : oldCover.startsWith("articles/") ? oldCover.slice(9) : "../"+oldCover);
          const clean = {...entry,body:draft.cleanSource(entry.source).body};
          const item = await materialize(plan,state.target,{...draft,entry:clean},customCover);
          const same = origin?.key===key && origin.slug===slug && await root.isSameEntry(origin.root);
          const filename = slug+".html";
          const file = isArticleSection(key) ? null : await readFile(state.articles,filename,!old);
          if (same && (file?.before ?? JSON.stringify(old)) !== origin.original)
            throw new Error("網站原文已變更。請先從網站開啟新版確認。");
          if (file && !old && file.before !== null) throw new Error("網址已被未列入清單的檔案使用。");
          const path = isArticleSection(key) ? key+"/article.html?id="+slug : key+"/articles/"+filename;
          const note = line("div","","batch-row");
          const text = line("span",title);
          text.append(line("small",path));
          if (old && title!==old.title) text.append(line("small","原標題「"+old.title+"」"));
          if (/<img\b[^>]*\bsrc="https?:/i.test(item.body) || /^https?:/i.test(item.cover)) {
            online++;
            text.append(line("small","含外部圖片，閱讀時需連線"));
          }
          if (old) updates++;
          note.append(text,line("strong",(old?"更新 · ":"新增 · ")+state.target.title,old?"update":""));
          notes.push(note);
          if (isArticleSection(key)) {
            const {cover,...pins}=entry.designDisplay;
            const next={...old,...item,slug,tags:item.tags.map(tag=>tag.name),tagRanks:item.tags.map(tag=>tag.rank),featured:entry.featured,pins};
            if (old) state.entries[state.entries.indexOf(old)]=next;
            else state.entries.push(next);
            if (same) origins.push([origin,JSON.stringify(next)]);
          } else {
            const pins = Object.fromEntries(Object.entries(pinAttributes).map(([pin,attr])=>[pin,current?.getAttribute(attr)==="true"]));
            const featured = hub ? hub.featuredArticleIds.includes(entry.id) : current?.dataset.projectFeatured==="true";
            const index = updatedIndex(state,item,"articles/"+filename,old,featured,pins);
            const page = readMarkup(index);
            Object.assign(state,{page},projectEntries(page,key));
            const after = old ? updatedReading(file.before,item) : readingMarkup(item,state.target);
            files.push({...file,after});
            if (same) origins.push([origin,after]);
          }
        } catch(e) {throw new Error("「"+title+"」"+e.message);}
      }
      for (const state of states.values()) {
        if (isArticleSection(state.target.key)) {
          const selected=new Set(choices.filter(c=>c.location.value===state.target.key).map(c=>c.draft.entry.slug));
          ArticlePins.validate(state.entries,state.entries.filter(r=>selected.has(r.slug)));
          const {text,banners}=ArticlePins.counts(state.entries);
          state.pinSummary=state.target.title+"　"+text+" · 橫幅置頂 "+banners.length+" 篇";
        } else {
          ArticlePins.validate(state.entries.map(e=>({title:e.title,pins:{showcase:e.card.dataset.showcasePinned==="true"}})),[],false);
        }
        const after = isArticleSection(state.target.key) ?  "window."+state.target.dataName+" = "+safeJSON(state.entries)+";\n" : state.page.source;
        files.push({...state.file,after});
      }
      return {files,notes,updates,online,origins,plan,pinSummary:[...states.values()].map(s=>s.pinSummary).filter(Boolean).join("。")};
    }
    async function batchRun(fn) {
      if (working) return;
      working=true;
      const controls = [...bulk.querySelectorAll("button,select,input")].filter(c=>!c.disabled);
      controls.forEach(c=>c.disabled=true);
      let failure;
      try {await fn();}
      catch(e) {failure=e;}
      finally {
        working=false;
        controls.forEach(c=>c.disabled=false);
      }
      if (review) writeBatch.disabled=!!review.updates && !get("batch-replace").checked;
      if (failure) {
        showChoices();
        if (failure.name!=="AbortError") summary.textContent = "本次未完成。"+failure.message;
      }
    }
    bulk.addEventListener("cancel",event=>{if(working) event.preventDefault();});
    choose.onclick = () => batchRun(async () => {
      const root=await pickRoot("readwrite");
      summary.textContent="正在核對網站文章、圖片與網址…";
      review=await prepare(root,selected());
      const {notes,updates,online} = review;
      many.replaceChildren(...notes);
      many.scrollTop=0;
      get("batch-tools").hidden=get("batch-download").hidden=choose.hidden=true;
      get("batch-back").hidden=writeBatch.hidden=false;
      get("batch-warning").hidden=!updates;
      get("batch-replace").checked=false;
      writeBatch.disabled=!!updates;
      summary.textContent = root.name+" · 新增 "+(notes.length-updates)+" 篇，更新 "+updates+" 篇。"+
        (online ? online+" 篇仍需連線載入圖片。":"")+(review.pinSummary ? review.pinSummary+"。":"")+"尚未寫入。";
    });
    writeBatch.onclick = () => batchRun(async () => {
      if (!review || (review.updates && !get("batch-replace").checked)) return;
      summary.textContent="正在寫入，請勿關閉分頁…";
      await review.plan.publish(review.files);
      syncPictures(review.plan.references);
      for (const [origin,source] of review.origins) origin.original=source;
      get("batch-back").hidden=writeBatch.hidden=get("batch-warning").hidden=true;
      get("batch-done").hidden=false;
      summary.textContent="本機網站已更新 "+review.notes.length+" 篇，其他文章已保留。";
      review=null;
    });
    bulk.addEventListener("close",()=>{review=null;rows=[];many.replaceChildren();});

    const dialog = get("publish-dialog");
    const folderButton = get("publish-folder");
    const targetInput = get("publish-target");
    const destination = get("publish-entry");
    const button = get("publish-write");
    const status = get("publish-result");
    const settings = get("publish-project-settings");
    const pinInputs = [...settings.querySelectorAll("[data-publish-pin]")];
    let draft, root, state;
    let busy = false;

    window.readWebsitePins=async key=>{
      if(!window.showDirectoryPicker)throw Error("請使用桌面 Chrome 或 Edge 選擇網站。");
      const selected=await pickRoot("read");
      const snapshot=await readTarget(selected,key);
      root=selected;
      return snapshot.entries;
    };
    const swap=get("publish-swap");
    const specific=get("publish-placement");
    let invalidPins=false;
    function sitePreview(reset=false) {
      if(!state) return;
      const inSection=isArticleSection(state.target.key);
      const slug=destination.value||draft.entry.slug;
      const other=state.entries.filter(e=>e.slug!==slug).map(e=>inSection?e:{
        slug:e.slug,title:e.title,pins:{showcase:e.card.dataset.showcasePinned==="true"}
      });
      const pins=inSection ? ArticlePins.flags(draft.entry.designDisplay) :
        {showcase:settings.querySelector('[data-publish-pin="showcase"]').checked};
      const {cards}=ArticlePins.counts(other);
      const needsSwap=inSection && pins.showcase && cards.length>=ArticlePins.limit;
      if(reset){
        swap.replaceChildren(new Option("請選擇要取消精選置頂的文章",""),...cards.map(e=>new Option(e.title,e.slug)));
      }
      swap.parentElement.hidden=!needsSwap;
      if(!needsSwap)swap.value="";
      const rows=other.map(e=>e.slug===swap.value?{...e,pins:{...e.pins,showcase:false}}:e);
      const cover=chosenCover().trim() || /<img\b[^>]*\ssrc=/i.test(draft.entry.body);
      if(!needsSwap || swap.value)rows.push({slug,title:draft.entry.title,pins,cover,active:true});
      ArticlePins.preview(get("publish-counts"),rows,inSection);
      let warning="";
      if(needsSwap&&!swap.value)warning="尚未替換。選好文章後才能寫入。";
      if(ArticlePins.counts(rows).cards.length>ArticlePins.limit)warning="精選置頂已滿，請先於置頂管理取消多出的勾選。";
      if(pins.banner&&!cover)warning="橫幅需要圖片，請回到文章設定選擇封面或加入正文圖片。";
      invalidPins=!!warning;
      get("publish-pin-warning").textContent=warning||(swap.value?"將取消「"+cards.find(e=>e.slug===swap.value).title+"」的精選置頂，保留文章及其他置頂。":"");
      specific.hidden=false;
      checkWrite();
    }
    swap.addEventListener("change",()=>sitePreview());
    for(const input of pinInputs)input.addEventListener("change",()=>sitePreview());
    const siteDialog = get("site-dialog");
    const siteTarget = get("site-target");
    const siteResult = get("site-result");
    const unsupported = "請用桌面版 Chrome 或 Edge 開啟編輯器，才能選擇網站資料夾。";
    const folderHelp = "請選擇包含 article-preview.html 和 index.html 的網站根資料夾。";
    siteTarget.replaceChildren(...targets.map(target => new Option(target.title, target.key)));
    let siteBusy = false;
    async function runSite(task) {
      if (siteBusy) return;
      siteBusy = true;
      siteResult.textContent = "正在讀取…";
      siteTarget.disabled = get("site-folder").disabled = true;
      try {
        await task();
      } catch (error) {
        siteResult.textContent = error.name === "AbortError" ? folderHelp : error.message;
      } finally {
        siteBusy = siteTarget.disabled = get("site-folder").disabled = false;
      }
    }

    async function listSiteArticles() {
      const host = get("site-entries");
      host.replaceChildren();
      get("site-fields").hidden = false;
      const current = await readTarget(root, siteTarget.value);
      for (const entry of current.entries) {
        const row = document.createElement("div");
        row.className = "library-row";
        const title = document.createElement("div");
        title.textContent = entry.title;
        const open = document.createElement("button");
        open.textContent = "開啟";
        open.addEventListener("click", () => runSite(async () => {
          const { item, original } = await readArticle(current, entry);
          const images = await readPictures(root, current.target, item.body);
          const origin = { root, key: current.target.key, slug: item.slug, original };
          if (openArticle(item, current.target, images, origin)) siteDialog.close();
          siteResult.textContent = "";
        }));
        row.append(title, open);
        host.append(row);
      }
      siteResult.textContent = "「" + root.name + "」內有 " + current.entries.length + " 篇可編輯的文章。";
    }
    get("open-site").addEventListener("click", () => {
      siteDialog.showModal();
      get("site-folder").disabled = !window.showDirectoryPicker;
      get("site-fields").hidden = !root;
      siteResult.textContent = window.showDirectoryPicker ? folderHelp : unsupported;
      if (root) runSite(listSiteArticles);
    });
    get("site-folder").addEventListener("click", () => runSite(async () => {
      root = await pickRoot("read");
      await listSiteArticles();
    }));
    siteTarget.addEventListener("change", () => runSite(listSiteArticles));
    for (const action of ["submit", "cancel"]) {
      siteDialog.addEventListener(action, event => { if (siteBusy) event.preventDefault(); });
    }

    const replaceWarning = get("replace-warning");
    const coverInput = get("publish-cover");
    let existingCover = "";
    function chosenCover() {
      return draft.entry.designDisplay?.cover ?? (coverInput.value || existingCover);
    }
    function checkWrite() {
      const needsConfirmation = !replaceWarning.hidden && !get("replace-ok").checked;
      button.disabled = busy || !state || invalidPins || needsConfirmation || get("choose-images").disabled || get("project-pick").disabled ||
        !!(state.articles && destination.value && !state.reading);
    }
    function setBusy(value) {
      busy = value;
      swap.disabled = folderButton.disabled = targetInput.disabled = destination.disabled = settings.disabled = busy;
      get("publish-attach").disabled = busy;
      checkWrite();
    }
    function reviewImages() {
      describePictures(get("publish-images"), draft.entry.body, chosenCover().trim(), draft.images);
      get("publish-attach").hidden = !get("publish-images").querySelector('[data-kind="site"]');
      get("default-cover").hidden = !chosenCover();
    }
    get("default-cover").addEventListener("click", () => {
      coverInput.value = "";
      coverInput.dispatchEvent(new Event("input"));
    });
    coverInput.addEventListener("input", () => {
      coverInput.placeholder = "留空採用正文第一張圖";
      existingCover = "";
      reviewImages();
    });
    get("replace-ok").addEventListener("change", checkWrite);
    get("publish-attach").addEventListener("click", () => get("images").click());
    document.addEventListener("editor-images", () => {
      if (dialog.open && state) {
        reviewImages();
        checkWrite();
      }
    });

    async function setSelection() {
      const article = state.entries.find(entry => entry.slug === destination.value);
      state.reading = null;
      const card = article?.card;
      const cover = card?.querySelector("img[src]")?.getAttribute("src") || "";
      existingCover = cover.startsWith("data:") ? cover : "";
      coverInput.value = existingCover ? "" : cover.startsWith("articles/") ? cover.slice("articles/".length)
        : /^https?:/i.test(cover) || !cover ? cover : "../" + cover;
      coverInput.placeholder = existingCover ? "沿用已內嵌的封面" : "留空採用正文第一張圖";
      const hub = draft.hubs.find(item => matchesProject(item, state.target));
      get("publish-featured").checked = hub ? hub.featuredArticleIds.includes(draft.entry.id) : card?.dataset.projectFeatured === "true";
      for (const input of pinInputs) input.checked = card?.getAttribute(pinAttributes[input.dataset.publishPin]) === "true";
      button.textContent = article ? "更新本機文章" : "上架新文章";
      const slug = article?.slug || draft.entry.slug;
      get("publish-effect").textContent = article ? "即將更新「" + article.title + "」" : "即將新增「" + draft.entry.title + "」";
      get("publish-path").textContent = isArticleSection(state.target.key) ? state.target.key + "/article.html?id=" + slug : state.target.key + "/articles/" + slug + ".html";
      replaceWarning.hidden = !article || article.slug === draft.entry.slug;
      get("replace-ok").checked = false;
      reviewImages();
      sitePreview(true);
      if (card) state.reading = await readFile(state.articles, article.slug + ".html");
    }

    async function loadTarget() {
      state = undefined;
      get("publish-fields").hidden = false;
      folderButton.textContent = "更換資料夾 · " + root.name;
      for (const field of [destination.parentElement, specific, settings, get("publish-review"), button]) field.hidden = true;
      if (!targetInput.value) {
        status.textContent = "請選擇要上架的專案。";
        return;
      }
      state = await readTarget(root, targetInput.value);
      destination.parentElement.hidden = get("publish-review").hidden = button.hidden = false;
      const target = state.target;
      const available = [new Option("新增文章", ""), ...state.entries.map(entry => new Option(entry.title, entry.slug))];
      destination.replaceChildren(...available);
      destination.value = state.entries.some(entry => entry.slug === draft.entry.slug) ? draft.entry.slug : "";
      settings.hidden = isArticleSection(target.key);
      await setSelection();
      status.textContent = "已選擇網站資料夾「" + root.name + "」。其他文章會保留。";
    }

    async function run(task) {
      if (busy) return;
      status.classList.remove("error");
      setBusy(true);
      try {
        await task();
      } catch (error) {
        if (error.name !== "AbortError") {
          status.classList.add("error");
          status.textContent = error.message;
          status.scrollIntoView({ block: "nearest" });
        }
      } finally {
        setBusy(false);
      }
    }

    get("open-publisher").addEventListener("click", () => {
      draft = getDraft();
      if (!draft) return;
      state = undefined;
      get("publish-fields").hidden = true;
      get("publish-article").textContent = "文章「" + draft.entry.title + "」";
      const choices = isArticleSection(draft.entry.group) ? [ArticleSections[draft.entry.group]] : projects;
      targetInput.replaceChildren(...choices.map(target => new Option(target.title, target.key)));
      const related = choices.filter(target => draft.hubs.some(hub => matchesProject(hub, target)));
      const originalTarget = choices.find(choice => choice.key === draft.openedSite?.key);
      if (originalTarget) targetInput.value = originalTarget.key;
      else if (related.length === 1) targetInput.value = related[0].key;
      else if (choices.length > 1) {
        targetInput.prepend(new Option("選擇專案", ""));
        targetInput.value = "";
      }
      folderButton.hidden = false;
      folderButton.disabled = !window.showDirectoryPicker;
      folderButton.textContent = "選擇網站資料夾";
      const info = draft.entry.designDisplay;
      const pins = info ? [draft.entry.featured && "區域精選", info.showcase && "精選置頂", info.list && "列表置頂", info.banner && "橫幅置頂"] : [];
      const labels = [draft.node, ...draft.tags.map(tag => tag.name), ...pins].filter(Boolean);
      const effect = info ? "這篇會合併到「"+choices[0].title+"」的文章資料檔。" : "這篇會寫入所選專案的閱讀頁、列表和搜尋索引。";
      get("publish-scope").textContent = (labels.length ? labels.join(" · ") + "。 " : "") + effect + "只寫入本機，公開網址需另行部署。";
      status.classList.remove("error");
      status.textContent = window.showDirectoryPicker ? folderHelp : unsupported;
      dialog.showModal();
      if (root) run(loadTarget);
    });

    dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
    dialog.querySelector('form[method="dialog"]').addEventListener("submit", event => { if (busy) event.preventDefault(); });
    folderButton.addEventListener("click", () => {
      if (!window.showDirectoryPicker) return;
      run(async () => {
        root = await pickRoot("readwrite");
        state = undefined;
        get("publish-fields").hidden = true;
        await loadTarget();
      });
    });
    targetInput.addEventListener("change", () => {
      state = undefined;
      get("publish-fields").hidden = true;
      run(loadTarget);
    });
    destination.addEventListener("change", () => run(setSelection));

    button.addEventListener("click", () => run(async () => {
      if (root.requestPermission && await root.requestPermission({ mode: "readwrite" }) !== "granted") {
        throw new Error("請允許寫入所選資料夾，再重新上架。");
      }
      const entry = state.entries.find(item => item.slug === destination.value);
      const slug = entry?.slug || draft.entry.slug;
      if (!slugPattern.test(slug) || (!entry && state.entries.some(item => item.slug === slug))) {
        throw new Error("這個網址短名已使用。請選擇要更新的文章，或在文章設定更改網址短名。");
      }
      const designDisplay = draft.entry.designDisplay;
      const origin = draft.openedSite;
      const sameSource = origin?.key === state.target.key && slug === origin.slug && await root.isSameEntry(origin.root);
      if (sameSource && (state.reading?.before ?? JSON.stringify(entry)) !== origin.original) {
        throw new Error("網站原文已被其他程式變更。請儲存編輯內容，再從網站開啟最新版本確認。");
      }
      const plan = new PicturePlan(root);
      const item = await materialize(plan, state.target, draft, chosenCover());
      let path;
      if (isArticleSection(state.target.key)) {
        const { cover, ...pins } = designDisplay;
        const display = { ...entry, ...item, slug, tags: item.tags.map(tag => tag.name), tagRanks:item.tags.map(tag=>tag.rank), featured: draft.entry.featured, pins };
        const displaced = swap.value;
        const entries = state.entries.map(row=>row.slug===displaced ? {...row,pins:{...row.pins,showcase:false}} : row);
        const index = entries.findIndex(article => article.slug === slug);
        if (index < 0) entries.push(display);
        else entries[index] = display;
        ArticlePins.validate(entries,[display]);
        await plan.publish([{ ...state.file, after:  "window."+state.target.dataName+" = " + safeJSON(entries) + ";\n" }]);
        if (displaced)document.dispatchEvent(new CustomEvent("site-pin-removed",{detail:{key:state.target.key,slug:displaced}}));
        if (sameSource) origin.original = JSON.stringify(display);
        path = state.target.key + "/article.html?id=" + slug;
      } else {
        const filename = slug + ".html";
        const file = entry ? state.reading : await readFile(state.articles, filename, true);
        if (!entry && file.before !== null) throw new Error("文章檔已存在，請在文章資料改用另一個網址短名。");
        const href = "articles/" + filename;
        const pins = Object.fromEntries(pinInputs.map(input => [input.dataset.publishPin, input.checked]));
        const projectRows=state.entries.filter(r=>r.slug!==slug).map(r=>({title:r.title,pins:{showcase:r.card.dataset.showcasePinned==="true"}}));
        ArticlePins.validate([...projectRows,{title:item.title,pins}],[],false);
        const nextIndex = updatedIndex(state, item, href, entry, get("publish-featured").checked, pins);
        const after = entry ? updatedReading(file.before, item) : readingMarkup(item, state.target);
        await plan.publish([
          { ...file, after },
          { ...state.file, after: nextIndex },
        ]);
        if (sameSource) origin.original = after;
        path = state.target.key + "/" + href;
      }
      get("publish-fields").hidden = true;
      folderButton.hidden = true;
      syncPictures(plan.references);
      get("publish-scope").textContent = "本機網站已更新，其他文章已保留。";
      status.textContent = "已寫入「" + item.title + "」。在網站資料夾開啟 " + path + "，或重新整理對應的文章列表。";
    }));
  };
})();
