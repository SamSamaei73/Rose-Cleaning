import { expect, test } from "@playwright/test";

for (const width of [1440, 1024, 768, 390, 320]) {
  test(`authentication stays readable and the cleaner stays outside the form at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const route of ["/login", "/signup"]) {
      await page.goto(route);
      await page.evaluate(() => document.fonts.ready);
      const card = page.locator(".auth-form-wrap");
      const scene = page.locator("[data-cleaning-scene]");
      await expect(card).toBeVisible();
      await expect(scene).toBeVisible();
      const cardBox = (await card.boundingBox())!;
      const sceneBox = (await scene.boundingBox())!;
      expect(
        sceneBox.x + sceneBox.width <= cardBox.x ||
          sceneBox.y >= cardBox.y + cardBox.height,
      ).toBeTruthy();
      const audit = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > innerWidth,
        font: getComputedStyle(document.body).fontFamily,
        smallInputs: [...document.querySelectorAll("input")].filter(
          (input) => parseFloat(getComputedStyle(input).fontSize) < 16,
        ).length,
        // The inline Terms document link is deliberately underlined; action
        // and navigation controls retain the existing plain styling.
        underlines: [...document.querySelectorAll("a, button")].filter((link) =>
          !link.closest(".terms-consent") &&
          getComputedStyle(link).textDecorationLine.includes("underline"),
        ).length,
      }));
      expect(audit.overflow).toBeFalsy();
      expect(audit.font.toLowerCase()).toContain("manrope");
      expect(audit.smallInputs).toBe(0);
      expect(audit.underlines).toBe(0);
      if (route === "/signup") {
        await expect(page.locator(".terms-consent a")).toHaveCSS("text-decoration-line", "underline");
      }
    }
    expect(errors).toEqual([]);
  });
}

for (const route of ["/login", "/signup"]) {
  test(`${route} plays the vacuuming scene once and respects reduced motion`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const mediaRequests: string[] = [];
    page.on("request", (request) => {
      if (/vacuum\.(webm|mp4)$/.test(request.url())) mediaRequests.push(request.url());
    });

    await page.goto(route);
    const scene = page.locator("[data-cleaning-scene]");
    const video = scene.locator("video");
    await scene.scrollIntoViewIfNeeded();
    await expect(video).toHaveCSS("opacity", "0");
    await expect(video.locator("..")).toHaveCSS("background-image", /vacuum\.webp/);
    await expect(scene.locator("canvas")).toHaveCount(0);
    expect(mediaRequests).toEqual([]);

    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(video).toHaveCSS("opacity", "1");
    await expect.poll(() => video.evaluate((player) => (player as HTMLVideoElement).ended), {
      timeout: 15000,
    }).toBe(true);
    expect(await video.evaluate((player) => (player as HTMLVideoElement).loop)).toBe(false);
    await expect(page.getByLabel("Email address", { exact: true })).toBeVisible();
  });
}

test("larger typography does not overflow public pages or account navigation on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const route of [
    "/",
    "/services",
    "/about",
    "/contact",
    "/office-quote",
    "/privacy",
    "/forgot-password",
  ]) {
    await page.goto(route);
    await expect(page.locator("h1")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    );
    expect(overflow, route).toBeFalsy();
    await expect(page.locator("body")).toHaveCSS("font-size", "16px");
  }
  await page.goto("/login");
  await page.getByRole("button", { name: "Explore the customer demo" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.getByRole("navigation", { name: "Account navigation" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page
    .getByRole("link", { name: "Profile & address", exact: true })
    .first()
    .click();
  await expect(page).toHaveURL(/\/dashboard\/profile$/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
