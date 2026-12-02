import { test as baseTest, expect, type ConsoleMessage, type Response } from "@playwright/test";

export interface AllowApiErrors {
  allow(urlPattern: RegExp | string, statuses: number[]): void;
}

interface AllowedRule {
  urlPattern: RegExp | string;
  statuses: Set<number>;
}

export const test = baseTest.extend<{
  allowApiErrors: AllowApiErrors;
  runtimeGuard: void;
}>({
  allowApiErrors: async ({}, use) => {
    const rules: AllowedRule[] = [];
    const api: AllowApiErrors = {
      allow(urlPattern, statuses) {
        rules.push({ urlPattern, statuses: new Set(statuses) });
      },
    };
    (api as AllowApiErrors & { _rules: AllowedRule[] })._rules = rules;
    await use(api);
  },

  runtimeGuard: [
    async ({ page, allowApiErrors }, use) => {
      const rules = (allowApiErrors as AllowApiErrors & { _rules: AllowedRule[] })._rules;
      const failures: string[] = [];
      const pendingReads: Promise<void>[] = [];

      const isAllowed = (url: string, status: number): boolean =>
        rules.some((rule) => {
          if (!rule.statuses.has(status)) return false;
          if (typeof rule.urlPattern === "string") {
            return url.includes(rule.urlPattern);
          }
          return rule.urlPattern.test(url);
        });

      const onPageError = (err: Error) => {
        failures.push(`[pageerror] ${err.name}: ${err.message}`);
      };

      const onConsole = (msg: ConsoleMessage) => {
        if (msg.type() === "error") {
          const loc = msg.location();
          const text = msg.text();
          const statusMatch = text.match(
            /^Failed to load resource: the server responded with a status of (\d{3})\b/
          );
          if (statusMatch && loc.url && isAllowed(loc.url, Number(statusMatch[1]))) {
            return;
          }
          const locText = loc.url ? ` (${loc.url}:${loc.lineNumber})` : "";
          failures.push(`[console.error] ${text}${locText}`);
        }
      };

      const onResponse = (res: Response) => {
        const status = res.status();
        if (status < 400) return;

        const url = res.url();
        if (isAllowed(url, status)) return;

        const method = res.request().method();
        const readPromise = res
          .text()
          .then((text) => text.replace(/\s+/g, " ").trim().slice(0, 300))
          .catch(() => "")
          .then((body) => {
            failures.push(`[HTTP ${status}] ${method} ${url}${body ? ` — ${body}` : ""}`);
          });
        pendingReads.push(readPromise);
      };

      page.on("pageerror", onPageError);
      page.on("console", onConsole);
      page.on("response", onResponse);

      try {
        await use();
      } finally {
        await Promise.allSettled(pendingReads);
        page.off("pageerror", onPageError);
        page.off("console", onConsole);
        page.off("response", onResponse);
      }

      expect(
        failures,
        `Runtime Failure Guard detected ${failures.length} error(s):\n${failures
          .map((f, i) => `${i + 1}. ${f}`)
          .join("\n")}`
      ).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
