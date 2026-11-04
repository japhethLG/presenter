// Web e2e scenarios: an account renamed on the server.
import { expectEqual } from "../lib.mjs";
import { accounts, browser, open, stopApi, syncNow } from "./setup.mjs";

export const scenarios = [
  [
    "an account renamed on the server: a computer signed in to it stays signed in, and takes the new name as the same account",
    async () => {
      if (!stopApi) return;
      const computer = await browser.newContext();
      const p = await open(computer);
      const name = accounts.get(computer);
      stopApi.renameUser(name, `${name}-renamed`);
      await syncNow(p);
      // taken in as the sync's answer is handled, which can finish just after
      const names = () =>
        p.evaluate(() => [
          JSON.parse(localStorage.getItem("presenter.account")).name,
          localStorage.getItem("presenter.owner")?.split("@")[0],
        ]);
      let kept = await names();
      for (
        const end = Date.now() + 10_000;
        kept[0] !== `${name}-renamed` && Date.now() < end;
        kept = await names()
      )
        await p.waitForTimeout(250);
      expectEqual(
        kept,
        [`${name}-renamed`, `${name}-renamed`],
        "the new name, for the sign-in and the library's owner",
      );
      await p.reload();
      await p.getByTestId("topbar").waitFor();
      expectEqual(await p.getByRole("form", { name: "Sign in" }).count(), 0, "still signed in");
      stopApi.renameUser(`${name}-renamed`, name);
      await computer.close();
    },
  ],
];
