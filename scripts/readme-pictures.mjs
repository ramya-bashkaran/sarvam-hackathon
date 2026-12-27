// Takes the pictures in the README from a running Readora, with the ready books and guest readers.
//
//   npm install --no-save playwright && npx playwright install chromium
//   SITE=https://your-site node scripts/readme-pictures.mjs
//   SITE=https://your-site node scripts/readme-pictures.mjs compose   (only rebuilds docs/images, for free)
//
// It needs ffmpeg for the animation and ImageMagick to shrink the pictures. This uses real Sarvam credit: a few chat answers, one quiz, one word list and part of a podcast.
// It prints the ids of the guests it made, so you can delete them afterwards.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");

const SITE = process.env.SITE ?? "http://127.0.0.1:3000";
const RAW = process.env.RAW ?? ".pictures";
const OUT = "docs/images";
const PHONE = { width: 390, height: 780 };
const GARDEN = 3; // "The Selfish Giant" in The Happy Prince and Other Tales

const REPLIES = [
  "The Giant built the wall to keep the children out. But it kept spring out too. I felt a bit sorry for him.",
  "At work I stopped sharing my notes, so nobody would copy them. Soon nobody shared anything with me either.",
  "This week I will share my notes with the new person on my team, before they ask.",
];

const only = process.argv.slice(2);
const steps = { demo, listen, quiz, game, group, looks };

if (!only.length || only.includes("demo")) rmSync(join(RAW, "frames"), { recursive: true, force: true });
mkdirSync(join(RAW, "frames"), { recursive: true });
const browser = await chromium.launch({
  args: ["--autoplay-policy=no-user-gesture-required"],
  proxy: process.env.HTTPS_PROXY && !SITE.includes("127.0.0.1") ? { server: process.env.HTTPS_PROXY } : undefined,
});
/** A new guest, on a phone. */
async function reader(options = {}, pages = []) {
  const context = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 2, colorScheme: "light", ...options });
  const page = await context.newPage();
  pages.push(page);
  page.setDefaultTimeout(45_000);
  page.on("response", async (response) => {
    if (!response.url().includes("/auth/v1/signup")) return;
    const body = await response.json().catch(() => null);
    if (body?.user?.id) guests.push(body.user.id);
  });
  await page.goto(SITE);
  await page.getByRole("button", { name: "Start reading" }).click();
  await page.waitForURL("**/home");
  return page;
}

/** Opens a ready book at a chapter. */
async function open(page, book, chapter) {
  await page.goto(`${SITE}/library`);
  await page.getByRole("button", { name: book }).click();
  await page.waitForURL("**/read/*");
  await page.locator("[data-p='0']").waitFor();
  if (chapter !== undefined) {
    await page.goto(`${page.url().split("?")[0]}?chapter=${chapter}`);
    await page.locator("[data-p='0']").waitFor();
  }
  await settle(page);
}

async function settle(page, ms = 900) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(ms);
}

const shot = (page, name) => page.screenshot({ path: join(RAW, `${name}.png`) });

/** Selects the start of a paragraph, up to and including some words, as a reader would with a long press. */
async function select(page, paragraph, words) {
  await page.locator(`[data-p='${paragraph}']`).evaluate((p, words) => {
    window.scrollTo({ top: p.getBoundingClientRect().top + scrollY - 260 });
    const text = p.querySelector("span").firstChild;
    getSelection().setBaseAndExtent(text, 0, text, text.data.indexOf(words) + words.length);
  }, words);
}

/** A name and a face, so a group doesn't show the same person three times. */
async function dress(page, description) {
  await page.goto(`${SITE}/profile`);
  await page.getByLabel("Describe yourself").fill(description);
  await page.getByRole("button", { name: "Suggest an avatar" }).click();
  await page.getByText("Here's a suggestion").waitFor();
  await page.getByRole("button", { name: "Save avatar" }).click();
  await page.getByText("Avatar saved.").waitFor();
}

