// Pairing by the code.
import { useEffect, useState } from "react";
import type { RemoteClient } from "./client.ts";

/** Not paired yet: the 6-digit code the presenting computer shows (its Remote panel), typed here. */
export function PairScreen({ client, why }: { client: RemoteClient; why?: string }) {
  const [code, setCode] = useState("");
  const [trying, setTrying] = useState(false);
  const digits = code.replace(/\D/g, "");
  useEffect(() => setTrying(false), [why]);
  return (
    <main className="pair">
      <form
        className="panel pair-card"
        aria-label="Pair this device"
        onSubmit={(e) => {
          e.preventDefault();
          if (digits.length !== 6) return;
          setTrying(true);
          client.pairWith(digits);
        }}
      >
        <h1 className="pair-title">Pair this device</h1>
        <p className="muted">
          Enter the code shown on the presenting computer: <strong>Remote</strong>, in
          Presenter&apos;s top bar. This device stays paired after.
        </p>
        <input
          className="pair-code"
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
          <p className="pair-why" role="alert">
            {why}
          </p>
        )}
        <button type="submit" className="primary" disabled={digits.length !== 6 || trying}>
          {trying ? "Pairing…" : "Pair"}
        </button>
      </form>
    </main>
  );
}
