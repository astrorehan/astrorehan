const $ = (selector, root = document) => root.querySelector(selector);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Replays a class whose animation should run again, like the sun's nudge.
function replay(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

function bindContact() {
  // The address is put together here so it isn't sitting in the page for scrapers.
  const mail = $(".contact-mail");
  const address = `${mail.dataset.mailUser}@${mail.dataset.mailDomain}`;
  mail.href = `mailto:${address}`;
  mail.textContent = address;

  const scene = $("#noteScene");
  const form = $("#note");
  const phrase = $("#notePhrase");
  const status = $("#noteStatus");
  const fields = { name: form.elements.name, email: form.elements.email, message: form.elements.message };
  const opened = performance.now();
  let tried = false;
  let busy = false;

  const problems = () => {
    const errors = {};
    const email = fields.email.value.trim();
    if (!fields.name.value.trim()) errors.name = "Add your name.";
    if (!email) errors.email = "Add an email I can reply to.";
    else if (!EMAIL.test(email)) errors.email = "That email looks incomplete.";
    if (!fields.message.value.trim()) errors.message = "Write a few words about it.";
    return errors;
  };

  const showProblems = (errors) => {
    Object.entries(fields).forEach(([key, input]) => {
      const text = errors[key] || "";
      input.closest(".field").classList.toggle("is-invalid", Boolean(text));
      input.setAttribute("aria-invalid", String(Boolean(text)));
      $(`#${input.id}Error`).textContent = text;
    });
  };

  const say = (html, isError = false) => {
    status.innerHTML = html;
    status.classList.toggle("is-error", isError);
  };

  // The sun rises with the note: a name, a reply address, then the message as it grows.
  const rise = () => {
    const filled =
      (fields.name.value.trim() ? 1 : 0) +
      (EMAIL.test(fields.email.value.trim()) ? 1 : 0) +
      Math.min(1, fields.message.value.trim().length / 80);
    scene.style.setProperty("--rise", (filled / 3).toFixed(3));
  };

  // Each topic has its own line, and its own question in the message box.
  const setTopic = (input) => {
    phrase.replaceChildren(
      ...input.dataset.phrase.split(" ").flatMap((word, i) => {
        const span = document.createElement("span");
        span.className = "w";
        span.style.setProperty("--i", i);
        span.textContent = word;
        return i ? [" ", span] : [span];
      })
    );
    fields.message.placeholder = input.dataset.ask;
    replay(scene, "is-nudged");
  };

  form.addEventListener("change", (e) => {
    if (e.target.name === "topic") setTopic(e.target);
  });

  form.addEventListener("input", () => {
    scene.classList.remove("is-sent");
    rise();
    if (tried) showProblems(problems());
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (busy) return;
    tried = true;
    const errors = problems();
    showProblems(errors);
    const first = Object.keys(errors)[0];
    if (first) {
      fields[first].focus();
      return;
    }

    busy = true;
    form.classList.add("is-busy");
    say("Sending…");
    const data = Object.fromEntries(new FormData(form));
    data.elapsed = Math.round(performance.now() - opened);
    try {
      const response = await fetch(form.action, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(data),
      });
      const result = await response.json().catch(() => ({}));
      if (response.ok && result.ok) {
        const to = fields.email.value.trim();
        fields.message.value = "";
        scene.style.setProperty("--rise", "1");
        replay(scene, "is-sent");
        say("");
        status.textContent = `Sent. I'll write back to ${to}.`;
      } else if (result.errors) {
        showProblems(result.errors);
        say("");
      } else {
        throw new Error(result.error || `HTTP ${response.status}`);
      }
    } catch (err) {
      say(`Couldn't send it just now. Email me at <a href="mailto:${address}">${address}</a> instead.`, true);
    } finally {
      busy = false;
      form.classList.remove("is-busy");
    }
  });

  rise();
}

bindContact()
