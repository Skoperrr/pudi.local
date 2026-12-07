import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import "./pilotAuth.css";

type PilotUser = { id: string; display_name: string };
type PilotSession =
  | { status: "loading" | "anonymous" | "unavailable"; user: null }
  | { status: "authenticated"; user: PilotUser };

function readUser(value: unknown): PilotUser {
  const user = (value as { user?: Partial<PilotUser> } | null)?.user;
  if (!user || typeof user.id !== "string" || typeof user.display_name !== "string") {
    throw new Error("The server sent an invalid sign-in response.");
  }
  return { id: user.id, display_name: user.display_name };
}

async function requestAuth(endpoint: string, init: RequestInit = {}) {
  return fetch(`/api/auth/${endpoint}`, {
    ...init,
    credentials: "same-origin",
    cache: "no-store",
  });
}

export function usePilotAuth(enabled: boolean) {
  const [session, setSession] = useState<PilotSession>({ status: "loading", user: null });
  const [busy, setBusy] = useState(false);
  const requestId = useRef(0);
  const pending = useRef(false);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!enabled || pending.current) return;
    const id = ++requestId.current;
    try {
      const response = await requestAuth("session", { signal });
      let next: PilotSession;
      if (response.status === 401) next = { status: "anonymous", user: null };
      else if (response.ok) next = { status: "authenticated", user: readUser(await response.json()) };
      else next = { status: "unavailable", user: null };
      if (id === requestId.current && !signal?.aborted) setSession(next);
    } catch {
      if (id === requestId.current && !signal?.aborted) setSession({ status: "unavailable", user: null });
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      requestId.current++;
      pending.current = false;
      setBusy(false);
      setSession({ status: "loading", user: null });
      return;
    }
    const controller = new AbortController();
    void refresh(controller.signal);
    const onFocus = () => { void refresh(); };
    window.addEventListener("focus", onFocus);
    return () => {
      controller.abort();
      window.removeEventListener("focus", onFocus);
    };
  }, [enabled, refresh]);

  async function signIn(code: string): Promise<boolean> {
    if (!enabled || pending.current) return false;
    pending.current = true;
    const id = ++requestId.current;
    setBusy(true);
    try {
      const result = await requestAuth("invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (result.status === 401) throw new Error("This code is invalid, expired, or already used. Ask the pilot coordinator for a new one.");
      if (result.status === 429) throw new Error("Too many attempts. Wait a minute and try again.");
      if (result.status === 404) throw new Error("Pilot sign-in isn’t enabled here yet.");
      if (result.status === 409) throw new Error("You’re already signed in. Sign out before using another code.");
      if (!result.ok) throw new Error("Sign-in is temporarily unavailable. Try again.");
      const user = readUser(await result.json());
      if (id !== requestId.current) return false;
      setSession({ status: "authenticated", user });
      return true;
    } finally {
      if (id === requestId.current) {
        pending.current = false;
        setBusy(false);
      }
    }
  }

  async function signOut() {
    if (!enabled || pending.current) return;
    pending.current = true;
    const id = ++requestId.current;
    setBusy(true);
    try {
      const result = await requestAuth("logout", { method: "POST" });
      if (!result.ok) throw new Error("Couldn’t sign out. Try again.");
      if (id === requestId.current) setSession({ status: "anonymous", user: null });
    } finally {
      if (id === requestId.current) {
        pending.current = false;
        setBusy(false);
      }
    }
  }

  return { ...session, refresh, signIn, signOut, busy };
}

export function AuthPanel({ auth, onSignedIn }: {
  auth: ReturnType<typeof usePilotAuth>;
  onSignedIn?: () => void;
}) {
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (!code.trim()) return;
    try {
      if (await auth.signIn(code.trim())) {
        setCode("");
        onSignedIn?.();
      }
    } catch (error) {
      setMessage(error instanceof Error && !(error instanceof TypeError) ? error.message : "No connection. Try again online.");
    }
  }
  async function logout() {
    setMessage("");
    try { await auth.signOut(); }
    catch { setMessage("Couldn’t sign out. Check your connection and try again."); }
  }

  return (
    <section className="pudi-auth" aria-label="Pilot account" aria-busy={auth.busy || auth.status === "loading"}>
      {auth.status === "loading" && <p role="status">Checking sign-in…</p>}
      {auth.status === "unavailable" && <>
        <p>Sign-in is temporarily unavailable. You can still browse listings.</p>
        <button type="button" className="small-button" onClick={() => void auth.refresh()}>Check again</button>
      </>}
      {auth.status === "authenticated" && <>
        <p>Signed in as <strong>{auth.user.display_name}</strong>.</p>
        <button type="button" className="small-button" onClick={() => void logout()} disabled={auth.busy}>Sign out</button>
      </>}
      {auth.status === "anonymous" && <form onSubmit={submit}>
        <p>Sign in with a one-time pilot code to message a farmer or manage your listings.</p>
        <label>Pilot invitation code
          <input
            type="password" value={code} onChange={(event) => setCode(event.target.value)}
            autoComplete="one-time-code" autoCapitalize="none" spellCheck={false}
            maxLength={64} required disabled={auth.busy}
          />
        </label>
        <button className="small-button" type="submit" disabled={auth.busy}>
          {auth.busy ? "Signing in…" : "Sign in"}
        </button>
      </form>}
      {message && <p role="alert">{message}</p>}
    </section>
  );
}

export default AuthPanel;
