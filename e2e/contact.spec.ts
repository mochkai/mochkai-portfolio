import { expect, test, type Page } from "@playwright/test";

/**
 * The `/contact` page (#32). The e2e server runs without RESEND_API_KEY, CONTACT_TO_EMAIL and
 * CONTACT_FROM_EMAIL, so the form is in its "not configured" mode: a valid submission must say
 * messages aren't set up yet and never that it was sent. Nothing here reaches Resend. In this
 * mode no signed form token is issued, so no minimum wait applies.
 */

const VALID = {
  name: "Playwright Visitor",
  email: "visitor@example.com",
  message: "Hello! This is an end-to-end test message for the contact form.",
};

/** The `Main` navigation landmark in the site header. */
function mainNav(page: Page) {
  return page.getByRole("navigation", { name: "Main" });
}

/** The message form's section. */
function formSection(page: Page) {
  return page.getByRole("region", { name: "Send a message" });
}

/** The form's live status region (the copy button has its own, in the other panel). */
function formStatus(page: Page) {
  return formSection(page).getByRole("status");
}

/** Opens `/contact` and waits until the page is idle (streamed form in, hydrated). */
async function gotoContact(page: Page) {
  await page.goto("/contact");
  await page.waitForLoadState("networkidle");
  await expect(formSection(page).getByRole("group", { name: "Your message" })).toBeEnabled();
}

/** Fills every required field with valid values. */
async function fillValid(page: Page) {
  const form = formSection(page);
  await form.getByLabel("Name").fill(VALID.name);
  await form.getByLabel("Email").fill(VALID.email);
  await form.getByLabel("Reason (optional)").selectOption("job");
  await form.getByLabel("Message", { exact: true }).fill(VALID.message);
}

