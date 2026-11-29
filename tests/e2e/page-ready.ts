import { expect, type Page } from "@playwright/test";

// fill() can run while CSS interactivity blocks real keyboard input. Wait for
// hydration and the loading dialog before entering values into a form.
export async function waitForPageReady(page: Page) {
  await expect(page.locator("#application")).not.toHaveCSS(
    "interactivity",
    "inert",
  );
  await expect(page.locator("#global-loading-overlay")).toBeHidden();
}

export async function selectAvailabilityDate(page: Page, date: string) {
  await page.getByLabel("Week starting", { exact: true }).fill(date);
  const label = new Intl.DateTimeFormat("en-GB", {
    weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London",
  }).format(new Date(`${date}T12:00:00Z`));
  const day = page.getByRole("button", { name: label, exact: true });
  await day.click();
  await expect(day).toHaveAttribute("aria-pressed", "true");
}
