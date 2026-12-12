import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import type jsQR from "jsqr";

const require = createRequire(import.meta.url);

test("首页先展示可编辑提示和输入框，扫码区域保持静止", async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const preview = page.locator(".live-generator");
  await expect(preview.getByText("本地演示 · 未发布")).toBeVisible();
  await expect(preview.getByText("需登录后使用")).toBeVisible();
  await expect(preview.getByRole("textbox", { name: "试着修改文字" })).toBeVisible();
  await expect(preview.locator(".live-qr svg")).toBeVisible();
  for (const target of [page.locator(".hero-sheet"), preview.locator(".live-qr"), preview.getByRole("img")]) {
    await expect(target).toHaveCSS("animation-name", "none");
    await expect(target).toHaveCSS("transform", "none");
  }
  const sizes = testInfo.project.name === "mobile" ? [[320, 640], [390, 844]] : [[1117, 688], [1440, 900]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const layout = await preview.evaluate((root) => {
      const prompt = root.querySelector("label")!.getBoundingClientRect();
      const input = root.querySelector("textarea")!.getBoundingClientRect();
      const qr = root.querySelector(".live-qr")!.getBoundingClientRect();
      const targets = Array.from(root.querySelectorAll("button, a"), (item) => item.getBoundingClientRect());
      return {
        promptBottom: prompt.bottom, inputTop: input.top, inputBottom: input.bottom, qrTop: qr.top,
        fits: document.documentElement.scrollWidth <= innerWidth && root.scrollWidth <= root.clientWidth,
        touchable: targets.every((box) => box.width >= 44 && box.height >= 44),
      };
    });
    expect(layout.promptBottom).toBeLessThanOrEqual(layout.inputTop);
    expect(layout.inputBottom).toBeLessThanOrEqual(layout.qrTop);
    expect(layout.inputBottom).toBeLessThanOrEqual(height);
    expect(layout.fits).toBe(true);
    expect(layout.touchable).toBe(true);
  }
});

test("本地预览可键盘切换，保留输入并正确编码中文", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const preview = page.locator(".live-generator");
  const text = preview.getByRole("textbox");
  await text.fill("  ");
  await expect(preview.getByRole("status")).toHaveText("输入内容即可预览");
  await expect(preview.getByRole("status")).toHaveCSS("animation-name", "none");
  await expect(preview.locator(".live-qr svg")).toHaveCount(0);
  await text.fill("活".repeat(101));
  await expect(preview.getByRole("status")).toContainText("300 字节");
  await text.fill("活".repeat(100));
  await expect(preview.getByRole("img", { name: "文字二维码预览" })).toBeVisible();
  const payload = "你好，TP QR！🌍";
  await text.fill(payload);
  await preview.getByRole("tab", { name: "文字" }).press("ArrowRight");
  await expect(preview.getByRole("tab", { name: "网址" })).toHaveAttribute("aria-selected", "true");
  await expect(text).toHaveAccessibleName("试着修改网址");
  await preview.getByRole("tab", { name: "名片" }).click();
  await expect(text).toHaveAccessibleName("试着修改名片信息");
  await preview.getByRole("tab", { name: "图片" }).click();
  await expect(preview.getByText("图片示例")).toBeVisible();
  await expect(text).toHaveCount(0);
  await expect(preview.getByText(/仅演示文件名/)).toBeVisible();
  await expect(preview.locator('input[type="file"]')).toHaveCount(0);
  await preview.getByRole("tab", { name: "文字" }).click();
  await expect(text).toHaveValue(payload);
  await expect(text).toHaveCSS("animation-name", "none");
  await page.addScriptTag({ path: require.resolve("jsqr") });
  const shot = await preview.locator(".live-qr").screenshot();
  const decoded = await page.evaluate(async (data) => {
    const img = new Image();
    img.src = "data:image/png;base64," + data;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const decode = (window as unknown as { jsQR: typeof jsQR }).jsQR;
    return decode(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data;
  }, shot.toString("base64"));
  expect(decoded).toBe(payload);
});

test("会话查询遇到网关错误时保留深链，重试后仅在 401 时登录", async ({ page }) => {
  const next = "/app?view=codes#recent";
  let unavailable = true;
  await page.route("**/api/auth/me", (route) => unavailable
    ? route.fulfill({ status: 502, contentType: "text/html", body: "<h1>bad gateway</h1>" })
    : route.fulfill({ status: 401, json: { error: { code: "UNAUTHORIZED", message: "请登录" } } }));
  await page.goto(next);
  await expect(page.getByRole("alert")).toContainText("暂时无法确认登录状态");
  expect(new URL(page.url()).hash).toBe("#recent");
  unavailable = false;
  await page.getByRole("button", { name: "重试" }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
  expect(new URL(page.url()).searchParams.get("next")).toBe(next);
});

test("路由资源不可用时提供手动恢复，无自动刷新循环", async ({ page }) => {
  await page.route("**/routes/home-route.tsx*", (route) => route.abort(), { times: 1 });
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("页面加载失败");
  await page.getByRole("button", { name: "重新加载" }).click();
  await expect(page.locator(".live-qr svg")).toBeVisible();
});

test("入口脚本丢失时仍然可以重新加载", async ({ page }) => {
  await page.route("**/src/main.tsx*", (route) => route.abort(), { times: 1 });
  await page.goto("/");
  await expect(page.locator("#root")).toBeEmpty();
  await expect(page.getByRole("alert")).toContainText("页面资源加载失败");
  await page.getByRole("link", { name: "重新加载" }).click();
  await expect(page.locator(".live-qr svg")).toBeVisible();
  await expect(page.locator("#load-error")).toBeHidden();
});
