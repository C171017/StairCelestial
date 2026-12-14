// Run with Playwright available to Node. Do not take screenshots while sampling.
// node scripts/check-startup.cjs https://c171017.com/ desktop 2
const { chromium } = require("playwright");
const [url = "http://localhost:3000/", profile = "desktop", count = "2"] = process.argv.slice(2);
const phone = profile === "phone";

function observeStartup() {
  // Reuse the arrangement seed from the original performance probes.
  const random = crypto.getRandomValues.bind(crypto);
  crypto.getRandomValues = array => {
    if (array instanceof Uint32Array && array.length === 1) {
      array[0] = 8;
      return array;
    }
    return random(array);
  };

  const trace = window.startupTrace = { phases: {}, frames: [], tasks: [], done: false };
  new PerformanceObserver(list => {
    for (const task of list.getEntries()) trace.tasks.push([task.startTime, task.duration]);
  }).observe({ entryTypes: ["longtask"] });

  let lastFrame, lastCallback;
  function tick(time) {
    const now = performance.now();
    const phase = document.querySelector("main")?.dataset.introPhase;
    if (phase) trace.phases[phase] ??= now;
    if (lastFrame !== undefined) trace.frames.push([now, time - lastFrame, now - lastCallback]);
    lastFrame = time;
    lastCallback = now;
    if (now - trace.phases.active >= 2100) trace.done = true;
    else requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

async function main() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const context = await browser.newContext({
      viewport: phone ? { width: 390, height: 844 } : profile === "wide" ? { width: 1440, height: 900 } : { width: 682, height: 845 },
      isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 3 : 2,
      reducedMotion: profile === "reduced" ? "reduce" : "no-preference",
    });
    await context.addInitScript(observeStartup);
    for (let i = 0; i < Number(count); i++) {
      const page = await context.newPage();
      page.on("pageerror", error => { console.error(error); process.exitCode = 1; });
      if (profile === "late") await page.route("**/models/doors/*", async route => {
        await new Promise(resolve => setTimeout(resolve, 3500));
        await route.continue();
      });
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.startupTrace.done, null, { timeout: 45000, polling: 150 });
      const { phases, frames, tasks } = await page.evaluate(() => window.startupTrace);
      const { awaitClick: start, active } = phases;
      if (start === undefined && profile !== "reduced") throw new Error("Missing eye handoff");
      const samples = frames.filter(([now]) => now > (start ?? active) && now <= active + 2000);
      const gaps = samples.map(row => row[1]).sort((a, b) => a - b);
      const tasksDuringMotion = tasks.filter(([time]) => time >= (start ?? active) && time < active + 2000);
      console.log(JSON.stringify({
        url, profile, visit: i + 1, handoffMs: Math.round(start ?? active), activeMs: Math.round(active),
        frames: gaps.length, p95Ms: +gaps[Math.floor(gaps.length * 0.95)].toFixed(1),
        worstFrameMs: +gaps.at(-1).toFixed(1), worstCallbackGapMs: +Math.max(...samples.map(row => row[2])).toFixed(1),
        over34Ms: gaps.filter(dt => dt > 34).length, longTasksDuringMotion: tasksDuringMotion.length,
        longestLoadingTaskMs: Math.max(0, ...tasks.filter(([time]) => time < (start ?? active)).map(row => row[1])),
      }));
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
