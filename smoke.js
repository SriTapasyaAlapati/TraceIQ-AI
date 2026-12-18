import { chromium } from "playwright-core";
import fs from "node:fs";
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => console.error(e.message));
  const user = JSON.parse(fs.readFileSync(process.env.TRACEIQ_LOGIN_FILE || "demo.local.json"));
  await page.goto("http://127.0.0.1:5173");
  await page.fill("[name=email]", user.email);
  await page.fill("[name=password]", user.password);
  await page.click('button:text("Sign in")');
  await page.waitForSelector("header select");
  await page.selectOption("header select", "1440");
  await page.waitForSelector("td");
  async function shot(name) {
    await page.waitForTimeout(1000);
    await page.screenshot({ path: "docs/" + name + ".png", fullPage: true });
    console.log(
      name,
      await page
        .locator("main")
        .innerText()
        .then((x) => x.slice(0, 230)),
    );
  }
  if (process.env.TRACEIQ_CAPTURE_FAULT === "1") {
    await page.click('nav a:text("Simulator")');
    await page.selectOption('[name=scenario]', "slow-db");
    await page.click('button:text("Start simulation")');
    await page.locator("tbody tr").first().filter({ hasText: /slow-db.*complete/ }).waitFor();
    await page.getByRole('status').filter({hasText: 'Workload started'}).click();
    await page.click('nav a:text("Overview")');
  }
  await shot("overview");
  await page.click('nav a:text("Services")');
  await shot("Services");
  await page.click('nav a:text("Traces")');
  await page.getByText("Next", { exact: true }).click();
  await page.getByText("Previous", { exact: true }).click();
  await shot("Traces");
  await page.locator("td a").first().click();
  await page.waitForSelector(".water");
  if ((await page.locator(".water").count()) !== 4)
    throw Error("Missing spans");
  await page.locator(".water").filter({ hasText: "database" }).click();
  await shot("waterfall");
  for (const name of [
    "Dependencies",
    "Anomalies",
    "Simulator",
    "Evaluation",
    "Settings",
  ]) {
    await page.click('nav a:text("' + name + '")');
    if (name === "Anomalies") {
      await page.locator("details summary").first().click();
      await page.getByText(/Hybrid detector/).first().waitFor();
    }
    if (name === "Evaluation") {
      await page.getByRole("cell", { name: "hybrid", exact: true }).waitFor();
      if (await page.locator("article table").last().locator("tbody tr").count() !== 16)
        throw Error("Expected 16 test windows");
    }
    await shot(name);
  }
} finally {
  await browser.close();
}
