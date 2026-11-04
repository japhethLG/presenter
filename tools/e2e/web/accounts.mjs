// Web e2e scenarios: account settings: who is signed in, signing out the others, the password.
import { expectEqual, out, signInIfAsked, TEST_PASSWORD } from "../lib.mjs";
import { accounts, BLUE, browser, colourIn, open, picture, syncNow } from "./setup.mjs";

export const scenarios = [
  [
    "account settings: who is signed in, signing out the others, changing the password",
    async () => {
      // an account of its own, on two computers
      const one = await browser.newContext();
      const a = await open(one, undefined, { refusals: true });
      const name = accounts.get(one);
      const two = await browser.newContext();
      const b = await open(two, name, { refusals: true });
      await a.getByRole("button", { name: /^Sync:/ }).click();
      await a.getByRole("button", { name: "Account…" }).click();
      const dialog = a.getByRole("dialog", { name: "Settings" });
      expectEqual(await dialog.getByTestId("account-user").innerText(), name, "the user name");
      await dialog
        .getByTestId("account-devices")
        .filter({ hasText: "2 computers and browsers" })
        .waitFor();
      await a.screenshot({ path: `${out}/settings-account.png` });

      await dialog.getByRole("button", { name: "Sign out of other computers" }).click();
      await dialog.getByText("Signed out everywhere else.").waitFor();
      await dialog
        .getByTestId("account-devices")
        .filter({ hasText: "1 computer or browser" })
        .waitFor();
      await b.reload();
      await b.getByRole("form", { name: "Sign in" }).waitFor();
      await signInIfAsked(b, name);

      const form = dialog.getByRole("form", { name: "Change password" });
      const fill = async (current, next, again = next) => {
        await form.getByLabel("Current password").fill(current);
        await form.getByLabel("New password", { exact: true }).fill(next);
        await form.getByLabel("New password again").fill(again);
        await form.getByRole("button", { name: "Change password" }).click();
      };
      await fill("not-the-password", "e2e-changed-1");
      await form.getByRole("alert").filter({ hasText: "The current password is wrong." }).waitFor();
      await fill(TEST_PASSWORD, "e2e-changed-1", "e2e-changed-2");
      await form
        .getByRole("alert")
        .filter({ hasText: "The new passwords are not the same." })
        .waitFor();
      await fill(TEST_PASSWORD, "short");
      await form.getByRole("alert").filter({ hasText: "at least 8 characters" }).waitFor();
      await fill(TEST_PASSWORD, "e2e-changed-1");
      await form.getByRole("status").filter({ hasText: "Password changed." }).waitFor();
      await a.keyboard.press("Escape");
      // this computer stays signed in; the other has to sign in again, with the new password
      await syncNow(a);
      await b.reload();
      const signIn = b.getByRole("form", { name: "Sign in" });
      await signIn.getByLabel("User name").fill(name);
      await signIn.getByLabel("Password").fill(TEST_PASSWORD);
      await signIn.getByRole("button", { name: "Sign in" }).click();
      await signIn.getByRole("alert").filter({ hasText: "Wrong user name or password." }).waitFor();
      await signIn.getByLabel("Password").fill("e2e-changed-1");
      await signIn.getByRole("button", { name: "Sign in" }).click();
      await b.getByTestId("topbar").waitFor();

      // a library with no pictures yet: the Logo button leads to where a logo is chosen, and one is added there
      await a.getByRole("button", { name: "Logo", exact: true }).click();
      const logo = a
        .getByRole("dialog", { name: "Settings" })
        .getByRole("region", { name: "Logo" });
      expectEqual(
        await logo.getByTestId("picked-file").innerText(),
        "No picture chosen",
        "no logo yet",
      );
      await logo
        .locator('input[aria-label="Add a logo"]')
        .setInputFiles(picture("Church Logo.png", BLUE));
      await logo.getByTestId("picked-file").filter({ hasText: "Church Logo.png" }).waitFor();
      await a.screenshot({ path: `${out}/settings-logo.png` });
      await a.keyboard.press("Escape");
      expectEqual(
        await a.getByRole("button", { name: "Logo", exact: true }).getAttribute("title"),
        "Logo (L)",
        "the button has a logo to show",
      );
      await a.getByRole("button", { name: "Logo", exact: true }).click();
      expectEqual(
        await a.getByRole("button", { name: "Logo", exact: true }).getAttribute("aria-pressed"),
        "true",
        "and shows it",
      );
      expectEqual(
        await colourIn(a.getByRole("region", { name: "Live", exact: true }).getByTestId("monitor")),
        BLUE,
        "the logo in Live",
      );
      // it is the account's: the other computer has it
      await syncNow(a);
      await syncNow(b);
      await b.getByRole("button", { name: "Settings" }).click();
      await b
        .getByRole("dialog", { name: "Settings" })
        .getByRole("button", { name: "Logo", exact: true })
        .click();
      await b
        .getByRole("region", { name: "Logo" })
        .getByTestId("picked-file")
        .filter({ hasText: "Church Logo.png" })
        .waitFor();
      await one.close();
      await two.close();
    },
  ],
];
