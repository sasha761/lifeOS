import { expect, test } from "@playwright/test";
import type { Request } from "@playwright/test";
import { goalsPageResponseSchema } from "@lifeos/contracts";
import { login, noOverflow } from "./support.ts";

test("wizard from the goals list keeps choices on Back and creates both finance goals once", async ({ page }, testInfo) => {
  await login(page);
  await page.goto("/goals");
  await page.getByRole("link", { name: "Новая цель", exact: true }).click();
  const wizard = page.getByRole("dialog", { name: "Новая цель" });
  const next = wizard.getByTestId("goal-wizard-next");
  await expect(wizard.getByRole("navigation", { name: "Шаги создания цели" }).getByRole("listitem")).toHaveCount(4);
  if (testInfo.project.name === "mobile") {
    const box = await wizard.boundingBox();
    expect(box).toMatchObject({ x: 0, y: 0, width: 390, height: 844 });
  } else {
    expect((await wizard.boundingBox())?.width).toBe(640);
  }
  await wizard.getByRole("radio", { name: /^Финансы/ }).check();
  await next.click();
  await wizard.getByRole("checkbox", { name: /^Накопить на крупную покупку/ }).check();
  await wizard.getByRole("checkbox", { name: /^Закрыть долг/ }).check();
  await next.click();
  const title = `Накопить на поездку мастера · ${testInfo.project.name}`;
  await wizard.getByLabel(/^На что копите/).fill(`поездку мастера · ${testInfo.project.name}`);
  await wizard.getByLabel("Сколько нужно", { exact: true }).fill("12 300,05");
  const debt = wizard.getByTestId("onboarding-editor-finance-debt");
  await debt.getByRole("radio", { name: "USD", exact: true }).check();
  await debt.getByLabel("Сумма долга", { exact: true }).fill("0");
  await next.click();
  await expect(debt.getByLabel("Сумма долга", { exact: true })).toBeFocused();
  await debt.getByLabel("Сумма долга", { exact: true }).fill("1930");
  await wizard.getByRole("button", { name: "Назад", exact: true }).click();
  await expect(wizard.getByRole("checkbox", { name: /^Закрыть долг/ })).toBeChecked();
  await next.click();
  await expect(wizard.getByLabel("Сколько нужно", { exact: true })).toHaveValue("12 300,05");
  await expect(debt.getByRole("radio", { name: "USD", exact: true })).toBeChecked();
  await next.click();
  await expect(wizard).toContainText("Платежи уменьшают долг");
  await expect(wizard).toContainText("Пополнения увеличивают накопления");
  await expect(next).toHaveText("Создать 2 цели");
  await noOverflow(page);

  const requests: Request[] = [];
  await page.route("**/api/v1/goals/batch", async (route) => {
    requests.push(route.request());
    if (requests.length === 1) {
      expect((await route.fetch()).status()).toBe(200);
      await route.abort("failed");
    } else await route.continue();
  });
  await next.click();
  await expect(wizard.getByRole("alert")).toContainText("Сервер мог сохранить изменения");
  await expect(wizard.getByRole("button", { name: "Назад", exact: true })).toBeDisabled();
  await expect(next).toHaveText("Повторить создание");
  await next.click();
  await expect(page).toHaveURL("/goals?domain_key=finance");
  await expect(wizard).toHaveCount(0);
  await expect(page.getByRole("link", { name: title, exact: true })).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests[1]!.headers()["idempotency-key"]).toBe(requests[0]!.headers()["idempotency-key"]);
  expect(requests[1]!.postData()).toBe(requests[0]!.postData());
  const response = await page.request.get("/api/v1/goals?domain_key=finance&limit=50");
  const { items } = goalsPageResponseSchema.parse(await response.json()).data!;
  expect(items.filter(({ goal }) => goal.title === title)).toHaveLength(1);
  expect(items.find(({ goal }) => goal.title === title)?.goal).toMatchObject({ kind: "numeric", measurement_mode: "contributions", unit: "NOK", target: "12300.05" });
  expect(items.find(({ goal }) => goal.title === "Закрыть долг")?.goal).toMatchObject({ kind: "numeric", measurement_mode: "contributions", unit: "USD", target: "0" });

  await page.unroute("**/api/v1/goals/batch");
  await page.getByRole("link", { name: "Новая цель", exact: true }).click();
  await expect(wizard.getByRole("listitem")).toHaveCount(3);
  await wizard.getByRole("checkbox", { name: /^Закрыть долг/ }).check();
  await wizard.getByRole("checkbox", { name: /^Свой вариант/ }).check();
  await next.click();
  await wizard.getByLabel("Сумма долга", { exact: true }).fill("410");
  const own = wizard.getByTestId("onboarding-editor-finance-own");
  const ownTitle = `План расходов мастера · ${testInfo.project.name}`;
  await own.getByRole("textbox").first().fill(ownTitle);
  await next.click();
  await expect(next).toHaveText("Создать 2 цели");
  await next.click();
  await expect(page).toHaveURL("/goals?domain_key=finance");
  await expect(wizard).toHaveCount(0);
  await expect(page.getByRole("link", { name: ownTitle, exact: true })).toBeVisible();
});
