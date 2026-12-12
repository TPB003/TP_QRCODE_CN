import { expect, test } from "@playwright/test";

test("工作台首屏、趋势读数和整行活码入口", async ({ page }, testInfo) => {
  const mobile = testInfo.project.name === "mobile";
  await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
  const items = Array.from({ length: 5 }, (_, index) => ({
    id: `code-${index}`, slug: `sample-${index}`, title: `活动海报 ${index} ☀`, contentType: "text",
    status: "active", publishedVersionId: null, updatedAt: "2026-01-30T12:00:00Z",
  }));
  const trend = Array.from({ length: 30 }, (_, index) => ({
    date: `2026-01-${String(index + 1).padStart(2, "0")}`,
    scans: index === 12 ? 18 : 1, views: index === 10 ? 6 : 0, clicks: 0, downloads: 0, plays: 0,
  }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { data: { id: "test", email: "dashboard@example.test", createdAt: "2026-01-01T00:00:00Z" } },
  }));
  await page.route("**/api/codes", (route) => route.fulfill({ json: { data: { items } } }));
  await page.route("**/api/codes/analytics?days=30", (route) => route.fulfill({
    json: { data: { days: 30, trend, byCode: [{ codeId: "code-0", scans: 47, views: 6, clicks: 0 }] } },
  }));
  await page.goto("/app");
  const rows = page.locator("a.dashboard-table__row");
  const caption = page.locator(".dashboard-trend figcaption");
  await expect(rows).toHaveCount(5);
  await expect(page.locator(".recent-submissions a")).toHaveCount(5);
  await expect(caption.locator("time")).toHaveText(["2026-01-01", "2026-01-30"]);
  await expect(caption).toContainText("单日峰值 18");
  await expect(rows.first()).toHaveCSS("animation-name", "none");
  await expect(page.locator(".recent-submissions a").first()).toHaveCSS("animation-name", "none");
  if (mobile) {
    await expect(rows.first().locator(".dashboard-table__arrow")).toBeVisible();
    await page.setViewportSize({ width: 320, height: 680 });
    expect(await page.evaluate(() => document.querySelector("#root")!.scrollWidth)).toBeLessThanOrEqual(320);
  } else {
    await expect(page.getByRole("searchbox", { name: "搜索活码" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("group", { name: "活码状态筛选" })).toBeInViewport({ ratio: 1 });
    await expect(rows.nth(1)).toBeInViewport({ ratio: 1 });
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("tab", { name: "查看" }).click();
  await expect(caption).toContainText("单日峰值 6");
  await expect(page.locator(".dashboard-trend polyline")).toHaveCSS("animation-name", "none");
  await page.getByRole("tab", { name: "点击" }).click();
  await expect(caption).toHaveCount(0);
  await expect(page.locator(".dashboard-trend__empty")).toContainText("暂无统计数据");
  await page.getByRole("button", { name: "已暂停" }).focus();
  await page.keyboard.press("Tab");
  await expect(rows.first()).toBeFocused();
  await expect(rows.first()).toHaveCSS("outline-style", "solid");
  await expect(rows.first()).toHaveAttribute("href", "/app/codes/code-0/qr");
  await page.route("**/api/codes/code-0", (route) => route.fulfill({ status: 404, json: {} }));
  if (mobile) await rows.first().tap({ position: { x: 5, y: 8 } });
  else await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/app/codes/code-0/qr");
});
