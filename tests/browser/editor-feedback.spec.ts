import { expect, test, type Page } from "@playwright/test";

async function createDraft(page: Page, name: string) {
  const email = `editor-${name}-${Date.now()}@active.tpqr.test`;
  const request = await page.request.post("/api/auth/request-code", { data: { email } });
  expect(request.status()).toBe(200);
  const verified = await page.request.post("/api/auth/verify-code", {
    data: { email, code: (await request.json() as { data: { testCode: string } }).data.testCode },
  });
  expect(verified.status()).toBe(200);
  const response = await page.request.post("/api/codes", {
    data: { title: "编辑反馈", content: { type: "text", text: "初始内容" } },
  });
  expect(response.status()).toBe(201);
  const { data } = await response.json() as { data: { id: string } };
  return `/app/codes/${data.id}/qr`;
}

test("编辑器可恢复加载，区分未保存、本地草稿与已发布版本", async ({ page }, testInfo) => {
  const path = await createDraft(page, `revision-${testInfo.project.name}`);
  const endpoint = path.replace("/app/", "/api/").replace(/\/qr$/, "");
  await page.route(endpoint, (route) => route.abort());
  await page.goto(path);
  await expect(page.getByRole("button", { name: "重新加载" })).toBeVisible({ timeout: 20_000 });
  await page.unroute(endpoint);
  await page.getByRole("button", { name: "重新加载" }).click();
  const publish = page.getByRole("button", { name: "发布", exact: true });
  await publish.click();
  const dialog = page.getByRole("dialog", { name: "确认发布？" });
  await expect(dialog).toContainText("将发布 revision 0 为 V1");
  await dialog.getByRole("button", { name: "确认发布" }).click();
  await expect(page.getByRole("button", { name: "已发布", exact: true })).toBeDisabled();

  await expect(page.locator("#qr-result h2")).toContainText("当前线上版");
  const proof = page.locator(".tp-publish-panel__state");
  await page.getByLabel("正文").fill("第二版 · 稿件 📄");
  await expect(proof).toHaveText("修改未保存");
  await expect(page.locator("#qr-result h2")).toContainText("草稿预览");
  await expect(page.locator("#qr-artwork .tp-status")).toHaveText("线上 V1");
  if (testInfo.project.name === "mobile") await expect(page.locator(".tp-mobile-proof")).toBeInViewport();
  if (testInfo.project.name === "mobile") await page.getByRole("button", { name: "打开项目导航" }).click();
  await page.getByRole("link", { name: "返回工作台" }).click();
  await page.getByRole("dialog", { name: "草稿尚未保存" }).getByRole("button", { name: "取消" }).click();
  await expect(page.getByLabel("正文")).toHaveValue("第二版 · 稿件 📄");
  await page.getByRole("button", { name: "保存草稿" }).click();
  await expect(proof).toHaveText("草稿待发布");
  await page.reload();
  await expect(proof).toHaveText("草稿待发布");
  await publish.click();
  await expect(dialog).toContainText("将发布 revision 1 为 V2");
});

test("切换类型支持键盘，上传失败可重选，上传时保留输入并锁定发布", async ({ page }, testInfo) => {
  const path = await createDraft(page, `upload-${testInfo.project.name}`);
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(path);
  await expect(page.getByAltText("活码二维码预览")).toHaveCSS("animation-name", "none");
  const image = page.getByRole("tab", { name: "图片" });
  await page.getByRole("tab", { name: "文字" }).press("Home");
  await expect(image).toBeFocused();
  await expect(image).toHaveAttribute("aria-selected", "false");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "确认切换" }).click();
  await expect(image).toHaveAttribute("aria-selected", "true");
  const publish = page.getByRole("button", { name: "发布", exact: true });
  await publish.click();
  await expect(page.getByRole("dialog", { name: "确认发布？" })).toHaveCount(0);
  await expect(page.locator(".tp-upload-field")).toContainText("请先上传图片");
  const input = page.locator(".tp-upload-field input");
  const fixture = "tmp/fixtures/sample-image.png";
  await page.route("**/api/codes/*/assets", (route) => route.fulfill({
    status: 422, json: { error: { code: "UPLOAD_REJECTED", message: "上传未完成" } },
  }), { times: 1 });
  await input.setInputFiles(fixture);
  await expect(page.getByText("上传未完成", { exact: true })).toBeVisible();

  let resume!: () => void;
  const hold = new Promise<void>((resolve) => { resume = resolve; });
  await page.route("**/api/codes/*/assets", async (route) => { await hold; await route.continue(); }, { times: 1 });
  try {
    await input.setInputFiles(fixture);
    await expect(publish).toBeDisabled();
    await expect(page.getByRole("tab", { name: "文字" })).toBeDisabled();
    await page.getByLabel("替代文本（可选）").fill("上传时填写的内容");
  } finally {
    resume();
  }
  await expect(publish).toBeEnabled();
  await expect(page.getByLabel("替代文本（可选）")).toHaveValue("上传时填写的内容");
  await page.locator(".tp-style-panel input[type=file]").setInputFiles(fixture);
  await page.getByLabel("Logo 大小").press("End");
  await expect(page.getByLabel("Logo 大小")).toHaveValue("128");
  await page.getByRole("button", { name: "保存草稿" }).click();
  await expect(page.getByText("草稿已保存", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Logo 大小")).toHaveValue("128");
  expect(errors).toEqual([]);
});
