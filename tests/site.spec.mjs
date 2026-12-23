import { test, expect } from "@playwright/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { resolve } from "node:path";
import { shift, wibNow } from "../src/tracker/fields.mjs";
import { PROJECTS } from "../src/scripts/projects/content.js";

test("portfolio, project interactions, deep links and contact validation", async ({page}) => {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/");
  await expect(page.locator(".project")).toHaveCount(0);
  await expect(page.locator("#photo")).toBeVisible();
  await expect(page.locator("#motion")).toHaveAccessibleName("Play motion");
  await page.getByText("View projects").click();
  await expect(page).toHaveURL(/\/projects\/?$/);
  await expect(page.locator(".project-card")).toHaveCount(PROJECTS.length);
  await page.locator('[data-filter="demo"]').click();
  await expect(page.locator(".project:visible")).toHaveCount(5);
  await page.getByText("Scan a roof").click();
  await expect(page.locator(".roof-tip")).toBeVisible();
  await page.getByRole("button",{name:"Make it rain"}).click();
  await page.locator(".figlo-tag").last().click();
  await page.getByText("Convene",{exact:true}).click();
  await page.locator('#project-demos [data-open="petasurya"]').click();
  await expect(page.locator("#sheetTitle")).toHaveText("PetaSurya");
  await page.locator("#sheetNext").click();
  await expect(page.locator("#sheetTitle")).toHaveText("PRAKIRA");
  await page.locator(".detail-lead").click();
  await expect(page.locator("#zoomImg")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.locator("#sheet")).toBeHidden();
  await page.goto("/#/figlo");
  await expect(page.locator("#sheetTitle")).toHaveText("Figlo");
  await page.goto("/#contact");
  await page.locator(".note-btn").click();
  await expect(page.locator("#noteNameError")).toHaveText("Add your name.");
  expect(errors).toEqual([]);
});

