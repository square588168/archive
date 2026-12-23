// Both the preview and the website writer use these same source rules.
function imageReference(source, files) {
  if (/^data:image\//i.test(source)) return { kind: "embedded", name: "內嵌圖片", data: source };
  const leaf = source.split(/[?#]/)[0].split("/").at(-1);
  let name = leaf;
  try { name = decodeURIComponent(leaf); } catch { /* Keep a literal percent sign. */ }
  if (/^https?:/i.test(source)) return { kind: "external", name: name || source };
  if (files.has(name)) return { kind: "selected", name, data: files.get(name) };
  return { kind: "site", name: name || source };
}

function describePictures(host, body, cover, files, remove, siteImages) {
  const template = document.createElement("template");
  template.innerHTML = body;
  const sources = new Set([...template.content.querySelectorAll("img[src]")].map(img => img.getAttribute("src")));
  if (!cover && !remove) cover = sources.values().next().value;
  if (cover) sources.add(cover);
  const unused = new Set(files.keys());
  host.replaceChildren();
  const labels = {
    embedded: "上架時另存為文章圖片",
    external: "沿用外部網址，閱讀時需連線",
    selected: "上架時存入 articles/assets",
    site: remove ? "沿用網站路徑，選擇同名檔可改用本機圖" : "沿用網站路徑",
    unused: "未使用，不會寫入網站",
  };
  function row(kind, name, data, source) {
    const line = document.createElement("div");
    line.className = "library-row";
    line.dataset.kind = kind;
    if (data) {
      const thumb = document.createElement("img");
      thumb.src = data;
      thumb.alt = "";
      line.append(thumb);
    }
    const text = document.createElement("div");
    const label = source === cover ? "封面 · " : "";
    text.textContent = label + name;
    const desc = document.createElement("small");
    desc.className = "hint";
    desc.textContent = labels[kind];
    if (kind === "external" || kind === "site") text.title = source;
    text.append(desc);
    line.append(text);
    if (remove && (kind === "selected" || kind === "unused")) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "取消選取";
      button.addEventListener("click", () => remove(name));
      line.append(button);
    }
    host.append(line);
  }
  for (const source of sources) {
    const { kind, name, data } = imageReference(source, files);
    if (kind === "selected") unused.delete(name);
    row(kind, name, data || siteImages?.get(source), source);
  }
  for (const name of unused) row("unused", name, files.get(name));
  if (!host.childElementCount) host.textContent = remove ? "這篇文章還沒有圖片。" : "本篇未使用圖片。";

}

function readPicture(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (standardImage.test(reader.result)) resolve(reader.result);
      else reject(new Error("請選擇 PNG、JPEG、GIF、WebP 或 AVIF 圖片。"));
    };
    reader.onerror = () => reject(new Error("無法讀取圖片「" + file.name + "」。"));
    reader.readAsDataURL(file);
  });
}

