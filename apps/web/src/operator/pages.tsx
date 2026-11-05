// The operator window's routes (src/router.tsx): the operator at "/", the planner at /plan (the
// same window without Live), and sign-in. Loaded with them: the window's stylesheet, its light or
// dark appearance, and the offline copy. Moving between the operator and the planner loads the
// page afresh (a link opened): what the operator starts (the output, its frames, the remote) is
// its own.
import { getRouteApi, Outlet, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { onSignedOut } from "../shared/data/sync.ts";
import { startOffline } from "../shared/platform/offline.ts";
import { routePath, safeRedirect, signedIn } from "../shared/routing/auth.ts";
import { usePage } from "../shared/routing/page.ts";
import { App } from "./App.tsx";
import { SignInPage } from "./settings/Account.tsx";
import { followAppearance } from "./state/appearance.ts";
import "../styles/operator.css";

export function OperatorLayout() {
  usePage("operator");
  const router = useRouter();
  useState(() => {
    followAppearance();
    startOffline();
  });
  // signed out while open: the routes check again, and go to sign-in
  useEffect(() => onSignedOut(() => void router.invalidate()), [router]);
  return <Outlet />;
}

export const OperatorPage = () => <App planner={false} />;
export const PlannerPage = () => <App planner />;

const signIn = getRouteApi("/operator/sign-in");

export function SignInRoute() {
  const redirect = safeRedirect(signIn.useSearch().redirect);
  const navigate = signIn.useNavigate();
  // signed in already (another tab did, or the address was opened again): where it was going
  useEffect(() => {
    if (signedIn()) void navigate({ href: redirect, replace: true });
  }, [redirect, navigate]);
  return (
    <SignInPage
      planner={routePath(redirect).startsWith("/plan")}
      // another page of the site (the remote's computers, say) loads afresh: page.ts
      onDone={() => void navigate({ href: redirect, replace: true })}
    />
  );
}
