// Keep native scrolling, wheel, touch and keyboard behavior. Only draw the thumbs.
export function scrollPills(viewport, content, horizontal = false) {
  const page = viewport === document.documentElement;
  const frame = page ? document.body : viewport.parentElement;
  const updates = [];
  for (const x of horizontal ? [false,true] : [false]) {
    const pill = document.createElement("span");
    pill.className = "scroll-pill " + (x ? "across" : "down") + (page ? " page-pill" : "");
    pill.setAttribute("aria-hidden","true");
    pill.hidden = true;
    frame.append(pill);
    const position = x ? "scrollLeft" : "scrollTop";
    const coordinate = x ? "clientX" : "clientY";
    let ratio;
    let drag;
    let timer;
    function update() {
      const size = x ? viewport.clientWidth : viewport.clientHeight;
      const total = x ? viewport.scrollWidth : viewport.scrollHeight;
      pill.hidden = !size || total <= size;
      if (pill.hidden) return;
      const track = Math.max(0,size - (horizontal ? 18 : 8));
      const thumb = Math.min(track, x ? 116 : 86, Math.max(30,track * size / total));
      ratio = (track - thumb) / (total - size);
      pill.style[x ? "width" : "height"] = thumb + "px";
      pill.style.transform = (x ? "translateX(" : "translateY(") + Math.round(viewport[position] * ratio) + "px)";
    }
    function scroll() {
      update();
      pill.classList.add("moving");
      clearTimeout(timer);
      timer = setTimeout(() => pill.classList.remove("moving"),850);
    }
    pill.onpointerdown = event => {
      if (event.button !== 0 || !ratio) return;
      event.preventDefault();
      pill.setPointerCapture(event.pointerId);
      drag = { start:event[coordinate], offset:viewport[position] };
    };
    pill.onpointermove = event => {
      if (!drag || !ratio) return;
      viewport.scrollTo({[x ? "left" : "top"]: drag.offset + (event[coordinate] - drag.start) / ratio, behavior:"instant"});
    };
    pill.onlostpointercapture = () => { drag = null; };
    (page ? document : viewport).addEventListener("scroll",scroll,{passive:true});
    updates.push(update);
  }
  viewport.classList.add("pill-scroll");
  const refresh = () => updates.forEach(fn => fn());
  const observer = new ResizeObserver(refresh);
  observer.observe(viewport);
  observer.observe(content);
  if (viewport instanceof HTMLTextAreaElement) viewport.addEventListener("input",refresh);
  window.addEventListener("resize",refresh);
  refresh();
}
