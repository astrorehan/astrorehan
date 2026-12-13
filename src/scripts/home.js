const $ = (selector) => document.querySelector(selector);
if (/^#\/[a-z0-9-]+$/i.test(location.hash) || location.hash === "#work") {
  location.replace("/projects" + (location.hash === "#work" ? "" : location.hash));
}

const localClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", second: "2-digit",
});
function tick() {
  $("#localTime").textContent = localClock.format(new Date()) + " WIB";
}
tick();
setInterval(tick, 1000);

function paintStars() {
  const canvas = $("#stars");
  const ctx = canvas.getContext("2d");
  const { clientWidth: w, clientHeight: h } = canvas;
  const ratio = Math.min(window.devicePixelRatio, 2);
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  ctx.scale(ratio, ratio);
  let seed = 41;
  function random() {
    seed = Math.imul(16807, seed) >>> 0;
    return seed / 4294967296;
  }
  function star(x, y, radius, alpha) {
    ctx.fillStyle = "rgba(255,237,216," + alpha + ")";
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < w * h / 600; i++) {
    const x = w * random();
    const brightness = random() ** 3;
    star(x, h * random(), .24 + brightness * .76, (.15 + .69 * random()) * (x < .37 * w ? .58 : .97));
  }
  for (const [x,y,s] of [[.445,.272,6],[.526,.686,5],[.316,.85,3],[.917,.735,6],[.945,.292,4],[.185,.102,3],[.637,.126,3]]) {
    ctx.save();
    ctx.translate(w*x, h*y);
    ctx.shadowColor = "#ffad63";
    ctx.shadowBlur = s;
    star(0,0,1.2,.94);
    ctx.beginPath();
    ctx.moveTo(0,-s*1.5);
    for(let j=0; j<4; j++) {
      ctx.quadraticCurveTo(0,0,s*1.5,0);
      ctx.rotate(Math.PI/2);
    }
    ctx.fill();
    ctx.restore();
  }
}
new ResizeObserver(paintStars).observe($("#stars"));

const moons = [...document.querySelectorAll(".moon")];
function orbit(t) {
  moons.forEach((moon, i) => {
    const angle = Number(moon.dataset.angle) * Math.PI / 180 + t * .021 / (i + 1);
    const x = Math.cos(angle), y = Math.sin(angle);
    moon.style.left = (50 + x * 50) + "%";
    moon.style.top = (50 + y * 50) + "%";
    moon.style.rotate = Math.atan2(-y*moon.dataset.ry,-x*moon.dataset.rx) + "rad";
  });
}
orbit(0);

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const control = $("#motion");
let paused = reduced.matches;
let visible = true;
let elapsed = 0;
let last = 0;
let frame;
let renderSun;
let requested = false;
let shiftX = 0, shiftY = 0;
window.addEventListener("pointermove", event => {
  shiftX = event.clientX / innerWidth - .5;
  shiftY = event.clientY / innerHeight - .5;
}, { passive: true });

function animate(now) {
  frame = requestAnimationFrame(animate);
  if (now - last < 1000 / 30) return;
  elapsed += Math.min(80, now - last) / 1000;
  last = now;
  orbit(elapsed);
  renderSun?.(elapsed, shiftX, shiftY);
}
function syncMotion() {
  cancelAnimationFrame(frame);
  control.classList.toggle("is-paused", paused);
  control.setAttribute("aria-label", paused ? "Play motion" : "Pause motion");
  if (paused || !visible || document.hidden) return;
  if (!requested && !navigator.connection?.saveData) {
    requested = true;
    import("./plasma.js").then(async ({ init }) => {
      renderSun = await init($("#photo"), $("#plasma"));
    }).catch(() => { /* Keep the solar photograph on devices without WebGL. */ });
  }
  last = performance.now();
  frame = requestAnimationFrame(animate);
}
control.addEventListener("click", () => { paused = !paused; syncMotion(); });
reduced.addEventListener("change", () => { paused = reduced.matches; syncMotion(); });
document.addEventListener("visibilitychange", syncMotion);
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  syncMotion();
}).observe($(".hero"));
syncMotion();

// Soft, slowly beating intervals. No audio device is opened until the user opts in.
const audioButton = $("#audio");
let context;
audioButton.addEventListener("click", async () => {
  if (!context) {
    context = new AudioContext();
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, context.currentTime);
    gain.gain.linearRampToValueAtTime(.045, context.currentTime + 2);
    gain.connect(context.destination);
    for (const freq of [110,110.12,164.81,220,277.18,329.72]) {
      const wave = context.createOscillator();
      wave.frequency.value = freq;
      wave.connect(gain);
      wave.start();
    }
  } else if (context.state === "running") await context.suspend();
  else await context.resume();
  const enabled = context.state === "running";
  audioButton.setAttribute("aria-pressed", String(enabled));
  $("#audio-state").textContent = enabled ? "Sound on" : "Sound off";
});
