// Stable data identifiers also support existing article-library backups.
const ArticleSections = Object.freeze({
  design: {key:"design", title:"設計與實驗", dataName:"designArticles"},
  journal: {key:"journal", title:"日常與隨筆", dataName:"journalArticles"}
});
const isArticleSection = key => Object.prototype.hasOwnProperty.call(ArticleSections,key);

// The three featured cards are independent of the unlimited section banner.
const ArticlePins = (() => {
  const limit = 3;
  const fields = ["showcase", "banner", "list"];
  const flags = p => Object.fromEntries(fields.map(k=>[k,p?.[k]===true]));
  function normalize(rows) {
    // Older exports have no banner flag. Keep the old visible slots on first read.
    const old = rows.filter(r=>typeof r.pins?.banner !== "boolean");
    if (!old.length) return rows;
    const spare = Math.max(0,limit - rows.filter(r=>r.pins?.showcase).length);
    const date = r => {
      const m = /^(\d{4})(?:[年月./-](\d{1,2})(?:[月./-](\d{1,2})日?)?)?$/.exec(r.node||"");
      return m ? Number(m[1])*10000 + Number(m[2]||0)*100 + Number(m[3]||0) : 0;
    };
    const candidates = old.filter(r=>r.featured && !r.pins?.showcase);
    const positions = new Map(candidates.map((item,i)=>[item,i]));
    candidates.sort((a,b)=>date(b)-date(a) || (date(a) ? positions.get(a)-positions.get(b) : positions.get(b)-positions.get(a)));
    const visible = new Set(candidates.slice(0,spare));
    return rows.map(r=>{
      if(typeof r.pins?.banner==="boolean") return r;
      const pins=flags(r.pins);
      pins.banner=!!(r.cover && (pins.showcase || r.featured));
      pins.showcase ||= visible.has(r);
      return {...r,pins};
    });
  }

  function counts(rows) {
    const cards=rows.filter(r=>r.pins?.showcase);
    const banners=rows.filter(r=>r.pins?.banner);
    const text=cards.length>limit ? "超出 "+(cards.length-limit)+" 格" :
      cards.length===limit ? "已滿，剩餘 0 格" : "剩餘 "+(limit-cards.length)+" 格";
    return {cards,banners,text:"精選置頂 "+cards.length+" / "+limit+" · "+text};
  }

  function validate(rows, selected=rows, design=true) {
    const {cards}=counts(rows);
    if(cards.length>limit)throw Error("精選置頂限 3 篇。目前選了 "+cards.length+" 篇（"+cards.map(r=>r.title).join("、")+"）。請先取消多出的置頂，或將要移出的文章一併勾選上架。");
    if(design) {
      const missing=selected.find(r=>r.pins?.banner && !r.cover?.trim());
      if(missing)throw Error("「"+missing.title+"」已勾選橫幅置頂，請先指定封面、插入正文圖片或取消橫幅置頂。");
    }
  }

  function preview(host,rows,design=true) {
    const {cards,banners,text}=counts(rows);
    const el=(tag,value,cls="")=>Object.assign(document.createElement(tag),{textContent:value,className:cls});
    const heading=el("strong",text);
    const grid=el("ol","","pin-slots");
    for(let i=0;i<Math.max(limit,cards.length);i++) {
      const card=cards[i];
      const li=el("li",card?.title||"空位",card?.active?"active":card?"":"empty");
      li.title=li.textContent;
      grid.append(li);
    }
    host.replaceChildren(heading,grid);
    if(!design)return;
    const summary="橫幅置頂　已選 "+banners.length+" 篇";
    if(!banners.length){host.append(el("span",summary));return}
    const details=el("details","");
    details.append(el("summary",summary));
    const names=el("ul","");
    banners.forEach(r=>names.append(el("li",r.title+(r.cover?"":"（缺少圖片）"))));
    details.append(names);
    host.append(details);
  }

  return {limit,fields,flags,normalize,counts,validate,preview};
})();
