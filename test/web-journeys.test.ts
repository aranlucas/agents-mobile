import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { appendFileSync, readFileSync } from "node:fs";
import { get } from "node:http";
import type { Server } from "node:net";
import { createProxyServer } from "portless";
import { chromium, type Page } from "playwright-core";
import { beforeAll, expect, it } from "vitest";

const { AGENTS_VERIFY_RUN: run, AGENTS_EVIDENCE: evidence } = process.env;
const host = "127.0.0.1";
const hostname = "verify.agents.localhost";
let origin: string;

if (run) {
  beforeAll(async () => {
    const root = run;
    const pid = process.pid;

    const started = execFileSync("ps", ["-p", String(pid), "-o", "lstart="], {
      encoding: "utf8",
    }).trim();

    if (!started) throw new Error("Cannot identify journey worker");

    function record(port: number) {
      appendFileSync(root + "/ports", JSON.stringify({ root, pid, started, port }) + "\n");
    }

    function listener(server: Server) {
      const address = server.address();

      if (!(address instanceof Object)) throw new Error("Missing TCP listener");
      const { port } = address;
      record(port);
      expect(address.address).toBe(host);

      const sockets = execFileSync(
        "lsof",
        ["-nP", "-a", "-p", String(pid), "-iTCP:" + port, "-sTCP:LISTEN", "-Fn"],
        { encoding: "utf8" },
      );

      expect(sockets.split("\n")).toContain(`p${pid}`);
      expect(sockets.split("\n")).toContain(`n${host}:${port}`);

      return port;
    }

    record(0);
    const { preview } = await import("vite");

    const site = await preview({
      configFile: false,
      root,
      envDir: false,
      build: { outDir: "site" },
      preview: { host, port: 0, strictPort: true, allowedHosts: [hostname] },
    });

    let proxy: Server | undefined;

    const close = async () => {
      if (proxy?.listening) proxy.close();
      await site.close();
    };

    try {
      const backend = listener(site.httpServer);

      proxy = createProxyServer({
        proxyPort: 0,
        getRoutes: () => [{ hostname, port: backend, pid }],
      });
      proxy.listen(0, host);
      await once(proxy, "listening");
      const port = listener(proxy);
      origin = `http://${hostname}:${port}`;

      const request = get({
        host,
        port,
        headers: { Host: `${hostname}:${port}` },
        signal: AbortSignal.timeout(10000),
      });

      const [response] = await once(request, "response");
      expect(response.statusCode).toBe(200);
      expect(response.headers["x-portless"]).toBeTruthy();
      let html = "";
      response.setEncoding("utf8");

      for await (const chunk of response) html += chunk;
      expect(html).toBe(readFileSync(root + "/site/index.html", "utf8"));
      console.log("Verified", origin, "backend", backend, "worker", pid);

      return close;
    } catch (error) {
      await close();
      throw error;
    }
  });
}

function journey(name: string, drive: (page: Page) => Promise<void>) {
  it.runIf(run)(name, async () => {
    if (!evidence) throw new Error("Missing evidence directory");

    const browser = await chromium.launch({
      args: [
        "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE *.localhost, EXCLUDE 127.0.0.1",
      ],
    });

    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        colorScheme: "light",
        serviceWorkers: "block",
      });

      const errors: string[] = [];
      page.setDefaultTimeout(10_000);
      await page.context().tracing.start({ screenshots: true, snapshots: true });
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error" && !message.location().url.endsWith("/favicon.ico"))
          errors.push(message.text());
      });
      await page.route("**/*", (route) => {
        const url = route.request().url();

        if (new URL(url).origin === origin) return route.continue();
        errors.push("Unexpected external request");

        return route.abort();
      });

      try {
        await page.goto(origin);
        await page.getByText("Start in Alfama.", { exact: true }).waitFor();
        await page.getByText("Lisbon", { exact: true }).waitFor();
        await drive(page);
        expect(errors).toEqual([]);
      } finally {
        await page.context().tracing.stop({ path: `${evidence}/${name}.zip` });
      }
    } finally {
      await browser.close();
    }
  });
}

async function capture(page: Page, label: string) {
  console.log(label, await page.locator("body").ariaSnapshot());
  await page.screenshot({ animations: "disabled", path: `${evidence}/${label}.png` });
}

function tap(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true }).click();
}

journey("ready", async (page) => {
  await page.getByPlaceholder("Plan a trip...").waitFor();
  await capture(page, "resumed");
});