test.describe("Contact page", () => {
  for (const [label, viewport] of [
    ["desktop", { width: 1280, height: 900 }],
    ["phone", { width: 375, height: 800 }],
  ] as const) {
    test(`renders the form and the direct links on ${label} without horizontal scrolling`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await gotoContact(page);
      await expect(page.getByRole("heading", { level: 1, name: "Contact" })).toBeVisible();
      const form = formSection(page);
      for (const field of ["Name", "Email", "Reason (optional)", "Message"]) {
        const control = form.getByLabel(field);
        await expect(control).toBeVisible();
        const box = await control.boundingBox();
        expect(box!.height, field).toBeGreaterThanOrEqual(44);
        expect(box!.x + box!.width, field).toBeLessThanOrEqual(viewport.width);
      }
      const submit = form.getByRole("button", { name: "Send message" });
      expect((await submit.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expect(page.getByRole("region", { name: "Find me elsewhere" })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      // The direct panel sits beside the form on desktop and below it on a phone.
      const formBox = (await form.boundingBox())!;
      const directBox = (await page
        .getByRole("region", { name: "Find me elsewhere" })
        .boundingBox())!;
      if (label === "desktop") expect(directBox.x).toBeGreaterThan(formBox.x + formBox.width - 1);
      else expect(directBox.y).toBeGreaterThan(formBox.y + formBox.height - 1);
    });
  }

  test("shows client-side validation errors inline without posting", async ({ page }) => {
    await gotoContact(page);
    const posts: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST") posts.push(request.url());
    });
    const form = formSection(page);
    await form.getByLabel("Email").fill("not-an-email");
    await form.getByLabel("Message", { exact: true }).fill("Too short");
    await form.getByRole("button", { name: "Send message" }).click();

    const name = form.getByLabel("Name");
    await expect(name).toBeFocused();
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await expect(name).toHaveAccessibleDescription("Enter your name.");
    await expect(form.getByLabel("Email")).toHaveAccessibleDescription(
      "Enter an email address like name@example.com.",
    );
    await expect(form.getByLabel("Message", { exact: true })).toHaveAccessibleDescription(
      /Write at least 20 characters\./,
    );
    await expect(formStatus(page)).toHaveText(
      "Some fields need a fix before the message can be sent.",
    );
    expect(posts).toEqual([]);
  });

  test("a valid submit in not-configured mode says so and never claims it was sent", async ({
    page,
  }) => {
    await gotoContact(page);
    await fillValid(page);
    await formSection(page).getByRole("button", { name: "Send message" }).click();

    const status = formStatus(page);
    await expect(status).toContainText("Messages aren't set up yet, so nothing was sent.");
    await expect(status).not.toContainText(/message sent/i);
    await expect(status).toHaveAttribute("data-status", "not-configured");
    // What was typed is kept, so the visitor can use another way to get in touch.
    await expect(formSection(page).getByLabel("Name")).toHaveValue(VALID.name);
    await expect(formSection(page).getByLabel("Message", { exact: true })).toHaveValue(
      VALID.message,
    );
    await expect(formSection(page).getByLabel("Reason (optional)")).toHaveValue("job");
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });

    test("the prerendered form is enabled and has no timing token", async ({ page }) => {
      const html = await (await page.request.get("/contact")).text();
      expect(html).not.toMatch(/<fieldset[^>]*disabled/);
      await page.goto("/contact");
      await expect(formSection(page).getByRole("group", { name: "Your message" })).toBeEnabled();
      await expect(formSection(page).locator('input[name="formToken"]')).toHaveCount(0);
      await expect(formSection(page).getByRole("button", { name: "Send message" })).toBeEnabled();
    });

    test("the form still posts to the server action and shows the result", async ({ page }) => {
      await page.goto("/contact");
      await fillValid(page);
      await formSection(page).getByRole("button", { name: "Send message" }).click();
      await expect(formStatus(page)).toContainText("Messages aren't set up yet");
      await expect(formStatus(page)).not.toContainText(/message sent/i);
      await expect(formSection(page).getByLabel("Email")).toHaveValue(VALID.email);
      await expect(formSection(page).getByLabel("Reason (optional)")).toHaveValue("job");
    });

    test("server-side validation errors appear inline", async ({ page }) => {
      await page.goto("/contact");
      await formSection(page).getByLabel("Email").fill("nope");
      await formSection(page).getByRole("button", { name: "Send message" }).click();
      await expect(formSection(page).getByLabel("Name")).toHaveAttribute("aria-invalid", "true");
      await expect(formSection(page).getByLabel("Email")).toHaveAccessibleDescription(
        "Enter an email address like name@example.com.",
      );
      await expect(formSection(page).getByLabel("Email")).toHaveValue("nope");
    });
  });

  test("the header Contact link reaches /contact from a nested project page", async ({ page }) => {
    await page.goto("/projects/ai-integration-builder");
    await mainNav(page).getByRole("link", { name: "Contact" }).click();
    await expect(page).toHaveURL(/\/contact$/);
    await expect(page.getByRole("heading", { level: 1, name: "Contact" })).toBeVisible();
  });

  test("the home band's Send a message CTA reaches /contact", async ({ page }) => {
    await page.goto("/");
    const cta = page
      .getByRole("region", { name: "Join the party" })
      .getByRole("link", { name: "Send a message" });
    await cta.scrollIntoViewIfNeeded();
    await cta.click();
    await expect(page).toHaveURL(/\/contact$/);
    await expect(formSection(page)).toBeVisible();
  });

  test("the command palette's Contact command reaches /contact", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("Control+k");
    const palette = page.getByRole("dialog", { name: "Fast travel" });
    await palette.getByRole("combobox").fill("contact");
    await palette.getByRole("option", { name: /^Contact/ }).click();
    await expect(page).toHaveURL(/\/contact$/);
    await expect(page.getByRole("heading", { level: 1, name: "Contact" })).toBeVisible();
  });

  test("no link anywhere still points to /about#contact", async ({ page }) => {
    for (const path of ["/", "/about", "/contact", "/projects", "/experience"]) {
      await page.goto(path);
      await expect(page.locator('a[href*="#contact"]'), path).toHaveCount(0);
    }
  });

  test("no page or API response publishes an email address, phone number or location", async ({
    page,
  }) => {
    const profile: Record<string, unknown> = await (await page.request.get("/api/profile")).json();
    for (const key of ["email", "phone", "location"]) expect(profile).not.toHaveProperty(key);
    const experience: Record<string, unknown>[] = await (
      await page.request.get("/api/experience")
    ).json();
    for (const entry of experience) expect(entry).not.toHaveProperty("location");
    for (const path of ["/", "/about", "/contact", "/projects", "/experience"]) {
      await page.goto(path);
      await expect(page.locator('a[href^="mailto:"], a[href^="tel:"]'), path).toHaveCount(0);
      // Only the contact form's own field mentions an address (its placeholder hint).
      const text = await page.locator("body").innerText();
      expect(text, path).not.toMatch(/[\w.+-]+@[\w-]+\.[a-z]{2,}/i);
    }
  });

  test("home band shows every social link as an external link", async ({ page }) => {
    const profile: { socials: { label: string; url: string }[] } = await (
      await page.request.get("/api/profile")
    ).json();
    await page.goto("/");
    const band = page.getByRole("region", { name: "Join the party" });
    for (const social of profile.socials) {
      const link = band.getByRole("link", { name: new RegExp(`^${social.label}\\b`) });
      await expect(link).toHaveAttribute("href", social.url);
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
  });

  for (const width of [375, 768, 1280]) {
    test(`home with the band fits at ${width} px without horizontal scrolling`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      await page.getByRole("region", { name: "Join the party" }).scrollIntoViewIfNeeded();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("band CTA pulses on keyboard focus when motion is allowed", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    const cta = page
      .getByRole("region", { name: "Join the party" })
      .getByRole("link", { name: "Send a message" });
    // Tab until the CTA has keyboard focus, so :focus-visible applies.
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press("Tab");
      if (await cta.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(cta).toBeFocused();
    await expect(cta).toHaveCSS("animation-name", "party-pulse");
  });
});