test("award gallery, evidence and competition filters on mobile", async ({page}) => {
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.setViewportSize({width:390,height:844});
  await page.goto("/projects");
  const current = page.locator(".award-slide:visible");
  const cards = page.locator(".project-card:visible");
  const search = page.getByRole("searchbox");
  await expect(current).toContainText("ALUN");
  await current.getByText("Certificate").click();
  await expect(page.locator("#zoomImg")).toHaveAttribute("src",/alun-certificate/);
  await page.locator("#zoomImg").evaluate(img => img.decode());
  await page.keyboard.press("Tab");
  await expect(page.locator("#zoomOriginal")).toBeFocused();
  await expect(page.locator("#zoomOriginal")).toHaveAttribute("href",/alun-certificate/);
  await page.keyboard.press("Tab");
  await expect(page.locator(".zoom-close")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(current.getByText("Certificate")).toBeFocused();
  await page.getByRole("button",{name:"Next award"}).click();
  await expect(current).toContainText("BCH BLAZE 2026 · SolidCash bounty");
  await current.getByText("View project").click();
  await expect(page.locator("#sheetTitle")).toHaveText("Pusaka BCH");
  await page.locator("#sheet").getByText("Announcement").click();
  await expect(page.locator("#zoomImg")).toHaveAttribute("src",/pusaka-solidcash/);
  await page.locator("#zoomImg").evaluate(img => img.decode());
  await page.keyboard.press("Escape");
  await expect(page.locator("#sheetTitle")).toBeVisible();
  await page.locator("#sheetNext").click();
  await expect(page.locator("#sheetTitle")).toHaveText("PanenCerdas");
  await page.keyboard.press("Escape");
  await expect(page.locator("#sheet")).toBeHidden();
  await page.locator('[data-award="panencerdas"]').click();
  await expect(current).toContainText("UNITY");
  await page.keyboard.press("ArrowRight");
  await expect(current).toContainText("3rd place");
  await expect(current).toContainText("ANFORCOM");
  await page.locator('[data-filter="award"]').click();
  await expect(cards).toHaveCount(4);
  await page.locator('[data-filter="competition"]').click();
  await expect(cards).toHaveCount(PROJECTS.filter(p=>p.competition).length);
  await expect(page.locator("#petasurya")).toBeHidden();
  await search.fill("ITRUSH");
  await expect(cards.locator("h2")).toHaveText(["ALUN","Tilik Label","Nelayanku"]);
  await expect(cards.locator(".card-prize")).toHaveCount(1);
  await search.fill("panen cerdas");
  await expect(cards.locator("h2")).toHaveText("PanenCerdas");
  await cards.getByRole("link").click();
  await expect(page.locator("#sheetTitle")).toHaveText("PanenCerdas");
  await expect(page.locator(".sheet-step")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator("#sheet")).toBeHidden();
  await search.fill("zzzz");
  await page.getByRole("button",{name:"Clear filters"}).click();
  await expect(cards).toHaveCount(PROJECTS.length);
  await search.fill("WebGL2");
  await expect(cards.locator("h2")).toHaveText("ALUN");
  await page.locator('[data-filter="demo"]').click();
  await expect(page.locator(".project:visible")).toHaveCount(0);
  await search.fill("prakira");
  await expect(page.locator(".project:visible")).toHaveCount(1);
  await expect(page.getByRole("button",{name:"Make it rain"})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("all project links open a readable detail sheet with working images", async ({page}) => {
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.setViewportSize({width:360,height:800});
  await page.goto("/projects");
  for (const project of PROJECTS) {
    const card = page.locator("#" + project.slug);
    await card.scrollIntoViewIfNeeded();
    await card.locator("img").evaluate(img => img.decode());
    await card.getByRole("link").click();
    await expect(page.locator("#sheetTitle")).toHaveText(project.name);
    await page.locator(".detail-lead img").evaluate(img => img.decode());
    if (project.award) await expect(page.locator(".detail-facts")).toContainText(project.award.place);
    expect(await page.locator(".sheet-panel").evaluate(el => el.scrollWidth - el.clientWidth), project.name).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await expect(page.locator("#sheet")).toBeHidden();
  }
  expect(errors).toEqual([]);
});

test("owner login, horizontal calendar, MCP input, conflicts and logout", async ({page,request,baseURL}) => {
  const path = "/api/competitions";
  expect((await request.get(path)).status()).toBe(401);
  const login = await page.goto("/tracker");
  expect(login.headers()["cache-control"]).toContain("no-store");
  await expect(page.locator("#dashboard")).toHaveCount(0);
  await page.locator("#reveal-key").click();
  await expect(page.locator("#key")).toHaveAttribute("type","text");
  await page.locator("#reveal-key").click();
  await expect(page.locator("#key")).toHaveAttribute("type","password");
  await page.locator("[name=key]").fill("invalid");
  await page.getByText("Masuk",{exact:true}).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.locator("[name=key]").fill(process.env.TEST_OWNER);
  await page.getByText("Masuk",{exact:true}).click();
  await expect(page.locator("#dashboard")).toBeVisible();
  await expect(page.locator("#storage")).toHaveText("Spreadsheet lokal");
  const cookies = await page.context().cookies();
  expect(cookies.find(c => c.name === "tracker").httpOnly).toBe(true);
  const api = page.context().request;
  expect((await api.post(path, {headers:{origin:"https://example.org"},data:{}})).status()).toBe(403);
  const agentHeaders = {authorization:"Bearer " + process.env.TEST_AGENT};
  expect((await request.delete(path, { headers:agentHeaders, data:{} })).status()).toBe(403);
  const client = new Client({name:"check",version:"1.0"});
  const transport = new StdioClientTransport({
    command:process.execPath, args:[resolve("mcp/server.mjs")],
    env:{TRACKER_ORIGIN:baseURL,TRACKER_MCP_TOKEN:process.env.TEST_AGENT},
  });
  await client.connect(transport);
  try {
    const names = (await client.listTools()).tools.map(t => t.name).sort();
    expect(names).toEqual(["add_radar_to_tracker","analyze_radar_candidate","create_competition","draft_competition","get_radar_candidate","list_competitions",
      "radar_status","review_radar_candidate","scan_radar","search_radar","submit_radar_candidate","update_competition"]);
    const call = (name,args) => client.callTool({name,arguments:args});
    const created = await call("create_competition",{name:"Demo MCP",deadline:wibNow().slice(0,10),rules:"PDF"});
    expect(created.isError).toBeFalsy();
    const row = JSON.parse(created.content[0].text);
    expect(row.updatedBy).toBe("mcp");
    const edit = { id:row.id, version:row.version, changes:{status:"active",url:"https://example.org"} };
    expect((await call("update_competition",edit)).isError).toBeFalsy();
    expect((await call("update_competition",edit)).isError).toBe(true);
    await page.getByText("Muat ulang").click();
    await page.getByText("Demo MCP",{exact:true}).click();
    await expect(page.locator("[name=rules]")).toHaveValue("PDF");
    await expect(page.locator("[data-link=url]")).toBeVisible();
    await page.getByText("Tandai terkirim").click();
    await expect(page.locator("#status-button")).toHaveText("Terkirim");
    await page.getByText("Simpan",{exact:true}).click();
    await expect(page.locator(".tag")).toHaveText("Terkirim");
    const list = await call("list_competitions",{status:"sent"});
    expect(JSON.parse(list.content[0].text)[0].submittedAt).toBeTruthy();
    await page.setViewportSize({width:390,height:844});
    expect(await page.locator(".scroller").evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.locator("#range-button").click();
    await page.getByRole("option",{name:"30 hari"}).click();
    await expect(page.locator(".days button")).toHaveCount(30);
    await page.locator("#forward").click();
    await page.locator("#now").click();
    await page.locator(".track-name").click();
    page.once("dialog",d=>d.accept());
    await page.locator("#delete").click();
    await expect(page.locator("#empty")).toBeVisible();
    await page.locator("#add").click();
    await page.locator("[name=name]").fill("Demo browser");
    await page.getByText("Simpan",{exact:true}).click();
    await expect(page.locator(".track-name")).toHaveText("Demo browser");
    const cached = await page.reload();
    expect(cached.headers()["cache-control"]).toContain("no-store");
    expect(await cached.text()).toContain("Demo browser");
    await expect(page.locator(".track-name")).toHaveText("Demo browser");
    await page.getByText("Keluar").click();
    await expect(page.locator(".login")).toBeVisible();
    await page.context().addCookies(cookies);
    expect((await api.get(path)).status()).toBe(401);
    expect(await (await api.get("/tracker")).text()).not.toContain("Demo browser");
  } finally {
    await client.close();
  }
});

test("calendar controls stay anchored, custom menus support keyboard, and pills can be dragged", async ({ page }) => {
  await page.goto("/tracker");
  await page.fill("#key",process.env.TEST_OWNER);
  await page.locator(".login .primary").click();
  await expect(page.locator("#storage")).toHaveText("Spreadsheet lokal");
  await page.locator("#jump").click();
  await page.locator(".month-input").fill("2026-12-25");
  await page.locator(".month-apply").click();
  await expect(page.locator("#period")).toContainText("2027");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1440,1221,768,390,320]) {
    await page.setViewportSize({width,height:840});
    const coords = () => page.locator(".date-steps button").evaluateAll(els => els.map(el => {
      const r = el.getBoundingClientRect();
      return [r.x,r.y,r.width,r.height];
    }));
    const initial = await coords();
    for (const action of ["#forward","#back","#back","#forward"]) {
      await page.locator(action).click();
      expect(await coords()).toEqual(initial);
    }
    expect(await page.locator(".toolbar").evaluate(e => e.scrollWidth - e.clientWidth)).toBe(0);
  }
  await page.locator("#range-button").focus();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expect(page.locator(".days button")).toHaveCount(30);
  const viewport = page.locator(".scroller");
  expect(await viewport.evaluate(el => el.offsetHeight === el.clientHeight && el.offsetWidth === el.clientWidth)).toBe(true);
  const pill = page.locator(".scroll-pill.across");
  await expect(pill).toBeVisible();
  const rect = await pill.boundingBox();
  await page.mouse.move(rect.x + 5, rect.y + 6);
  await page.mouse.down();
  await page.mouse.move(rect.x + 85,rect.y + 6);
  await page.mouse.up();
  expect(await viewport.evaluate(el => el.scrollLeft)).toBeGreaterThan(80);
  await page.locator("#filter-button").click();
  await page.getByRole("option",{name:"Sedang jalan"}).click();
  await expect(page.locator("#filter")).toHaveValue("active");
  await page.locator("#add").click();
  await page.locator("#status-button").click();
  await page.getByRole("option",{name:"Belum mulai"}).click();
  await expect(page.locator("#status")).toHaveValue("planned");
  await page.locator("#status-button").click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#editor")).toBeVisible();
});

test("automatic refresh shows agent edits and leaves an open draft intact", async ({ page,request }) => {
  await page.clock.install();
  await page.goto("/tracker");
  await page.fill("#key",process.env.TEST_OWNER);
  await page.locator(".login .primary").click();
  await expect(page.locator("#storage")).toHaveText("Spreadsheet lokal");
  await page.locator("#add").click();
  await page.locator("[name=name]").fill("Draf pemilik");
  const result = await request.post("/api/competitions",{
    headers:{authorization:"Bearer " + process.env.TEST_AGENT},
    data:{name:"Update otomatis",deadline:wibNow().slice(0,10)},
  });
  expect(result.status()).toBe(201);
  await page.clock.fastForward(21000);
  await expect(page.locator("[name=name]")).toHaveValue("Draf pemilik");
  await page.locator("#close").click();
  await expect(page.locator(".track-name").filter({hasText:"Update otomatis"})).toBeVisible();
  const refresh = page.waitForResponse(r => r.url().endsWith("/api/competitions"));
  await page.clock.fastForward(21000);
  expect((await refresh).status()).toBe(200);
});

test("Radar: agent input, review, safe text and one tracker row per event", async ({ page,request,baseURL }) => {
  const path = "/api/radar";
  const today = wibNow().slice(0,10);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  expect((await request.get(path)).status()).toBe(401);
  expect((await request.post(path,{data:{action:"scan"}})).status()).toBe(401);
  expect((await request.get("/api/radar-cron")).status()).toBe(401);
  expect((await request.post("/mcp",{data:{}})).status()).toBe(401);
  const client = new Client({name:"check",version:"1.0"});
  await client.connect(new StdioClientTransport({
    command:process.execPath, args:[resolve("mcp/server.mjs")],
    env:{TRACKER_ORIGIN:baseURL,TRACKER_MCP_TOKEN:process.env.TEST_AGENT},
  }));
  const call = async (name,args = {}) => {
    const result = await client.callTool({name,arguments:args});
    return { isError:!!result.isError, ...JSON.parse(result.content[0].text) };
  };
  try {
    const base = { read:false, mode:"online", solo:{value:"yes",note:"Tim 1 sampai 4"}, indonesia:{value:"yes",note:"Seluruh dunia"} };
    const first = await call("submit_radar_candidate",{ ...base, url:"https://example.org/lomba/satu", name:"Lomba <img src=x onerror=alert(1)>",
      summary:"<b>Teks sumber</b>", deadline:{date:shift(today,20),time:"10:00"}, prize:{text:"$500",cash:"yes"},
      evidence:[{label:"Aturan",url:"https://example.org/lomba/satu/aturan",quote:"Solo boleh"}] });
    expect(first.created).toBe(true);
    expect((await call("submit_radar_candidate",{ ...base, url:"https://example.org/lomba/satu?utm_source=x" })).created).toBe(false);
    expect((await call("submit_radar_candidate",{ ...base, url:"https://example.org/lomba/dua", name:"Lomba Tanpa Tenggat" })).created).toBe(true);
    expect((await call("submit_radar_candidate",{ url:"javascript:alert(1)", name:"x" }).catch(() => ({isError:true}))).isError).toBe(true);
    expect((await call("search_radar",{solo:true,indonesia:true})).total).toBe(2);
    expect((await call("radar_status")).ai.ready).toBe(false);
    expect((await call("scan_radar",{query:"hackathon AI"})).isError).toBe(true);

    await page.goto("/tracker#radar");
    await page.fill("#key",process.env.TEST_OWNER);
    await page.locator(".login .primary").click();
    await expect(page.locator("#dashboard")).toBeVisible();
    await page.locator("#tab-radar").click();
    await expect(page).toHaveURL(/#radar$/);
    await expect(page.locator("#calendar")).toBeHidden();
    await expect(page.locator(".find")).toHaveCount(2);
    await expect(page.locator(".find img,.find b")).toHaveCount(0);
    const api = page.context().request;
    expect((await api.post(path,{headers:{origin:"https://example.org"},data:{action:"status"}})).status()).toBe(403);

    await page.locator('[data-quick="cash"]').click();
    await expect(page.locator(".find")).toHaveCount(1);
    await page.locator('[data-quick="cash"]').click();
    await page.locator("#radar-query").fill("zzzz");
    await page.getByRole("button",{name:"Hapus filter"}).click();
    await expect(page.locator(".find")).toHaveCount(2);
    for (const width of [1440,1221,900,768,390,320]) {
      await page.setViewportSize({width,height:840});
      expect(await page.evaluate(() => document.documentElement.scrollWidth),String(width)).toBe(width);
      for (const part of [".radar-bar",".radar-quick",".find >> nth=0"]) {
        expect(await page.locator(part).evaluate(e => e.scrollWidth - e.clientWidth),part + " " + width).toBeLessThanOrEqual(0);
      }
    }

    const second = page.locator(".find").filter({hasText:"Lomba Tanpa Tenggat"});
    await second.getByRole("button",{name:/^Lewati/}).click();
    await expect(page.locator(".find")).toHaveCount(1);
    await page.getByRole("button",{name:"Urungkan"}).click();
    await expect(page.locator(".find")).toHaveCount(2);

    await second.locator(".find-open").click();
    await expect(page.locator("#radar-detail")).toBeVisible();
    await page.locator("#radar-track").click();
    await expect(page.locator("#radar-error")).toHaveText("Isi tanggal tenggat dahulu.");
    await page.locator("#radar-deadline input").fill(shift(today,9));
    await page.locator("#radar-track").click();
    await expect(page.locator("#radar-detail")).toBeHidden();
    await expect(page.locator(".find")).toHaveCount(1);

    await page.locator(".find-open").click();
    await expect(page.locator("#radar-evidence")).toContainText("Solo boleh");
    await page.locator("#radar-note").fill("Cek tim");
    await page.locator("#radar-track").click();
    await expect(page.locator("#radar-detail")).toBeHidden();
    expect((await call("add_radar_to_tracker",{id:first.candidate.id})).created).toBe(false);
    await page.getByRole("button",{name:"Lihat di kalender"}).click();
    await expect(page.locator("#editor")).toBeVisible();
    await expect(page.locator("#editor [name=time]")).toHaveValue("10:00");
    await page.locator("#close").click();
    await expect(page.locator(".track-name").filter({hasText:"onerror"})).toHaveCount(1);
    await expect(page.locator(".track-name").filter({hasText:"Lomba Tanpa Tenggat"})).toHaveCount(1);
    const duplicate = await call("create_competition",{name:"Lomba Tanpa Tenggat",deadline:shift(today,9)});
    expect(duplicate.isError).toBe(true);
    await page.locator("#filter-button").click();
    await page.getByRole("option",{name:"Perlu tindak lanjut"}).click();
    await expect(page.locator(".track-name").filter({hasText:"onerror"})).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await client.close();
  }
});

test("Radar: scan progress, source errors and keyboard tabs", async ({ page }) => {
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/tracker");
  await page.fill("#key",process.env.TEST_OWNER);
  await page.locator(".login .primary").click();
  await expect(page.locator("#storage")).toHaveText("Spreadsheet lokal");
  const run = { id:"x", by:"owner", status:"running", startedAt:new Date().toISOString() };
  const overview = { count:0, now:wibNow(), ai:{ready:false}, sources:{
    devpost:{label:"Devpost",home:"https://devpost.com/hackathons",status:"ok",count:3},
    taikai:{label:"TAIKAI",home:"https://taikai.network/hackathons",status:"failed",error:"Situs menolak akses otomatis."},
  }};
  let polls = 0;
  await page.route("**/api/radar", async route => {
    const body = route.request().postDataJSON();
    if (body?.action === "scan") return route.fulfill({json:{started:true,run}});
    if (body?.action === "status") return route.fulfill({json:{...overview,run:++polls > 1 ? {...run,status:"done",finishedAt:new Date().toISOString()} : run}});
    return route.continue();
  });
  await page.route("**/api/radar?*", route => route.fulfill({json:{...overview,total:0,rows:[],warning:"",run:polls > 1 ? {...run,status:"done",finishedAt:new Date().toISOString()} : null}}));
  await page.locator("#tab-calendar").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#tab-radar")).toBeFocused();
  await expect(page.locator("#radar-empty")).toContainText("Belum ada hasil");
  await page.locator("#radar-scan").click();
  await expect(page.locator("#radar-scan")).toBeDisabled();
  await expect(page.locator("#radar-state")).toContainText("1 sumber gagal",{timeout:20000});
  await expect(page.locator("#radar-scan")).toBeEnabled();
  await page.locator(".radar-sources summary").click();
  await expect(page.locator("#radar-status")).toContainText("menolak akses");
  await expect(page.locator("#radar-status")).toContainText("Belum aktif");
  await page.goBack();
  await expect(page.locator("#calendar")).toBeVisible();
});

test("a link, text or screenshot fills a new entry without replacing the owner's text", async ({ page }) => {
  await page.emulateMedia({reducedMotion:"reduce"});
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("/tracker");
  await page.fill("#key",process.env.TEST_OWNER);
  await page.locator(".login .primary").click();
  await expect(page.locator("#storage")).toHaveText("Spreadsheet lokal");
  const deadline = shift(wibNow().slice(0,10),12);
  const ideas = ["Peta","Rute","Data"].map(title => ({ title, pitch:"Untuk siswa <b>SMA</b>.", fit:"Sesuai tema.", steps:["Mulai"], risk:"Waktu." }));
  const full = {
    draft:{ name:"Orbit Jam", organizer:"Orbit", project:"", status:"option", start:"", deadline, time:"18:00", announcement:"", url:"https://orbit.example/jam", rulesUrl:"", rules:"Format: Online", notes:"Hadiah: $2,000" },
    recognized:true, ideas, messages:["Tautan lomba ditemukan dari isi sumber."], uncertain:["Syarat negara"], evidence:[], fit:"check",
    reasons:[{text:"Wajib tim",good:false},{text:"Online",good:true}], shortLinks:["https://t.co/abc"], tracker:null, similar:null,
  };
  const sent = [];
  let answer = full;
  await page.route("**/api/radar", route => {
    const body = route.request().postDataJSON();
    if (body?.action !== "draft") return route.continue();
    sent.push(body);
    return answer.error ? route.fulfill({status:502,json:answer}) : route.fulfill({json:answer});
  });
  const field = name => page.locator("#entry [name=" + name + "]");
  await page.locator("#add").click();
  await page.locator("#draft-make").click();
  await expect(page.locator("#draft-error")).toHaveText("Isi tautan, teks, atau gambar dahulu.");
  await page.locator("#draft-url").fill("bukan tautan");
  await page.locator("#draft-url").press("Enter");
  await expect(page.locator("#draft-error")).toHaveText("Tautan tidak valid.");
  await field("organizer").fill("Isian saya");
  await page.locator("#draft-url").fill("x.com/orbit/status/1");
  await page.locator("#draft-ideas").check();
  await page.locator("#draft-idea").fill("Peta bintang");
  await page.locator("#draft-url").press("Enter");
  await expect(field("name")).toHaveValue("Orbit Jam");
  expect(sent[0]).toEqual({action:"draft",url:"https://x.com/orbit/status/1",ideas:true,idea:"Peta bintang"});
  await expect(field("organizer")).toHaveValue("Isian saya");
  await expect(field("deadline")).toHaveValue(deadline);
  await expect(page.locator("[data-link=url]")).toBeVisible();
  await expect(page.locator("#draft-result")).toContainText("Wajib tim");
  await expect(page.locator("#draft-result")).toContainText("tidak diganti");
  await expect(page.locator("#draft-result")).toContainText("<b>SMA</b>");
  await page.getByRole("radio",{name:/^Peta/}).check();
  await expect(field("project")).toHaveValue("Peta");
  await page.getByRole("radio",{name:/^Rute/}).check();
  await expect(field("project")).toHaveValue("Rute");
  await expect(field("notes")).toHaveValue(/^Ide proyek: Rute\n[\s\S]*Hadiah: \$2,000$/);
  expect(await field("notes").inputValue()).not.toContain("Ide proyek: Peta");
  for (const width of [1440,390,320]) {
    await page.setViewportSize({width,height:844});
    expect(await page.locator(".editor-scroll").first().evaluate(e => e.scrollWidth - e.clientWidth),String(width)).toBeLessThanOrEqual(0);
  }

  // A new answer replaces automatic text only. The default date is cleared if no deadline is known.
  answer = { ...full, ideas:[], recognized:true, draft:{...full.draft,name:"Orbit Dua",deadline:"",time:"",notes:""}, tracker:null };
  await page.locator("#draft-make").click();
  await expect(field("name")).toHaveValue("Orbit Dua");
  await expect(field("deadline")).toHaveValue("");
  await expect(field("project")).toHaveValue("");
  answer = { error:"Saldo DeepSeek habis." };
  await page.locator("#draft-make").click();
  await expect(page.locator("#draft-error")).toHaveText("Saldo DeepSeek habis.");
  await expect(field("name")).toHaveValue("Orbit Dua");
  await page.locator("#close").click();

  answer = full;
  await page.locator("#add").click();
  await expect(page.locator("#draft-url")).toHaveValue("");
  await page.locator("#draft-more summary").click();
  await page.locator("#draft-file").setInputFiles("public/icon-192.png");
  await expect(page.locator("#draft-picked")).toBeVisible();
  await page.locator("#draft-make").click();
  await expect(field("name")).toHaveValue("Orbit Jam");
  expect(sent.at(-1).image).toMatch(/^data:image\/jpeg;base64,/);
  await page.getByText("Simpan",{exact:true}).click();
  await expect(page.locator("#editor")).toBeHidden();
  const track = page.locator(".track-name").filter({hasText:"Orbit Jam"});
  await expect(track).toHaveCount(1);
  await track.click();
  await expect(page.locator("#draft")).toBeHidden();
  await expect(page.locator("#entry [name=time]")).toHaveValue("18:00");
  page.once("dialog",d => d.accept());
  await page.locator("#delete").click();
  await expect(track).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the owner sets a PIN, signs in with it, and wrong tries are locked", async ({ page,request,baseURL }) => {
  expect((await request.post("/api/pin",{data:{pin:"739164"}})).status()).toBe(401);
  await page.goto("/tracker");
  await expect(page.locator("#pin")).toHaveCount(0);
  await page.fill("#key",process.env.TEST_OWNER);
  await page.locator(".login .primary").click();
  await expect(page.locator("#dashboard")).toBeVisible();
  const api = page.context().request;
  expect((await api.post("/api/pin",{headers:{origin:"https://example.org"},data:{pin:"739164"}})).status()).toBe(403);
  expect((await api.post("/api/pin",{headers:{origin:baseURL},data:{pin:"123456"}})).status()).toBe(400);
  try {
    await page.locator("#pin-open").click();
    await page.locator("#pin-new").fill("739164");
    await page.locator("#pin-again").fill("739165");
    await page.getByText("Simpan PIN").click();
    await expect(page.locator("#pin-error")).toHaveText("Kedua PIN tidak sama.");
    await page.locator("#pin-again").fill("739164");
    await page.getByText("Simpan PIN").click();
    await expect(page.locator("#pin-done")).toContainText("PIN tersimpan");
    await page.locator("#pin-close").click();
    await page.getByText("Keluar").click();
    await expect(page.locator("#pin")).toBeVisible();
    await page.fill("#pin","739164");
    await page.locator(".login .primary").click();
    await expect(page.locator("#dashboard")).toBeVisible();
    await page.getByText("Keluar").click();
    for (let i = 0; i < 5; i++) {
      await page.fill("#pin","73917" + i);
      await page.locator(".login .primary").click();
      await expect(page.getByRole("alert")).toHaveText("PIN salah.");
    }
    await page.fill("#pin","739164");
    await page.locator(".login .primary").click();
    await expect(page.getByRole("alert")).toContainText("Terlalu banyak percobaan");
    await page.getByRole("link",{name:"Pakai kunci pemilik"}).click();
    await page.fill("#key",process.env.TEST_OWNER);
    await page.locator(".login .primary").click();
    await expect(page.locator("#dashboard")).toBeVisible();
    await expect(page).toHaveURL(/\/tracker$/);
    await page.locator("#pin-open").click();
    page.once("dialog",d => d.accept());
    await page.getByText("Hapus PIN").click();
    await expect(page.locator("#pin-done")).toContainText("PIN dihapus");
    await page.reload();
    await page.getByText("Keluar").click();
    await expect(page.locator("#key")).toBeVisible();
  } finally {
    await api.delete("/api/pin",{headers:{origin:baseURL}});
  }
});