journey("composer", async (page) => {
  const input = page.getByPlaceholder("Plan a trip...");
  await tap(page, "New chat");
  await page.getByText("Start in Alfama.").waitFor({ state: "hidden" });
  await input.fill("   ");
  expect(await page.getByRole("button", { name: "Send" }).isDisabled()).toBe(true);
  await input.fill("Plan Kyoto");
  await tap(page, "Send");
  const error = page.getByText(/^Your message was not sent/);
  await error.waitFor();
  expect(await input.inputValue()).toBe("Plan Kyoto");
  await capture(page, "unsent");
  await tap(page, "Send");
  await page.getByText("Received: Plan Kyoto", { exact: true }).waitFor();
  await page.getByText("Kyoto", { exact: true }).waitFor();
  expect(await input.inputValue()).toBe("");
  expect(await error.count()).toBe(0);
  expect(await page.getByText("Plan Kyoto", { exact: true }).count()).toBe(1);
  await capture(page, "retried");
  await input.fill("Stream a reply");
  await tap(page, "Send");
  await page.getByText("Partial reply").waitFor();
  await input.fill("Next travel draft");
  await capture(page, "streaming");
  await tap(page, "Stop");
  await page.getByRole("button", { name: "Send" }).waitFor();
  expect(await page.getByRole("button", { name: "Send" }).isEnabled()).toBe(true);
  expect(await input.inputValue()).toBe("Next travel draft");
  await page.getByText("Partial reply").waitFor();
  await capture(page, "stopped");
  await tap(page, "Chat history");
  await tap(page, "Open Plan Lisbon");
  await page.getByText("Start in Alfama.").waitFor();
  await tap(page, "Chat history");
  await tap(page, "Open Plan Kyoto");
  await page.getByText("Partial reply").waitFor();
  await page.getByText("Received: Plan Kyoto").waitFor();
  await page.getByRole("button", { name: "Close" }).waitFor({ state: "detached" });
  await capture(page, "reopened");
});

journey("history", async (page) => {
  await tap(page, "Chat history");
  await tap(page, "Open Travel chat");
  await page.getByText("Layers and good shoes.").waitFor();
  await tap(page, "Chat history");
  await tap(page, "Delete Plan Lisbon");
  await tap(page, "Cancel");
  await tap(page, "Delete Plan Lisbon");
  await tap(page, "Delete chat");
  await page.getByText(/^Couldn’t delete “Plan Lisbon”/).waitFor();
  await page.getByRole("button", { name: "Open Plan Lisbon" }).waitFor();
  await capture(page, "restored");
  await tap(page, "Delete Travel chat");
  await tap(page, "Delete chat");
  await page.getByRole("button", { name: "Open Travel chat" }).waitFor({ state: "hidden" });
  await tap(page, "Close");
  await page.getByText("Layers and good shoes.").waitFor({ state: "hidden" });
  await tap(page, "Chat history");
  await page.getByRole("button", { name: "Open Plan Lisbon" }).waitFor();
  expect(await page.getByRole("button", { name: "Open Travel chat" }).count()).toBe(0);
  await page.getByRole("button", { name: "Open Plan Lisbon" }).click({ trial: true });
  await capture(page, "deleted");
  await tap(page, "Open Plan Lisbon");
  await page.getByText("Start in Alfama.").waitFor();
});

journey("tabs", async (page) => {
  const travel = page.getByPlaceholder("Plan a trip...");
  await travel.fill("Travel draft");
  await page.setViewportSize({ width: 320, height: 640 });

  // Each switch must observe the draft left by the previous visit.
  /* oxlint-disable no-await-in-loop */
  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme });

    for (const [name, placeholder] of Object.entries({
      Grocery: "Plan meals, find deals...",
      Fitness: "Plan my training...",
      Wellness: "Plan my week...",
      Travel: "Plan a trip...",
    })) {
      await page.getByRole("tab", { name }).click();
      await page.getByRole("tab", { name, selected: true }).waitFor();
      await page
        .getByRole("heading", { name: name === "Travel" ? "Trip Planner" : `${name} Planner` })
        .waitFor();
      const input = page.getByPlaceholder(placeholder);
      const draft = `${name} draft`;

      if (colorScheme === "dark" && name !== "Travel") {
        expect(await input.inputValue()).toBe("");
        await input.fill(draft);
      }

      await input.click();
      expect(await input.inputValue()).toBe(draft);
      await capture(page, `${colorScheme}-${name}`);
      expect(
        await page
          .getByRole("tablist")
          .evaluate((el) => getComputedStyle(el.parentElement!).backgroundColor),
      ).toBe("rgb(255, 255, 255)");
    }
  }

  /* oxlint-enable no-await-in-loop */
  const long = "Plan ".repeat(60) + "x".repeat(100);
  const send = travel.locator("..").getByRole("button", { name: "Send" });
  await travel.fill(long);
  await send.click();
  await page.getByText(/^Your message was not sent/).waitFor();
  expect(await travel.inputValue()).toBe(long);
  await send.click();
  const reply = page.getByText(`Received: ${long}`, { exact: true });
  await reply.waitFor();
  await reply.scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      reply.evaluate((el) => {
        const rect = el.getBoundingClientRect();

        return (
          rect.left >= 0 &&
          rect.right <= innerWidth &&
          rect.bottom < document.querySelector("textarea")!.getBoundingClientRect().top
        );
      }),
    )
    .toBe(true);
  await capture(page, "long");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
