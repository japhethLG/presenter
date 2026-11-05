// Signing in on the songs page (/songs/sign-in), with the church's account: to add and edit songs.
import { useState } from "react";
import { ownServer, signIn } from "../shared/data/sync.ts";
import { PrimaryButton } from "./ui/Buttons.tsx";
import { ErrorText, Form, FormTitle, fieldClass, labelClass } from "./ui/Form.tsx";
import { BackButton, Page, TopBar } from "./ui/Page.tsx";

export function SignInPanel({ onDone }: { onDone(ok: boolean): void }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Page>
      <TopBar>
        <BackButton onClick={() => onDone(false)}>‹ Songs</BackButton>
      </TopBar>
      <Form
        aria-label="Sign in"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const problem = await signIn(ownServer(), name.trim(), password);
          setBusy(false);
          if (problem) return setError(problem);
          onDone(true);
        }}
      >
        <FormTitle>Sign in</FormTitle>
        {/* no styles of its own: the old .credit rule was the song page's alone (.song .credit) */}
        <p>With the church's account, to add songs.</p>
        <label className={labelClass}>
          User name
          <input
            className={fieldClass}
            autoComplete="username"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Password
          <input
            className={fieldClass}
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <ErrorText>{error}</ErrorText>}
        <PrimaryButton disabled={busy}>{busy ? "Signing in…" : "Sign in"}</PrimaryButton>
      </Form>
    </Page>
  );
}
