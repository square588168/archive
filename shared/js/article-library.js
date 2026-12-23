// Library identities are local to the backup. Resolve definitions before comparing articles.
const ArticleLibrary = (() => {
  function plan(current, incoming, normalized, newId) {
    const base = structuredClone(current);
    function mapDefinitions(list, source, equivalent, kind) {
      const mapping = new Map();
      for (const row of source) {
        const found = list.find(entry => equivalent(entry, row));
        if (found) { mapping.set(row.id, found.id); continue; }
        const id = list.some(entry => entry.id === row.id) ? newId(kind) : row.id;
        list.push(kind === "hub" ? {...row, id, featuredArticleIds: []} : {...row, id});
        mapping.set(row.id, id);
      }
      return mapping;
    }
    const nameMatch = (a,b) => normalized(a.name) === normalized(b.name);
    const tags = mapDefinitions(base.tags, incoming.tags,
      (a,b) => a.group === b.group && nameMatch(a,b), "tag");
    const nodes = Object.fromEntries(Object.keys(base.timelineNodes).map(key => [key,
      mapDefinitions(base.timelineNodes[key], incoming.timelineNodes[key], nameMatch, "node")]));
    const hubs = mapDefinitions(base.projectHubs, incoming.projectHubs,
      (a,b) => a.slug === b.slug || normalized(a.title) === normalized(b.title), "hub");
    const ids = (list, mapping) => [...new Set(list.map(id=>mapping.get(id)))];
    const featureIds = (library, id) => library.projectHubs.filter(h=>h.featuredArticleIds.includes(id)).map(h=>h.id);
    const signature = (item, features) => JSON.stringify([
      item.group, item.slug, item.title, item.source.replace(/\r\n?/g,"\n"), item.node,
      [...item.tags].sort(), item.featured, [...item.projectIds].sort(), [...features].sort(), item.designDisplay
    ]);
    const rows = incoming.items.map(original => {
      const item = {...original, tags:ids(original.tags,tags), node:original.node ? nodes[original.group].get(original.node) : "",
        projectIds:ids(original.projectIds,hubs)};
      const features = ids(featureIds(incoming, original.id),hubs);
      const matches = current.items.filter(r=>r.id===item.id || (r.group===item.group && r.slug===item.slug));
      const old = matches[0];
      const same = old && signature(old, featureIds(current,old.id))===signature(item,features);
      return {item,features,matches,old,same,replace:false};
    });
    // Ambiguous identity (ID and slug point to different rows) cannot safely be overwritten.
    const claims = new Map();
    for (const row of rows) for (const match of row.matches) claims.set(match.id,(claims.get(match.id)||0)+1);
    for (const row of rows) row.blocked = row.matches.length>1 || claims.get(row.old?.id)>1;
    const conflicts = rows.filter(r=>r.blocked || (r.old && !r.same));
    const added = rows.filter(r=>!r.old).length;
    function apply() {
      const next = structuredClone(base);
      const replaced = new Set();
      const accepted = [];
      let activeId = "";
      for (const {item,old,features,replace,blocked} of rows) {
        if (old && (!replace || blocked)) continue;
        const saved = {...item, id:old?.id ?? item.id};
        if (item.id === incoming.activeId) activeId = saved.id;
        if (old) {
          next.items[next.items.findIndex(r=>r.id===old.id)] = saved;
          replaced.add(old.id);
        } else next.items.push(saved);
        accepted.push(saved);
        for (const hub of next.projectHubs) {
          const on=features.includes(hub.id);
          if (on && !hub.featuredArticleIds.includes(saved.id)) hub.featuredArticleIds.push(saved.id);
          if (!on && old) hub.featuredArticleIds = hub.featuredArticleIds.filter(id=>id!==saved.id);
        }
      }
      return {next,replaced,accepted,activeId};
    }
    return {base,conflicts,added,apply};
  }

  async function write(handle, before, after) {
    // Re-read after acquiring the writer, including when a cloud sync changed the file.
    const stream = await handle.createWritable({mode:"exclusive"});
    try {
      if (await (await handle.getFile()).text() !== before) {
        throw Error("這份 JSON 已在其他地方修改，沒有覆蓋。請先下載本次備份，再開啟最新檔案合併。");
      }
      await stream.write(after);
      await stream.close();
    } catch (error) {
      await stream.abort().catch(()=>{});
      throw error;
    }
    if (await (await handle.getFile()).text() !== after) throw Error("寫入後核對失敗，請另下載一份備份。");
  }
  function sortTags(section, dialog, onMove) {
    const rows=()=>[...section.querySelectorAll(".tag-row")];
    const handle=row=>row.querySelector(".tag-grip");
    let drag;
    function refresh() {
      const list=rows();
      list.forEach((row,i)=>{
        const grip=handle(row);
        grip.setAttribute("aria-valuemin","1");
        grip.setAttribute("aria-valuemax",list.length);
        grip.setAttribute("aria-valuenow",i+1);
        grip.setAttribute("aria-valuetext","第 "+(i+1)+" 個，共 "+list.length+" 個標籤");
      });
    }
    function commit(row,from,to) {
      if(from===to || !section.isConnected)return;
      const target=rows()[to];
      if(!target)return;
      onMove(from,to);
      if(from<to)target.after(row);
      else target.before(row);
      refresh();
      handle(row).focus({preventScroll:true});
    }
    function draw() {
      const d=drag;
      if(!d)return;
      const distance=d.y-d.startY+dialog.scrollTop-d.scroll;
      const delta=Math.max(d.centers[0]-d.center,Math.min(d.centers.at(-1)-d.center,distance));
      d.to=d.centers.reduce((best,center,i)=>Math.abs(center-d.center-delta)<Math.abs(d.centers[best]-d.center-delta)?i:best,d.from);
      d.list.forEach((row,i)=>{
        let shift=0;
        if(i===d.from)shift=delta;
        else if(i>d.from && i<=d.to)shift=d.centers[i-1]-d.centers[i];
        else if(i<d.from && i>=d.to)shift=d.centers[i+1]-d.centers[i];
        row.style.transform="translateY("+shift+"px)";
      });
    }
    function scroll() {
      if(!drag)return;
      const rect=dialog.getBoundingClientRect();
      const step=drag.y<rect.top+44?-9:drag.y>rect.bottom-44?9:0;
      if(step && (step<0 ? drag.to>0 : drag.to<drag.list.length-1)) {
        dialog.scrollTop+=step;
        draw();
      }
      drag.frame=requestAnimationFrame(scroll);
    }
    function finish(apply) {
      const d=drag;
      if(!d)return;
      drag=null;
      cancelAnimationFrame(d.frame);
      if(d.grip.hasPointerCapture(d.pointer)) d.grip.releasePointerCapture(d.pointer);
      d.list.forEach(row=>row.style.removeProperty("transform"));
      d.row.classList.remove("dragging");
      section.classList.remove("sorting");
      document.removeEventListener("keydown",escape,true);
      window.removeEventListener("blur",cancel);
      dialog.removeEventListener("close",cancel);
      if(apply)commit(d.row,d.from,d.to);
    }
    function cancel(){finish(false)}
    function escape(e) {
      if(e.key==="Escape"){e.preventDefault();e.stopPropagation();cancel()}
    }
    for (const row of rows()) {
      const grip=handle(row);
      grip.addEventListener("keydown",e=>{
        if(drag || !["ArrowUp","ArrowDown","Home","End"].includes(e.key))return;
        e.preventDefault();
        const list=rows(),from=list.indexOf(row);
        const to=e.key==="Home"?0:e.key==="End"?list.length-1:from+(e.key==="ArrowUp"?-1:1);
        if(to>=0 && to<list.length) {
          commit(row,from,to);
          row.scrollIntoView({block:"nearest"});
        }
      });
      grip.addEventListener("pointerdown",e=>{
        if (drag || e.button!==0 || !e.isPrimary || !section.isConnected)return;
        e.preventDefault();
        const list=rows(),from=list.indexOf(row);
        const centers=list.map(r=>{const rect=r.getBoundingClientRect();return rect.top+rect.height/2;});
        grip.focus({preventScroll:true});
        grip.setPointerCapture(e.pointerId);
        drag={row,grip,list,from,to:from,centers,center:centers[from],pointer:e.pointerId,
          y:e.clientY,startY:e.clientY,scroll:dialog.scrollTop};
        row.classList.add("dragging");
        section.classList.add("sorting");
        document.addEventListener("keydown",escape,true);
        window.addEventListener("blur",cancel);
        dialog.addEventListener("close",cancel);
        drag.frame=requestAnimationFrame(scroll);
      });
      grip.addEventListener("pointermove",e=>{
        if (drag?.pointer!==e.pointerId)return;
        drag.y=e.clientY;
        draw();
      });
      grip.addEventListener("pointerup",e=>{
        if (drag?.pointer!==e.pointerId)return;
        drag.y=e.clientY;
        draw();
        finish(true);
      });
      for(const event of ["lostpointercapture","pointercancel"])grip.addEventListener(event,e=>{
        if (drag?.pointer===e.pointerId)cancel();
      });
    }
    refresh();
  }
  return {plan,write,sortTags};
})();
