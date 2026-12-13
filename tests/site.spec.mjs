import { test, expect } from "@playwright/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { resolve } from "node:path";
import { wibNow } from "../src/tracker/fields.mjs";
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
    expect(names).toEqual(["create_competition","list_competitions","update_competition"]);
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
