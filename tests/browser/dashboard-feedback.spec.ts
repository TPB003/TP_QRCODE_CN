import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { data: { id: "test", email: "dashboard@example.test", createdAt: "2026-01-01T00:00:00Z" } },
  }));
});

test("网络错误可分别重试，统计切换时不显示旧数值或假零", async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const title = "样例二维码".repeat(24);
  await page.route("**/api/codes", (route) => route.fulfill({
    json: { data: { items: [{ id: "one", slug: "example", title, contentType: "text", updatedAt: "2026-01-01T00:00:00Z" }] } },
  }));
  await page.route("**/api/codes", async (route) => {
    await pending;
    await route.abort("failed");
  }, { times: 1 });
  await page.route("**/api/codes/analytics?days=30", (route) => route.fulfill({
    json: { data: { days: 30, trend: [{ scans: 1 }, { scans: 8 }], byCode: [{ codeId: "one", scans: 9 }] } },
  }));
  await page.route("**/api/codes/analytics?days=30", (route) => route.fulfill({ status: 503, body: "unavailable" }), { times: 1 });
  await page.goto("/app?view=analytics");
  await expect(page.getByText("正在加载活码…")).toBeVisible();
  await expect(page.getByText("还没有活码")).toHaveCount(0);
  release();
  await page.getByRole("button", { name: "重试列表" }).click();
  const row = page.locator("a.dashboard-table__row").filter({ hasText: title });
  await expect(row.locator("strong")).toHaveText("—");
  await expect(page.locator(".dashboard-analytics__row")).toHaveCount(0);
  await expect(page.getByText(/暂无统计数据/)).toHaveCount(0);
  await page.getByRole("button", { name: "重试统计" }).click();
  await expect(row.locator("strong")).toHaveText("9");
  await expect(page.locator(".dashboard-analytics__row strong")).toHaveText("9");
  await page.route("**/api/codes/analytics?days=7", (route) => route.abort("failed"));
  await page.getByRole("button", { name: "最近 7 天" }).click();
  await expect(page.getByRole("button", { name: "重试统计" })).toBeVisible();
  await expect(row.locator("strong")).toHaveText("—");
  await expect(page).toHaveURL("/app?view=analytics");
  await page.setViewportSize({ width: 320, height: 650 });
  expect(await page.evaluate(() => document.querySelector("#root")!.scrollWidth)).toBeLessThanOrEqual(321);
});

test("创建中锁定表单，失败可继续编辑，减少动画模式与键盘焦点正常", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  let requests = 0;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/codes", async (route) => {
    requests++;
    await pending;
    await route.fulfill({ status: 503, json: { error: { code: "TEMPORARY", message: "请稍后重试" } } });
  });
  await page.goto("/app?view=types");
  const trigger = page.getByRole("button", { name: /创建图片活码/ });
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveCSS("animation-name", "none");
  await expect(dialog.getByLabel("内容类型")).toHaveValue("image");
  await dialog.getByLabel("活码名称").fill("草稿 ☀");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("button", { name: "创建中…" })).toBeDisabled();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  release();
  await expect(dialog.getByRole("alert")).toHaveText("请稍后重试");
  await expect(dialog.getByLabel("活码名称")).toHaveValue("草稿 ☀");
  await expect(dialog.getByRole("button", { name: "创建并编辑" })).toBeEnabled();
  expect(requests).toBe(1);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("列表返回 401 时保留原工作台地址", async ({ page }) => {
  await page.route("**/api/codes", (route) => route.fulfill({
    status: 401, json: { error: { code: "UNAUTHORIZED", message: "请先登录" } },
  }));
  await page.route("**/api/codes/analytics?days=30", (route) => route.fulfill({
    json: { data: { days: 30, trend: [], byCode: [] } },
  }));
  await page.goto("/app?view=codes");
  await expect(page).toHaveURL("/login?next=%2Fapp%3Fview%3Dcodes");
});
