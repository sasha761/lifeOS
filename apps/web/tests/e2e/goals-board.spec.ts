import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { goalDetailsResponseSchema } from "@lifeos/contracts";
import { goalAction, login, noOverflow } from "./support.ts";

async function createBoardGoal(page: Page, title: string) {
  const response = await page.request.post("/api/v1/goals", { headers: { "idempotency-key": randomUUID() },
    data: { kind: "unmeasured", domain_key: "projects", title } });
  expect(response.status()).toBe(200);
  return goalDetailsResponseSchema.parse(await response.json()).data!.goal;
}

test("board is the default, remembers the list and restores the card focus after opening the goal", async ({ page }, testInfo) => {
  await login(page, "OWNER", { rememberList: false });
  const goal = await createBoardGoal(page, `Доска и панель · ${testInfo.project.name}`);
  await page.goto("/goals");
  const views = page.getByRole("navigation", { name: "Вид целей" });
  const board = page.getByTestId("goals-board");
  await expect(board.locator("[data-column]")).toHaveCount(5);
  await expect(views.getByRole("link", { name: "Доска" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("navigation", { name: "Статус целей" })).toHaveCount(0);
  await views.getByRole("link", { name: "Список" }).click();
  await expect(page).toHaveURL("/goals?view=list");
  await expect(page.getByRole("navigation", { name: "Статус целей" })).toBeVisible();
  await page.goto("/goals");
  await expect(views.getByRole("link", { name: "Список" })).toHaveAttribute("aria-current", "page");
  await views.getByRole("link", { name: "Доска" }).click();
  await expect(page).toHaveURL("/goals?view=board");
  await expect(board).toBeVisible();
  await page.getByRole("navigation", { name: "Сфера целей" }).getByRole("link", { name: "Проекты" }).click();
  const card = board.getByRole("link", { name: goal.title, exact: true });
  await expect(card).toHaveAttribute("href", `/goals/${goal.id}?view=board&domain_key=projects`);
  await card.focus();
  await card.press("Enter");
  await expect(page).toHaveURL(`/goals/${goal.id}?view=board&domain_key=projects`);
  const drawer = page.getByTestId("goal-drawer");
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("heading", { name: goal.title })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(card).toBeFocused();
  await card.click();
  await drawer.getByRole("button", { name: "Отметить достигнутой" }).click();
  await expect(drawer.getByTestId("goal-phase")).toContainText("Достигнута");
  await goalAction(page, "Вернуть в работу");
  await expect(drawer.getByTestId("goal-phase")).toContainText("В процессе");
  await drawer.getByRole("button", { name: "Закрыть" }).click();
  await expect(card).toBeFocused();
  if (testInfo.project.name === "mobile") {
    await expect(board.getByTestId("goal-board-card").filter({ hasText: goal.title })).toHaveAttribute("draggable", "false");
    const archived = board.locator('[data-column="archived"]').getByRole("button", { name: /В архиве/ });
    await expect(archived).toHaveAttribute("aria-expanded", "false");
    await archived.click();
    await expect(archived).toHaveAttribute("aria-expanded", "true");
  }
  await card.click();
  await goalAction(page, "В архив");
  await page.getByRole("dialog", { name: "Архивировать цель?" }).getByRole("button", { name: "Подтвердить архивирование" }).click();
  await expect(drawer.getByRole("status").filter({ hasText: "Цель перенесена в архив" })).toBeVisible();
  await drawer.getByRole("button", { name: "Закрыть" }).click();
  const archiveColumn = board.locator('[data-column="archived"]');
  if (testInfo.project.name === "mobile") await archiveColumn.getByRole("button", { name: /В архиве/ }).click();
  await expect(archiveColumn.getByText(goal.title, { exact: true })).toBeVisible();
  await noOverflow(page);
});

test("desktop drag moves goals both ways, confirms archive and keeps an archived goal immovable", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Drag is available on desktop.");
  await login(page, "OWNER", { rememberList: false });
  const goal = await createBoardGoal(page, "Перемещение между колонками");
  await page.goto("/goals?domain_key=projects");
  const board = page.getByTestId("goals-board");
  const inProgress = board.locator('[data-column="in_progress"]');
  const achieved = board.locator('[data-column="achieved"]');
  const archived = board.locator('[data-column="archived"]');
  const card = board.getByTestId("goal-board-card").filter({ hasText: goal.title });
  async function dragTo(column: Locator) {
    await expect(card).toHaveAttribute("draggable", "true");
    const origin = await card.boundingBox();
    const destination = await column.getByRole("heading").boundingBox();
    if (!origin || !destination) throw new Error("Expected a visible card and destination heading.");
    await page.mouse.move(origin.x + 25, origin.y + 20);
    await page.mouse.down();
    await page.mouse.move(origin.x + 36, origin.y + 30, { steps: 4 });
    await page.mouse.move(destination.x + 70, destination.y + 9, { steps: 12 });
    await page.mouse.move(destination.x + 72, destination.y + 10);
    await expect(column.getByText(/^Отпустите/)).toBeVisible();
    await page.mouse.up();
  }
  await dragTo(achieved);
  await expect(achieved.getByText(goal.title, { exact: true })).toBeVisible();
  await dragTo(inProgress);
  await expect(inProgress.getByText(goal.title, { exact: true })).toBeVisible();
  await dragTo(archived);
  const confirmation = page.getByRole("dialog", { name: "Архивировать цель?" });
  await confirmation.getByRole("button", { name: "Отмена" }).click();
  await expect(inProgress.getByText(goal.title, { exact: true })).toBeVisible();
  await dragTo(archived);
  await confirmation.getByRole("button", { name: "Подтвердить архивирование" }).click();
  const archivedCard = archived.getByTestId("goal-board-card").filter({ hasText: goal.title });
  await expect(archivedCard).toHaveAttribute("draggable", "false");
  await expect(inProgress.getByText(goal.title, { exact: true })).toHaveCount(0);
});
