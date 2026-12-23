// The working copy travels with the local site. Site readers never load this module.
const ArticleFolder = (() => {
  const privateName = "_Azer_Private";
  const main = "library.json";
  async function optional(promise) {
    try { return await promise; }
    catch (error) { if (error.name === "NotFoundError") return null; throw error; }
  }
  async function read(dir,name) {
    if(!dir) return null;
    const file=await optional(dir.getFileHandle(name));
    return file ? (await file.getFile()).text() : null;
  }
  async function write(dir,name,expected,text) {
    const now=await read(dir,name);
    if (now!==expected) throw Error("檔案已在別處變更，已停止寫入。請下載備份，重新開啟資料夾再合併。");
    const file=await dir.getFileHandle(name,{create:true});
    await ArticleLibrary.write(file,expected??"",text);
  }
  async function open() {
    if(!window.showDirectoryPicker) throw Error("請使用桌面版 Chrome 或 Edge，才能啟用資料夾自動儲存。");
    const root=await window.showDirectoryPicker({id:"personal-site-publisher",mode:"readwrite"});
    if(!await optional(root.getFileHandle("index.html")) || !await optional(root.getFileHandle("article-preview.html")))
      throw Error("請選擇含有 index.html 和 article-preview.html 的「網頁測試」根目錄。");
    const dir=await optional(root.getDirectoryHandle(privateName));
    const text=await read(dir,main);
    const folder={root,dir,text,cache:new Map(),session:false};
    if (text===null && dir && (await read(dir,"before-session.json")!==null || await read(dir,"previous.json")!==null))
      throw Error("找不到主檔，保護模式已停止初始化。請從 _Azer_Private 備份還原。");
    return folder;
  }
  async function initialize(folder) {
    folder.dir=await folder.root.getDirectoryHandle(privateName,{create:true});
    if (await read(folder.dir,main)!==null) throw Error("另一個分頁已建立文章庫，請重新開啟資料夾。");
  }
  // Store new local pictures once. Never require the original source drive again.
  async function encodeImages(folder,sets) {
    const out=[];
    for(const [id,map] of sets) {
      if(!map.size)continue;
      const entries=[];
      for(const [name,data] of map) {
        if(!standardImage.test(data)) throw Error("這張圖片無法儲存，請保留原圖。");
        let key=folder.cache.get(data);
        if(!key) {
          const file=new Blob([data]);
          key=(await pictureHash(file))+".img";
          const images=await folder.dir.getDirectoryHandle("images",{create:true});
          const existing=await read(images,key);
          if(existing===null) await write(images,key,null,data);
          else if(existing!==data) throw Error("私人圖片檔內容不符，未覆蓋。");
          folder.cache.set(data,key);
        }
        entries.push([name,key]);
      }
      out.push([id,entries]);
    }
    return out;
  }
  async function decodeImages(folder,sets) {
    const all=new Map();
    for(const [id,entries] of sets||[]) {
      const dir=await folder.dir.getDirectoryHandle("images");
      const map=new Map();
      for(const [name,key] of entries) {
        if(typeof name!=="string" || !/^[a-f0-9]{64}\.img$/.test(key)) throw Error("圖片索引格式錯誤。");
        const data=await read(dir,key);
        if(!data || !standardImage.test(data) || (await pictureHash(new Blob([data])))+".img"!==key)
          throw Error("工作圖片遺失或已變更。請確認整個 _Azer_Private 資料夾都已複製。");
        folder.cache.set(data,key);
        map.set(name,data);
      }
      all.set(id,map);
    }
    return all;
  }
  async function commit(folder,contents,pictures) {
    const dir=folder.dir;
    if(await read(dir,main)!==folder.text) throw Error("文章庫已在別處變更。未覆蓋檔案，請下載備份再合併。");
    const images=await encodeImages(folder,pictures);
    const data=JSON.parse(contents);
    data.workspace.images=images;
    data.workspace.writtenAt=new Date().toISOString();
    const next=JSON.stringify(data)+"\n";
    // The previous file stays intact during all writes until the final exclusive commit.
    if(folder.text!==null) {
      const names=folder.session?["previous.json"]:["before-session.json","previous.json"];
      for(const n of names) {
        const old=await read(dir,n);
        if(old!==folder.text) await write(dir,n,old,folder.text);
      }
    }
    await write(dir,main,folder.text,next);
    folder.text=next;
    folder.session=true;
  }
  return {open,initialize,decodeImages,commit};
})();