// A section reader and a project article in articles/ use different relative URLs.
function articleArea(item, hubs) {
  if (isArticleSection(item.group)) return item.group;
  const keys = hubs.filter(h=>item.projectIds.includes(h.id)).map(h=>
    h.slug==="8am-still-morning" || h.title==="8:00 AM – Still Morning" ? "8am" :
    h.title==="拉撒路計畫" ? "project-lazarus" : h.title==="灰燼之火：零" ? "ash-of-fire-zero" : h.slug);
  return keys.length===1 && ["8am","ash-of-fire-zero","project-lazarus"].includes(keys[0]) ? keys[0] : "";
}
const previousImages = {
  "00181bc414f9003fda49.png": "design/00181bc414f9003fda49.png",
  "007c36a5819fb38c0b1d.png": "design/007c36a5819fb38c0b1d.png",
  "00ce3ee3a93feff31b7d.jpg": "design/00ce3ee3a93feff31b7d.jpg",
  "01daa21555728f435e15.png": "design/01daa21555728f435e15.png",
  "0290af9fe69293adc1f3.png": "design/0290af9fe69293adc1f3.png",
  "06efce9f389c66e9bfe8.jpg": "design/06efce9f389c66e9bfe8.jpg",
  "09fcb59c8ba58ddcd4d3.png": "design/09fcb59c8ba58ddcd4d3.png",
  "0a2780115468ee05c844.png": "design/0a2780115468ee05c844.png",
  "0a2ee0b20517c4282685.jpg": "design/0a2ee0b20517c4282685.jpg",
  "0add1f5656cdbde89768.png": "design/0add1f5656cdbde89768.png",
  "0b117a0e94da1a74fc42.jpg": "design/0b117a0e94da1a74fc42.jpg",
  "0ec23a22dd1e094dc841.png": "design/0ec23a22dd1e094dc841.png",
  "0fda1920cb97afdc5e6a.jpg": "design/0fda1920cb97afdc5e6a.jpg",
  "107d1bbe4905c31032dc.png": "design/107d1bbe4905c31032dc.png",
  "1096cedb4111e51ac7ff.png": "design/1096cedb4111e51ac7ff.png",
  "10ccc7d661aceb1e65e5.png": "design/10ccc7d661aceb1e65e5.png",
  "1187916f9e99e273246f.jpg": "design/1187916f9e99e273246f.jpg",
  "11b177e757780b27a974.png": "design/11b177e757780b27a974.png",
  "1863a1c084f2d61b3a58.png": "design/1863a1c084f2d61b3a58.png",
  "18b878f82dd26df66630.png": "8am/wXppLR.png",
  "19146cdd21cab8443933.png": "design/19146cdd21cab8443933.png",
  "1983be669e2026061e45.jpg": "design/1983be669e2026061e45.jpg",
  "1998551456e9cf25b5c1.png": "design/1998551456e9cf25b5c1.png",
  "1b24ac0cb5621560f7f7.png": "design/1b24ac0cb5621560f7f7.png",
  "1c78b77f256b202b4ddf.jpg": "design/1c78b77f256b202b4ddf.jpg",
  "21fcae0b22e3090dfcd6.png": "design/21fcae0b22e3090dfcd6.png",
  "2232405763b09ce2bf04.jpg": "design/2232405763b09ce2bf04.jpg",
  "24e6273407881d5971fa.png": "design/24e6273407881d5971fa.png",
  "256a8f6bf32485a5426a.jpg": "design/256a8f6bf32485a5426a.jpg",
  "2b2658c4d46993947815.jpg": "design/2b2658c4d46993947815.jpg",
  "2cdb0232f619111535e8.png": "design/2cdb0232f619111535e8.png",
  "2fd1dacdf8548c4a5790.png": "design/2fd1dacdf8548c4a5790.png",
  "31832f60b5c5451f64d9.jpg": "design/31832f60b5c5451f64d9.jpg",
  "33d8573b7d9978d8c0f6.png": "design/33d8573b7d9978d8c0f6.png",
  "35f2ae796b512c058038.png": "design/35f2ae796b512c058038.png",
  "36cc8236123b64d1e214.png": "design/36cc8236123b64d1e214.png",
  "3c67624aef9d161e7469.png": "design/3c67624aef9d161e7469.png",
  "3ce154d016f11069bf9f.png": "design/3ce154d016f11069bf9f.png",
  "3da005ff06f50c51dbc3.png": "design/3da005ff06f50c51dbc3.png",
  "41a3e2fd29fa288e2ab9.jpg": "design/41a3e2fd29fa288e2ab9.jpg",
  "41d8eca603683379bce1.png": "8am/noPiMs.png",
  "457cdf0712ade25aae57.png": "design/457cdf0712ade25aae57.png",
  "46ce372d9ea88aaee5d5.jpg": "design/46ce372d9ea88aaee5d5.jpg",
  "488c9b4a23b48c514699.png": "project-lazarus/ulavdul.png",
  "4d961ac8efb748c2c6f2.jpg": "design/4d961ac8efb748c2c6f2.jpg",
  "516bd314cdd7f6d5ddbd.jpg": "design/516bd314cdd7f6d5ddbd.jpg",
  "517361fe9b0ed1095e7d.png": "design/517361fe9b0ed1095e7d.png",
  "520abc7efd9b61c8fa9a.png": "design/520abc7efd9b61c8fa9a.png",
  "526d738b051078f0ec6b.jpg": "design/526d738b051078f0ec6b.jpg",
  "528276f489e3ff28b593.png": "design/528276f489e3ff28b593.png",
  "5621e622ad6a9ecaf4fb.png": "design/5621e622ad6a9ecaf4fb.png",
  "57bd69eec1418d33edc8.png": "design/57bd69eec1418d33edc8.png",
  "5d9adc333e170f5f322b.png": "design/5d9adc333e170f5f322b.png",
  "679b15a059dbe59a2631.jpg": "design/679b15a059dbe59a2631.jpg",
  "6b81d9f81fa7083cc0f8.jpg": "design/6b81d9f81fa7083cc0f8.jpg",
  "6c1bad0595cf3e1a1079.jpg": "design/6c1bad0595cf3e1a1079.jpg",
  "6e4d6d0eb00aa901349c.png": "design/6e4d6d0eb00aa901349c.png",
  "6ff8a7f245b87dc00db7.jpg": "design/6ff8a7f245b87dc00db7.jpg",
  "710f7cf9ebbc0da07a58.png": "design/710f7cf9ebbc0da07a58.png",
  "71332dad54f5a9868d9e.png": "design/71332dad54f5a9868d9e.png",
  "73c2ed482ba978b0eda3.png": "design/73c2ed482ba978b0eda3.png",
  "74252d08afee93846f47.jpg": "design/74252d08afee93846f47.jpg",
  "753d60a8dba408b421ca.jpg": "design/753d60a8dba408b421ca.jpg",
  "792cbf29743bd189859d.jpg": "design/792cbf29743bd189859d.jpg",
  "798a99c9e76bbc6a0b1d.png": "design/798a99c9e76bbc6a0b1d.png",
  "7a214b07038c9bfb1b3b.jpg": "design/7a214b07038c9bfb1b3b.jpg",
  "7aba25c71889ebbe012c.png": "design/7aba25c71889ebbe012c.png",
  "7ca956181d82c159aebb.png": "design/7ca956181d82c159aebb.png",
  "7d8f0452d79735d03bbc.png": "8am/fIXoH7.png",
  "7e8002b92e784b2591cf.jpg": "design/7e8002b92e784b2591cf.jpg",
  "7f09be5b58f077d29029.gif": "design/7f09be5b58f077d29029.gif",
  "80257d5e699416434006.jpg": "design/80257d5e699416434006.jpg",
  "80567ab275f79b3371d7.png": "design/80567ab275f79b3371d7.png",
  "82ffb27cfd7b22a1b8d4.png": "design/82ffb27cfd7b22a1b8d4.png",
  "8636a759fd67f2374ffc.png": "design/8636a759fd67f2374ffc.png",
  "8daf97bf05037cf1b9f6.jpg": "design/8daf97bf05037cf1b9f6.jpg",
  "8f15d8be1b5c69d9afd7.png": "design/8f15d8be1b5c69d9afd7.png",
  "91b4e5de33b11bffafd7.png": "design/91b4e5de33b11bffafd7.png",
  "91f59306a4551c565ea2.jpg": "design/91f59306a4551c565ea2.jpg",
  "92593910f40feda5eb9f.png": "design/92593910f40feda5eb9f.png",
  "94a4d1ad3123e9545d2c.jpg": "design/94a4d1ad3123e9545d2c.jpg",
  "98d3bcd6dfb27572a1c6.png": "design/98d3bcd6dfb27572a1c6.png",
  "99c5d3e11c983520f297.jpg": "design/99c5d3e11c983520f297.jpg",
  "9ed4dab6d649bd67c245.jpg": "design/9ed4dab6d649bd67c245.jpg",
  "9f40f9368f174be2d115.png": "project-lazarus/o1yGg0w.png",
  "9f4b9c874a6baa365ed6.png": "design/9f4b9c874a6baa365ed6.png",
  "a133b6633fa316bfea68.png": "design/a133b6633fa316bfea68.png",
  "a2859f79a7b5be257ac3.jpg": "design/a2859f79a7b5be257ac3.jpg",
  "a2fddf1f2a6649ef6220.jpg": "design/a2fddf1f2a6649ef6220.jpg",
  "a3de8e8de73745f2b551.jpg": "design/a3de8e8de73745f2b551.jpg",
  "aa0004e6fe341141c775.png": "design/aa0004e6fe341141c775.png",
  "aff8d134c604be856dc5.png": "design/aff8d134c604be856dc5.png",
  "b3af7d23998427433271.png": "design/b3af7d23998427433271.png",
  "b53882e3af9335531f01.png": "design/b53882e3af9335531f01.png",
  "b7a3790de875e0804912.jpg": "design/b7a3790de875e0804912.jpg",
  "b7da07cd1fa5a4c1d842.png": "design/b7da07cd1fa5a4c1d842.png",
  "b8912d785042db96867f.png": "project-lazarus/sw4RCJn.png",
  "b8987b385cd0826a3c61.png": "design/b8987b385cd0826a3c61.png",
  "b9b4caab251d2ffb280a.png": "design/b9b4caab251d2ffb280a.png",
  "b9c862003458e0e56656.png": "design/b9c862003458e0e56656.png",
  "bc606f6d2971715a1efe.jpg": "design/bc606f6d2971715a1efe.jpg",
  "bc75b2376c7df1b51b41.png": "design/bc75b2376c7df1b51b41.png",
  "c16d03baec2f9f0d7f90.png": "design/c16d03baec2f9f0d7f90.png",
  "c5064b6191ec410c7b3a.png": "design/c5064b6191ec410c7b3a.png",
  "c5c6f5cfa35cca3213bc.jpg": "design/c5c6f5cfa35cca3213bc.jpg",
  "c695ac166c93994a86c9.png": "design/c695ac166c93994a86c9.png",
  "c8f0e53915272d03feec.png": "design/c8f0e53915272d03feec.png",
  "d798d0f9998ba7530199.gif": "design/d798d0f9998ba7530199.gif",
  "e027682f9ffa14d88429.jpg": "design/e027682f9ffa14d88429.jpg",
  "e2e327093a4818dfb1ba.jpg": "design/e2e327093a4818dfb1ba.jpg",
  "e5c1ead98a13683b4a2a.jpg": "design/e5c1ead98a13683b4a2a.jpg",
  "e6c6adaaf959e9576e6e.png": "design/e6c6adaaf959e9576e6e.png",
  "e76745876813243b46db.png": "design/e76745876813243b46db.png",
  "e76ddfd70ae969da7e34.png": "design/e76ddfd70ae969da7e34.png",
  "e80e31afed560049faee.jpg": "design/e80e31afed560049faee.jpg",
  "eb5e55876df73bff157b.jpg": "design/eb5e55876df73bff157b.jpg",
  "eb82a6800646bf62cb70.png": "design/eb82a6800646bf62cb70.png",
  "ec04e78bd5000ee5548b.png": "design/ec04e78bd5000ee5548b.png",
  "f069d00e39a3bb92578a.jpg": "design/f069d00e39a3bb92578a.jpg",
  "f0cd5c6789618cfaeb07.png": "design/f0cd5c6789618cfaeb07.png",
  "f262fae125cd58a681e8.png": "design/f262fae125cd58a681e8.png",
  "f64f8560c5033c3261e6.jpg": "design/f64f8560c5033c3261e6.jpg",
  "fa1bb169080d0a451aee.png": "8am/SvhpXR.png",
  "fe7f171c25bf30bf4707.jpg": "design/fe7f171c25bf30bf4707.jpg"
};
function articlePicturePath(key,name) {
  return (isArticleSection(key) ? "articles/" : "") + "assets/" + name;
}
function previousPicture(key,url) {
  const file = /^(?:\.\.\/){1,2}shared\/article-images\/([a-f0-9]{20}\.[a-z]+)$/i.exec(url)?.[1];
  const location = file && previousImages[file];
  if (!location || !location.startsWith(key+"/")) return url;
  return articlePicturePath(key,location.split("/")[1]);
}
// Change only image targets. Do not reserialize author HTML or BBCode.
function mapPictureSources(text, map) {
  return text.replace(/(\[img(?:=|\]))([^\[\]\r\n]+)|(<img\b(?:[^>"']|"[^"]*"|'[^']*')*?\s+src\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (all,bb,value,html,dq,sq,bare) => {
      const src = value ?? dq ?? sq ?? bare;
      const next = map(src);
      if (next===src) return all;
      const quote = dq!==undefined ? '"' : sq!==undefined ? "'" : "";
      return (bb||html)+quote+next+quote;
    });
}
async function pictureHash(blob) {
  const digest = await crypto.subtle.digest("SHA-256",await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,"0")).join("");
}
async function localPicture(key,blob) {
  const ext = /^image\/(png|jpeg|gif|webp|avif)$/i.exec(blob.type)?.[1]?.toLowerCase();
  if (!ext || !blob.size) throw Error("圖片格式不支援。");
  const digest=await pictureHash(blob);
  const name=digest.slice(0,20)+"."+ext.replace("jpeg","jpg");
  const existing=previousImages[name];
  return {key,blob,digest,name:existing?.startsWith(key+"/") ? existing.split("/")[1] : name};
}
async function savePictureFile(root,picture) {
  const {key,blob,digest,name}=picture;
  const dir=await (await (await root.getDirectoryHandle(key)).getDirectoryHandle("articles")).getDirectoryHandle("assets",{create:true});
  try {
    const file=await dir.getFileHandle(name);
    if (await pictureHash(await file.getFile())!==digest) throw Error("圖片同名但內容不同，已停止寫入："+key+"/articles/assets/"+name);
    return;
  } catch (e) { if(e.name!=="NotFoundError") throw e; }
  const file=await dir.getFileHandle(name,{create:true});
  const writer=await file.createWritable({mode:"exclusive"});
  try {
    if ((await file.getFile()).size) throw Error("圖片已由其他程式建立，請重新檢查。");
    await writer.write(blob);
    await writer.close();
    if(await pictureHash(await file.getFile())!==digest) throw Error("無法核對圖片 "+name);
  } catch(e) {
    await writer.abort().catch(()=>{});
    if (!(await file.getFile()).size) await dir.removeEntry(name).catch(()=>{});
    throw e;
  }
  return {dir,name,digest};
}
