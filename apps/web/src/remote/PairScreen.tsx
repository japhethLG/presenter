// Pairing by the code.
import { useEffect, useState } from "react";
import type { RemoteClient } from "./client.ts";
import { Button } from "./ui/Button.tsx";
import { cn } from "./ui/cn.ts";
import { Input } from "./ui/Field.tsx";
import { CARD, CARD_PAGE, CARD_TITLE } from "./ui/page.ts";
import { MUTED } from "./ui/text.ts";

/** Not paired yet: the 6-digit code the presenting computer shows (its Remote panel), typed here. */
export function PairScreen({ client, why }: { client: RemoteClient; why?: string }) {
  const [code, setCode] = useState("");
  const [trying, setTrying] = useState(false);
  const digits = code.replace(/\D/g, "");
  useEffect(() => setTrying(false), [why]);
  return (
    <main className={CARD_PAGE}>
      <form
        data-slot="panel"
        className={CARD}
        aria-label="Pair this device"
        onSubmit={(e) => {
          e.preventDefault();
          if (digits.length !== 6) return;
          setTrying(true);
          client.pairWith(digits);
        }}
      >
        <h1 className={CARD_TITLE}>Pair this device</h1>
        <p className={cn(MUTED, "m-0")}>
          Enter the code shown on the presenting computer: <strong>Remote</strong>, in
          Presenter&apos;s top bar. This device stays paired after.
        </p>
        <Input
          className="min-h-15 text-center text-[32px] font-semibold tracking-[0.2em] tabular-nums"
          aria-label="Pairing code"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="000 000"
          maxLength={7}
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ""))}
        />
        {why && (
          <p className="m-0 text-warn text-[14px]" role="alert">
            {why}
          </p>
        )}
        <Button
          type="submit"
          variant="primary"
          className="min-h-tap"
          disabled={digits.length !== 6 || trying}
        >
          {trying ? "Pairing…" : "Pair"}
        </Button>
      </form>
    </main>
  );
}
