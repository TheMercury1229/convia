
import { createAuthClient } from "better-auth/react";
import { organizationClient } from "better-auth/client/plugins";
import { dodopaymentsClient } from "@dodopayments/better-auth/client";
import { ac, owner, editor, viewer } from "./permissions";

function getAuthBaseUrl(): string {
  if (typeof window !== "undefined") {
    return window.location.origin;
  }
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return "http://localhost:3000";
}

export const authClient = createAuthClient({
  // Route auth requests through the same-origin Next.js /api/auth/* proxy
  // so session cookies are issued as first-party cookies on the frontend domain.
  baseURL: getAuthBaseUrl(),
  plugins: [
    organizationClient({
      /**
       * Passing ac + roles lets the client resolve permissions synchronously
       * via checkRolePermission() without a server round-trip.
       *
       * Roles:
       *   owner  – full control
       *   editor – can update / manage members & invitations
       *   viewer – read-only
       */
      ac,
      roles: {
        owner,
        editor,
        viewer,
      },
    }),
    dodopaymentsClient(),
  ],
});
