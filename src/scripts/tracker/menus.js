import { shift, statuses, wibNow } from "../../tracker/fields.mjs";
import { scrollPills } from "./scroll.js";

function node(tag, cls, text) {
  const el = document.createElement(tag);
  el.className = cls;
  if (text !== undefined) el.textContent = text;
  if (tag === "button") el.type = "button";
  return el;
}

// Popovers stay above the clipped calendar and inside the active modal when editing.
function menu(trigger, role, label, prepare) {
  const box = node("div","tracker-menu " + role);
  box.id = trigger.id + "-popup";
  box.popover = "auto";
  box.setAttribute("role",role);
  box.setAttribute("aria-label",label);
  trigger.setAttribute("aria-controls",box.id);
  trigger.setAttribute("aria-expanded","false");
  trigger.popoverTargetElement = box;
  (trigger.closest("dialog") || document.querySelector("#dashboard")).append(box);
  function place() {
    if (!box.matches(":popover-open")) return;
    const rect = trigger.getBoundingClientRect();
    const below = innerHeight - rect.bottom - 18;
    const above = rect.top - 18;
    box.style.minWidth = Math.min(innerWidth-24,rect.width) + "px";
    const up = below < Math.min(340,box.scrollHeight+2) && above > below;
    box.style.maxHeight = Math.max(100,up ? above : below) + "px";
    box.style.left = Math.max(12,Math.min(rect.left,innerWidth - box.offsetWidth - 12)) + "px";
    box.style.top = (up ? rect.top - 6 - box.offsetHeight : rect.bottom + 6) + "px";
    box.style.transformOrigin = up ? "bottom" : "top";
  }
  const onScroll = e => { if (!box.contains(e.target)) place(); };
  box.addEventListener("beforetoggle", event => {
    const open = event.newState === "open";
    trigger.setAttribute("aria-expanded",String(open));
    if (open) {
      prepare();
      requestAnimationFrame(place);
      window.addEventListener("resize",place);
      document.addEventListener("scroll",onScroll,true);
    } else {
      window.removeEventListener("resize",place);
      document.removeEventListener("scroll",onScroll,true);
      trigger.removeAttribute("aria-activedescendant");
    }
  });
  return box;
}

export function dropdown(select) {
  const trigger = node("button","pick");
  trigger.id = select.id + "-button";
  const label = select.getAttribute("aria-label");
  trigger.setAttribute("role","combobox");
  trigger.setAttribute("aria-haspopup","listbox");
  select.hidden = true;
  select.after(trigger);
  let cursor;
  const box = menu(trigger,"listbox",label,() => highlight(select.selectedIndex));
  const viewport = node("div","choices");
  const list = node("div","choice-list");
  viewport.append(list);
  box.append(viewport);
  const options = [...select.options].map((option,index) => {
    const item = node("div","choice",option.text);
    item.id = select.id + "-choice-" + index;
    item.setAttribute("role","option");
    if (Object.hasOwn(statuses,option.value)) item.dataset.status = option.value;
    item.onclick = () => choose(index);
    item.onpointermove = () => highlight(index,false);
    list.append(item);
    return item;
  });
  scrollPills(viewport,list);
  function highlight(index,scroll = true) {
    cursor = index;
    options.forEach((option,i) => option.classList.toggle("current",index === i));
    trigger.setAttribute("aria-activedescendant",options[index].id);
    if (scroll) requestAnimationFrame(() => {
      if (box.matches(":popover-open")) options[cursor].scrollIntoView({block:"nearest",behavior:"instant"});
    });
  }
  function sync() {
    const selected = select.selectedOptions[0];
    trigger.textContent = selected.text;
    trigger.setAttribute("aria-label",label + ", " + selected.text);
    options.forEach((item,i) => item.setAttribute("aria-selected",String(i === select.selectedIndex)));
    if (select.id === "status") trigger.dataset.status = selected.value;
  }
  function choose(index) {
    box.hidePopover();
    trigger.focus({preventScroll:true});
    if (select.selectedIndex === index) return;
    select.selectedIndex = index;
    select.dispatchEvent(new Event("change",{bubbles:true}));
  }
  let typed = "";
  let timer;
  trigger.onkeydown = event => {
    const key = event.key;
    const open = box.matches(":popover-open");
    if (key === "Tab") { if (open) box.hidePopover(); return; }
    if (open && ["Enter"," "].includes(key)) {
      event.preventDefault();
      choose(cursor);
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const letter = key.length === 1 && key !== " ";
    if (!letter && !["ArrowDown","ArrowUp","Home","End"].includes(key)) return;
    event.preventDefault();
    if (!open) box.showPopover();
    if (letter) {
      typed += key.toLowerCase();
      clearTimeout(timer);
      timer = setTimeout(() => {typed = "";},550);
      const i = options.findIndex(item => item.textContent.toLowerCase().startsWith(typed));
      if (i >= 0) highlight(i);
    } else if (key === "Home") highlight(0);
    else if (key === "End") highlight(options.length - 1);
    else highlight(Math.max(0,Math.min(options.length-1,cursor + (key === "ArrowDown" ? 1 : -1))));
  };
  select.addEventListener("change",sync);
  sync();
  return sync;
}

export function dateMenu(trigger, current, navigate) {
  let month;
  const box = menu(trigger,"dialog","Pilih tanggal",() => {
    month = current().slice(0,7) + "-01";
    draw();
  });
  const head = node("div","month-head");
  const title = node("strong","month-name");
  title.setAttribute("aria-live","polite");
  function step(by) {
    const btn = node("button","month-step",by > 0 ? "›" : "‹");
    btn.setAttribute("aria-label", by > 0 ? "Bulan berikutnya" : "Bulan sebelumnya");
    btn.onclick = () => {
      month = shift(month,by > 0 ? 32 : -1).slice(0,7) + "-01";
      draw();
    };
    return btn;
  }
  const back = step(-1), next = step(1);
  head.append(back,title,next);
  const grid = node("div","month-days");
  const foot = node("div","month-foot");
  const input = node("input","month-input");
  input.type = "date";
  input.min = "1900-01-01";
  input.max = "2200-12-31";
  input.setAttribute("aria-label","Tanggal awal");
  const apply = node("button","month-apply","Pilih");
  apply.onclick = () => { if (input.value && input.reportValidity()) choose(input.value); };
  input.onkeydown = e => { if(e.key === "Enter") apply.click(); };
  foot.append(input,apply);
  box.append(head,grid,foot);
  function choose(date) {
    box.hidePopover();
    trigger.focus({preventScroll:true});
    navigate(date);
  }
  function draw() {
    title.textContent = new Date(month).toLocaleDateString("id-ID",{month:"long",year:"numeric",timeZone:"UTC"});
    back.disabled = month <= "1900-01-01";
    next.disabled = month >= "2200-12-01";
    input.value = current();
    grid.replaceChildren();
    for (const name of ["Sen","Sel","Rab","Kam","Jum","Sab","Min"]) grid.append(node("small","",name));
    const first = (new Date(month).getUTCDay()+6)%7;
    for (let i=0;i<42;i++) {
      const date = shift(month,i-first);
      const button = node("button","month-day",String(+date.slice(8)));
      button.classList.toggle("outside",date.slice(0,7)!==month.slice(0,7));
      button.disabled = date < input.min || date > input.max;
      button.setAttribute("aria-label",date);
      button.setAttribute("aria-pressed",String(date === current()));
      if (date === wibNow().slice(0,10)) button.setAttribute("aria-current","date");
      button.onclick = () => choose(date);
      grid.append(button);
    }
  }
}