/** Reads on, chapter by chapter, so the reader's place moves. */
async function readOn(page, chapters) {
  for (const title of chapters) {
    // Reach the end and let the place save before moving on.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await settle(page, 2500);
    await page.getByRole("button", { name: "Next chapter" }).click();
    await page.getByRole("heading", { level: 1, name: title }).waitFor();
    await settle(page);
  }
}

/** The main flow, also saved as numbered frames for the animation. */
async function demo(newReader) {
  const page = await newReader();
  const list = [];
  const frame = async (part, ms) => {
    const file = `${String(list.length).padStart(3, "0")}.png`;
    await page.screenshot({ path: join(RAW, "frames", file) });
    list.push({ file, part, ms });
    writeFileSync(join(RAW, "frames", "list.json"), JSON.stringify(list, null, 1));
  };
  const type = async (label, text) => {
    const box = page.getByLabel(label);
    for (let end = 12; end < text.length; end += 16) {
      await box.fill(text.slice(0, end));
      await frame("talk", 90);
    }
    await box.fill(text);
    await frame("talk", 500);
  };

  await page.goto(`${SITE}/library`);
  await page.getByRole("heading", { name: "Ready to read" }).waitFor();
  await settle(page);
  await frame("read", 1100);
  await open(page, /The Happy Prince/, GARDEN);
  await page.waitForTimeout(500);
  await shot(page, "read");
  await frame("read", 1500);

  await select(page, 8, "it was still winter.");
  await page.getByRole("button", { name: "Explain" }).waitFor();
  await page.waitForTimeout(300);
  await frame("ask", 1100);
  await page.getByRole("button", { name: "Explain" }).click();
  await page.locator(".source").first().waitFor();
  await settle(page);
  await shot(page, "ask");
  await frame("ask", 2300);
  await page.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Talk it through" }).click();
  await page.getByRole("button", { name: "Talk by typing" }).click();
  await page.getByLabel("Your reply").waitFor();
  await settle(page);
  await frame("talk", 1800);
  for (const [i, reply] of REPLIES.entries()) {
    const before = await page.locator(".message").count();
    if (!(await page.getByLabel("Your reply").isVisible())) break;
    if (i === 0) await type("Your reply", reply);
    else await page.getByLabel("Your reply").fill(reply);
    await page.getByRole("button", { name: "Send" }).click();
    await page.waitForFunction((n) => {
      const all = document.querySelectorAll(".message");
      return all.length >= n + 2 && !all[all.length - 1].textContent.includes("Thinking");
    }, before);
    await settle(page, 1500);
    if (i === 1) await shot(page, "talk");
    await frame("talk", 1700);
  }

  const finish = page.getByRole("button", { name: /^Finish/ });
  if (await finish.isVisible()) await finish.click();
  await page.getByRole("button", { name: "Keep this card" }).waitFor({ timeout: 90_000 });
  await settle(page);
  await frame("keep", 1800);
  await page.getByRole("button", { name: "Keep this card" }).click();
  await page.getByRole("link", { name: "See your card" }).click();
  await page.waitForURL("**/library/cards/**");
  await settle(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await shot(page, "card");
  await frame("keep", 2800);
  await page.screenshot({ path: join(RAW, "card-full.png"), fullPage: true });
}

async function listen(newReader) {
  const page = await newReader();
  await open(page, /The Happy Prince/, GARDEN);
  await page.getByRole("button", { name: "Listen first" }).click();
  await page.getByRole("button", { name: "Make the episode" }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click({ timeout: 120_000 });
  await page.getByText(/is speaking, part 2 of/).waitFor({ timeout: 90_000 });
  await settle(page);
  await page.locator(".panel").evaluate((panel) => [panel, ...panel.querySelectorAll("*")].forEach((e) => (e.scrollTop = 0)));
  await page.waitForTimeout(200);
  await shot(page, "listen");
  await page.getByRole("button", { name: "Pause" }).click();
}

async function quiz(newReader) {
  const page = await newReader();
  await open(page, /The Happy Prince/, GARDEN);
  await page.getByRole("button", { name: "Take the quiz" }).click();
  await page.getByRole("button", { name: "Start the quiz" }).click();
  await page.getByText(/Question 1 of/).waitFor({ timeout: 90_000 });
  for (let i = 0; i < 5; i++) {
    const options = page.locator(".options button");
    if (await options.count()) {
      await options.first().click();
      await page.getByRole("button", { name: /Next question|See your score/ }).waitFor();
      await settle(page);
      await page.screenshot({ path: join(RAW, `quiz-${i + 1}.png`) });
      await page.getByRole("button", { name: /Next question|See your score/ }).click();
    } else break;
    await page.waitForTimeout(500);
  }
}

async function game(newReader) {
  const page = await newReader();
  await open(page, /The Happy Prince/, GARDEN);
  await page.goto(`${SITE}/play`);
  await page.getByRole("link", { name: /^Play / }).first().waitFor();
  await settle(page);
  await shot(page, "games");
  await page.getByRole("link", { name: "Play Memory Match" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await page.locator(".match-cards").waitFor({ timeout: 90_000 });
  await page.locator(".match-cards button").nth(0).click();
  await page.locator(".match-cards button").nth(5).click();
  await page.waitForTimeout(350);
  await shot(page, "game");
}

async function group(newReader) {
  const asha = await newReader({ permissions: ["clipboard-read", "clipboard-write"] });
  await dress(asha, "Long black hair, round glasses, mustard clothes and a mint background");
  await open(asha, /The Happy Prince/, 1);
  await asha.goto(`${SITE}/community/new`);
  await asha.getByLabel("Group name").fill("Sunday story club");
  await asha.getByLabel("Your name in the group").fill("Asha");
  await asha.getByLabel("They can also follow me").check();
  await asha.getByRole("button", { name: "Start the group" }).click();
  await asha.getByRole("button", { name: "Invite people" }).waitFor();
  const home = asha.url();
  await asha.getByRole("button", { name: "Invite people" }).click();
  await asha.getByText("Link copied.").waitFor();
  const link = await asha.evaluate(() => navigator.clipboard.readText());

  const friends = [
    ["Kavin", "Short curly black hair, teal clothes and a sand background", ["The Nightingale and the Rose", "The Selfish Giant"], "The Swallow kept saying one more night. I think he had already decided to stay."],
    ["Meera", "Grey hair in a bun, square glasses, coral clothes and a sky background", ["The Nightingale and the Rose"], "I like that the lead heart would not melt."],
  ];
  await Promise.all(friends.map(async ([name, looks, chapters, thought]) => {
    const friend = await newReader();
    await dress(friend, looks);
    await friend.goto(link);
    await friend.getByLabel("Your name in the group").fill(name);
    await friend.getByRole("button", { name: "Join the group" }).click();
    await friend.waitForURL(home);
    await friend.getByRole("link", { name: "Read", exact: true }).click();
    await friend.locator("[data-p='0']").waitFor();
    await friend.getByRole("link", { name: /^Discuss in/ }).click();
    await friend.getByLabel("Your thoughts").fill(thought);
    await friend.getByRole("button", { name: "Post" }).click();
    await friend.getByText(thought).waitFor();
    await friend.goto(home);
    await friend.getByRole("link", { name: "Read", exact: true }).click();
    await friend.locator("[data-p='0']").waitFor();
    await readOn(friend, chapters);
  }));
  await asha.goto(home);
  await asha.getByRole("link", { name: "Read", exact: true }).click();
  await asha.locator("[data-p='0']").waitFor();
  await readOn(asha, ["The Nightingale and the Rose", "The Selfish Giant"]);
  await asha.goto(home);
  await asha.getByText("Meera").first().waitFor();
  await settle(asha);
  await asha.screenshot({ path: join(RAW, "group-full.png"), fullPage: true });
  await asha.getByRole("heading", { name: "Readers" }).evaluate((h) => window.scrollTo(0, h.getBoundingClientRect().top + scrollY - 330));
  await asha.waitForTimeout(300);
  await shot(asha, "group");
}

/** The same page in every genre. */
async function looks(newReader) {
  const page = await newReader({ viewport: { width: 360, height: 420 } });
  await open(page, /The Happy Prince/, GARDEN);
  for (const look of ["scifi", "fantasy", "romance", "horror", "children", "study", "mystery", "history", "general"]) {
    await page.getByRole("button", { name: "Display" }).click();
    await page.getByLabel("Look for this book").selectOption(look);
    await page.getByRole("button", { name: "Close" }).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page);
    await shot(page, `look-${look}`);
    writeFileSync(join(RAW, `bee-${look}.svg`), await page.locator(".chapter-head .bee").evaluate((bee) => bee.outerHTML));
  }
}

/** Turns the raw pictures into the ones in the README, using the site's own fonts. */
async function compose() {
  mkdirSync(OUT, { recursive: true });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })).newPage();
  await page.goto(SITE);
  const png = (name) => `data:image/png;base64,${readFileSync(join(RAW, `${name}.png`)).toString("base64")}`;
  const bee = (look) => readFileSync(join(RAW, `bee-${look}.svg`), "utf8");
  const draw = async (html, file, options) => {
    await page.evaluate((html) => { document.body.innerHTML = html; document.body.style.cssText = "margin:0;background:none"; document.documentElement.style.background = "none"; }, html);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every((image) => image.complete));
    await page.locator("#picture").screenshot({ path: file, omitBackground: true, ...options });
    if (file.startsWith(OUT)) execFileSync("convert", [file, "-strip", "+dither", "-colors", "255", `PNG8:${file}`]);
  };
  const style = `<style>
    #picture { box-sizing: border-box; font-family: var(--font-ui); }
    #picture h1, #picture b { font-family: var(--font-display); }
    #picture svg.bee { display: block; width: 100%; height: auto; animation: none; }
    .phone { box-sizing: border-box; display: block; border: 9px solid #24323a; border-radius: 40px; background: #24323a; }
  </style>`;

  // Banner. A shelf of bees, one for each genre.
  const perch = [["scifi", 0, 30], ["romance", 1, 0], ["fantasy", 2, 26], ["children", 3, 4], ["general", 4, 34], ["mystery", 5, 4], ["study", 6, 28], ["history", 7, 0], ["horror", 8, 30]];
  for (const [mode, c] of [["light", { bg: "#ffe08a", sun: "#ffd15c", ink: "#24323a", sub: "#5c3a00" }], ["dark", { bg: "#1c2624", sun: "#2a3835", ink: "#ffd75e", sub: "#e6edeb" }]]) {
    await draw(`${style}<div id="picture" style="position:relative;width:1280px;height:430px;overflow:hidden;border-radius:28px;background:${c.bg};text-align:center;--ink:${mode === "light" ? "#24323a" : "#e6edeb"}">
      <i style="position:absolute;left:50%;top:150px;width:1500px;height:1500px;margin-left:-750px;border-radius:50%;background:${c.sun}"></i>
      <h1 style="position:relative;margin:0;padding-top:38px;font-size:128px;line-height:1;font-weight:700;color:${c.ink}">Readora</h1>
      <p style="position:relative;max-width:none;margin:4px 0 0;font-size:34px;font-weight:600;color:${c.sub}">Read. Understand. Remember. Together.</p>
      ${perch.map(([look, i, lift]) => `<div style="position:absolute;left:${28 + i * 137}px;bottom:${22 + lift}px;width:128px">${bee(look)}</div>`).join("")}
    </div>`, join(OUT, `banner-${mode}.png`));
  }

  // Screens, each in a plain phone.
  for (const [name, raw] of [["read", "read"], ["listen", "listen"], ["ask", "ask"], ["card", "card"], ["quiz", "quiz-1"], ["group", "group"]]) {
    await draw(`${style}<div id="picture" style="display:inline-block"><img class="phone" width="330" src="${png(raw)}"></div>`, join(OUT, `screen-${name}.png`));
  }

  // The chapter heading in all eight genres.
  const looks = [["scifi", "Science fiction"], ["fantasy", "Fantasy"], ["romance", "Romance"], ["horror", "Horror"], ["children", "Children's"], ["study", "Study and health"], ["mystery", "Mystery and thriller"], ["history", "History"]];
  await draw(`${style}<div id="picture" style="display:grid;grid-template-columns:repeat(4,1fr);gap:14px;width:1240px;padding:18px;border-radius:24px;background:#24323a">
    ${looks.map(([look, name]) => `<div><div style="height:226px;border-radius:14px;background:url(${png(`look-${look}`)}) 0 -46px / 100% auto"></div><p style="margin:8px 4px 0;font-size:21px;font-weight:600;color:#fff">${name}</p></div>`).join("")}
  </div>`, join(OUT, "genres.png"));

  // The animation: the frames from the main flow, with the step beside them.
  const parts = [["read", "Read", "Open a book. The page and the bee dress for it."], ["ask", "Ask", "Pick a passage. BookieBee answers from the book and links to the lines."], ["talk", "Talk", "Finish the chapter, then talk it through."], ["keep", "Keep", "The talk becomes a card to remember, with your own example."]];
  const frames = JSON.parse(readFileSync(join(RAW, "frames", "list.json"), "utf8"));
  const folder = join(RAW, "film");
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  let film = "";
  for (const { file, part, ms } of frames) {
    await draw(`${style}<div id="picture" style="display:flex;align-items:center;gap:56px;width:900px;height:680px;padding:0 60px;background:#ffe08a;color:#24323a;--ink:#24323a">
      <ol style="flex:1;display:grid;gap:14px;margin:0;padding:0;list-style:none">
        <li style="width:120px">${bee(part === "read" ? "general" : "children")}</li>
        ${parts.map(([key, name, text]) => `<li style="padding:12px 18px;border-radius:16px;${key === part ? "background:#fff" : "opacity:.55"}"><b style="font-size:32px;line-height:1.1">${name}</b>${key === part ? `<p style="margin:2px 0 0;font-size:20px;line-height:1.4">${text}</p>` : ""}</li>`).join("")}
      </ol>
      <img class="phone" width="316" src="${png(`frames/${file.replace(".png", "")}`)}">
    </div>`, join(folder, file), { omitBackground: false });
    film += `file '${file}'\nduration ${ms / 1000}\n`;
  }
  writeFileSync(join(folder, "film.txt"), `${film}file '${frames.at(-1).file}'\n`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-i", join(folder, "film.txt"), "-vf", "scale=1080:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", "-fps_mode", "vfr", "-loop", "0", join(OUT, "demo.gif")]);
}

const guests = [];
const results = await Promise.all(Object.entries(steps).filter(([name]) => !only.length || only.includes(name)).map(async ([name, step]) => {
  const pages = [];
  const newReader = async (options) => reader(options, pages);
  let ok = true;
  try {
    await step(newReader);
    console.log("done   ", name);
  } catch (error) {
    ok = false;
    console.log("stopped", name, error.message.split("\n").slice(0, 4).join(" "));
    for (const [i, page] of pages.entries()) await page.screenshot({ path: join(RAW, `stopped-${name}-${i}.png`) }).catch(() => {});
  }
  for (const page of pages) await page.context().close();
  return ok;
}));
if (results.every(Boolean) && (!only.length || only.includes("compose"))) await compose();
await browser.close();
console.log("guests ", guests.join(" "));
process.exitCode = results.every(Boolean) ? 0 : 1;
