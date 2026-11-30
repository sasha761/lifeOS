import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { login, noOverflow } from "./support.ts";

const stepHeading = (page: Page) => page.locator("#onboarding-step-title");
async function next(page: Page) {
  await page.getByRole("button", { name: /^(Далее|К итогу)$/ }).click();
}

/**
 * Catalog v2 on desktop and mobile: multiple currencies, unmeasured templates, save and resume, and a mixed summary.
 */
test("onboarding catalog v2: finance, text goals, a skip, save and resume, and mixed goals", async ({ page }, testInfo) => {
  const errors: string[] = []; page.on("pageerror", (error) => errors.push(error.message));
  const mobile = testInfo.project.name === "mobile";
  await login(page, mobile ? "ONBOARDING_MOBILE" : "ONBOARDING_DESKTOP");
  await page.goto("/onboarding");

  // Step 1 (mockup 24): the step scale grows with the chosen spheres.
  await expect(stepHeading(page)).toHaveText("Какие сферы для вас важны в ближайшие полгода?");
  await next(page);
  await expect(page.getByText("Выберите хотя бы одну сферу.", { exact: true })).toBeVisible();
  for (const sphere of ["Финансы", "Работа", "Проекты", "Навыки", "Здоровье"]) await page.getByRole("checkbox", { name: new RegExp(`^${sphere}`) }).check();
  await expect(page.getByText("Будет 5 вопросов по сферам и итог.", { exact: false })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Шаги настройки" }).getByRole("listitem")).toHaveCount(7);
  await expect(page.getByRole("navigation", { name: "Шаги настройки" })).not.toContainText("Ритм");
  await noOverflow(page);
  await next(page);

  // Finance (mockup 38): both detail cards are open and each currency is independent.
  await expect(stepHeading(page)).toHaveText("Какая у вас финансовая цель на ближайшие полгода?");
  await expect(stepHeading(page)).toBeFocused();
  await expect(page.getByRole("listitem").and(page.locator("[aria-current=step]"))).toContainText("Финансы");
  await page.getByRole("checkbox", { name: mobile ? "Подушка безопасности" : /^Создать подушку безопасности/ }).check();
  await page.getByRole("checkbox", { name: /^Закрыть долг/ }).check();
  await page.getByLabel("Сколько нужно", { exact: true }).fill("60 000");
  await page.getByLabel("Сколько уже есть", { exact: true }).fill("5000");
  const debt = page.getByTestId("onboarding-editor-finance-debt");
  await debt.getByRole("radio", { name: "USD", exact: true }).check();
  await expect(debt.getByLabel(/До какой суммы/)).toHaveCount(0);
  await debt.getByLabel("Сумма долга", { exact: true }).fill("0");
  await next(page);
  await expect(debt.getByLabel("Сумма долга", { exact: true })).toBeFocused();
  await debt.getByLabel("Сумма долга", { exact: true }).fill("1250");
  const preview = page.getByTestId("onboarding-preview");
  await expect(preview).toContainText("Подушка безопасности");
  // Grouping follows the account locale (the fixture uses en-GB): «5,000» or «5 000».
  await expect(preview).toContainText(/5[\s,.]000 → 60[\s,.]000 NOK/);
  await expect(preview).toContainText("Платежи уменьшают долг");
  await expect(preview).toContainText(/1[\s,.]250 → 0 \$/);
  await noOverflow(page);
  await next(page);

  // Work (mockup 39): optional text and a pair of dates.
  await expect(stepHeading(page)).toHaveText("Что главное в работе на ближайшие полгода?");
  await page.getByRole("radio", { name: /^Пройти курс или сертификат/ }).check();
  const work = page.getByTestId("onboarding-editor-work-course");
  await work.getByLabel(/^Чему хотите научиться/).fill("SQL для аналитики");
  await work.getByLabel(/^Дата начала/).fill("2027-01-10");
  await work.getByLabel(/^Дата окончания/).fill("2027-03-10");
  await expect(work.locator("input[inputmode=decimal]")).toHaveCount(0);
  await expect(preview).toContainText("Отметка «Достигнута»");
  await next(page);

  // Projects: the template only asks for a name.
  await expect(stepHeading(page)).toHaveText("Какой личный проект вы хотите продвинуть?");
  await page.getByRole("radio", { name: /^Запустить новый/ }).check();
  await page.getByLabel(/^Название проекта/).fill("Сайт-портфолио");
  await expect(page.getByTestId("onboarding-editor-projects-launch").locator("input, textarea")).toHaveCount(1);
  await expect(page.getByText("Вести регулярно", { exact: true })).toHaveCount(0);
  await expect(preview).toContainText("Запустить «Сайт-портфолио»");
  await next(page);

  // «Сохранить и выйти» keeps the draft on the server; the wizard reopens on the same step, «Назад» loses nothing.
  await expect(stepHeading(page)).toHaveText("Какой навык хотите прокачать?");
  await page.getByRole("button", { name: "Сохранить и выйти", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/onboarding");
  await expect(stepHeading(page)).toHaveText("Какой навык хотите прокачать?");
  await page.getByRole("button", { name: "Назад", exact: true }).filter({ visible: true }).click();
  await expect(stepHeading(page)).toHaveText("Какой личный проект вы хотите продвинуть?");
  await expect(page.getByLabel(/^Название проекта/)).toHaveValue("Сайт-портфолио");
  await next(page);

  // Skills: skipped.
  await page.getByRole("button", { name: /^Пропустить/ }).click();

  // Health (mockup 26): two choices, one in the person's own words; a wrong number is shown at the field.
  await expect(stepHeading(page)).toHaveText("Что для вас главное в здоровье сейчас?");
  await page.getByRole("checkbox", { name: "Регулярные тренировки", exact: true }).check();
  await page.getByLabel("Цель", { exact: true }).fill("0");
  await next(page);
  await expect(page.getByLabel("Цель", { exact: true })).toBeFocused();
  await expect(page.getByText("Цель должна быть больше значения «сейчас» и подходить единице.")).toBeVisible();
  await page.getByLabel("Цель", { exact: true }).fill("3");
  await page.getByRole("checkbox", { name: "Свой вариант", exact: true }).check();
  await page.getByLabel("Название цели", { exact: true }).fill("Проплыть 2 км без остановки");
  const own = page.getByTestId("onboarding-editor-health-own");
  await expect(own.locator("input, textarea")).toHaveCount(1);
  await expect(own.getByLabel("Название цели", { exact: true })).toHaveAttribute("maxlength", "120");
  await expect(own).toContainText("Позже ассистент предложит сделать цель измеримой.");
  await expect(page.getByTestId("onboarding-preview")).toContainText("Тренировки 3 раза в неделю");
  await expect(page.getByTestId("onboarding-preview")).toContainText("Проплыть 2 км без остановки");
  await noOverflow(page);
  await next(page);

  // Summary (mockup 41): six mixed goals, the skipped sphere, nothing created yet.
  await expect(stepHeading(page)).toHaveText(/^Проверьте цели/);
  await expect(page.getByRole("complementary", { name: "Что будет дальше" })).toContainText("Откроется Кабинет, выбранные сферы будут первыми.");
  await expect(page.getByRole("main")).not.toContainText("Ритм");
  const goals = page.getByRole("list", { name: "Предложенные цели" });
  for (const title of ["Подушка безопасности", "Закрыть долг", "Пройти курс: SQL для аналитики", "Запустить «Сайт-портфолио»", "Тренировки 3 раза в неделю", "Проплыть 2 км без остановки"]) {
    await expect(goals.getByRole("checkbox", { name: `Создать цель «${title}»` })).toBeChecked();
  }
  await expect(page.getByTestId("onboarding-skipped-skills")).toContainText("Вопрос пропущен");
  await expect(page.getByTestId("onboarding-summary-finance.debt")).toContainText("Платежи");
  await expect(page.getByTestId("onboarding-summary-work.course")).toContainText("Отметка «Достигнута»");
  await expect(page.getByText("Языки вы не выбрали.")).toBeVisible();
  expect((await (await page.request.get("/api/v1/goals")).json() as { data: { items: unknown[] } }).data.items).toHaveLength(0);
  await noOverflow(page);

  // «Изменить» opens the editor of the step; «+ Добавить цель в другой сфере» adds to the list, «Убрать» takes it back.
  await goals.getByRole("button", { name: "Изменить цель «Подушка безопасности»", exact: true }).click();
  const edit = page.getByRole("dialog", { name: "Изменить цель" });
  await edit.getByLabel("Сколько нужно", { exact: true }).fill("70000");
  await edit.getByRole("button", { name: "Готово", exact: true }).click();
  await expect(edit).toHaveCount(0);
  await expect(page.getByTestId("onboarding-summary-finance.emergency_fund")).toContainText(/70[\s,.]000 NOK/);
  await page.getByRole("button", { name: "+ Добавить цель в другой сфере", exact: true }).click();
  const extra = page.getByRole("dialog", { name: "Новая цель" });
  await expect(extra.getByRole("navigation", { name: "Шаги создания цели" }).getByRole("listitem")).toHaveCount(3);
  await extra.getByRole("radio", { name: "Свой вариант", exact: true }).check();
  await extra.getByTestId("goal-wizard-next").click();
  await extra.getByLabel("Название цели", { exact: true }).fill("Перевести любимую песню");
  await extra.getByTestId("goal-wizard-next").click();
  await extra.getByRole("button", { name: "Добавить в список", exact: true }).click();
  await expect(extra).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Создать 7 целей", exact: true })).toBeVisible();
  await expect(goals.getByRole("checkbox", { name: "Создать цель «Перевести любимую песню»", exact: true })).toBeChecked();
  expect((await (await page.request.get("/api/v1/goals")).json() as { data: { items: unknown[] } }).data.items).toHaveLength(0);
  await page.getByRole("button", { name: "Создать 7 целей", exact: true }).click();

  // Dashboard: the chosen spheres first, in registry order.
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByTestId("dashboard-summary")).toContainText("7 активных целей в 5 сферах");
  const order = await page.locator("[data-testid^=dashboard-domain-]").evaluateAll((rows) => rows.map((row) => row.getAttribute("data-testid")));
  expect(order.slice(0, 6)).toEqual(["finance", "work", "projects", "skills", "health", "languages"].map((key) => `dashboard-domain-${key}`));
  await expect(page.getByTestId("dashboard-domain-finance")).toContainText("Недостаточно данных");
  const created = await (await page.request.get("/api/v1/goals")).json() as { data: { items: { goal: { origin: string; kind: string; measurement_mode: string | null }; progress: { current: string | null } }[] } };
  expect(created.data.items).toHaveLength(7);
  expect(created.data.items.filter(({ goal }) => goal.kind === "unmeasured")).toHaveLength(4);
  expect(created.data.items.filter(({ goal }) => goal.measurement_mode === "contributions")).toHaveLength(2);
  expect(created.data.items.every(({ goal, progress }) => goal.origin === "onboarding" && progress.current === null)).toBe(true);
  await noOverflow(page);
  expect(errors).toEqual([]);
});
