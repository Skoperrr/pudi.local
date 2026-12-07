import { useEffect, useId, useRef, useState } from "react";
import type { ChatMessage } from "./types";

type History = {
  messages: ChatMessage[];
  has_more: boolean;
  next_after_id: string;
  next_before_id: string | null;
};
type Outgoing = { client_message_id: string; body: string };
type ChatProps =
  | { listingId: string; conversationId?: never; currentUserId?: never; heading?: string }
  | { listingId?: never; conversationId: string; currentUserId: string; heading?: string };

function roomPath(room: string) {
  return `/api/conversations/${encodeURIComponent(room)}/messages`;
}

function chatError(response: Response) {
  if (response.status === 401) return "Sign in again to use this conversation.";
  if (response.status === 404) return "This conversation is no longer available.";
  if (response.status === 429) return "You’re sending messages too quickly. Wait a minute and retry.";
  return "Couldn’t save the message. You can retry without sending a duplicate.";
}

export default function ChatPanel({ listingId, conversationId, currentUserId, heading }: ChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("Connecting…");
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [user, setUser] = useState("");
  const [pending, setPending] = useState<Outgoing | null>(null);
  const [sending, setSending] = useState(false);
  const [older, setOlder] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const conversation = useRef("");
  const controller = useRef<AbortController | null>(null);
  const sendPending = useRef(false);
  const messageId = useId();
  const merge = (incoming: ChatMessage[]) =>
    setMessages((prev) =>
      [...new Map([...prev, ...incoming].map((m) => [m.id, m])).values()].sort(
        (a, b) => BigInt(a.id) < BigInt(b.id) ? -1 : BigInt(a.id) > BigInt(b.id) ? 1 : 0,
      ),
    );

  useEffect(() => {
    const abort = new AbortController();
    controller.current = abort;
    conversation.current = "";
    let poll: ReturnType<typeof setInterval> | undefined;
    let watermark = "0";
    let initialized = false;
    let syncing = false;
    setMessages([]);
    setOlder(null);
    setLoadingOlder(false);
    setPending(null);
    setSending(false);
    sendPending.current = false;
    setReady(false);
    setDraft("");
    setNotice("");
    setStatus("Connecting…");

    async function syncHistory() {
      if (abort.signal.aborted || syncing || !conversation.current) return;
      syncing = true;
      try {
        do {
          const suffix = initialized ? `?after_id=${watermark}` : "";
          const response = await fetch(roomPath(conversation.current) + suffix, {
            credentials: "same-origin", cache: "no-store", signal: abort.signal,
          });
          if (abort.signal.aborted) return;
          if (response.status === 401 || response.status === 404) {
            setReady(false);
            setStatus(chatError(response));
            clearInterval(poll);
            return;
          }
          if (!response.ok) throw new Error("Message history is temporarily unavailable.");
          const page: History = await response.json();
          if (abort.signal.aborted) return;
          merge(page.messages);
          watermark = page.next_after_id;
          if (!initialized) {
            setOlder(page.next_before_id);
            initialized = true;
            break;
          }
          if (!page.has_more) break;
        } while (!abort.signal.aborted);
        if (!abort.signal.aborted) {
          setReady(true);
          setStatus("Connected");
        }
      } catch {
        if (!abort.signal.aborted) setStatus("Couldn’t refresh messages. Retrying shortly.");
      } finally {
        syncing = false;
      }
    }

    void (async () => {
      try {
        if (conversationId) {
          conversation.current = conversationId;
          setUser(currentUserId);
        } else {
          const response = await fetch("/api/conversations", {
            method: "POST",
            credentials: "same-origin",
            cache: "no-store",
            signal: abort.signal,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ listing_id: listingId }),
          });
          if (!response.ok) throw new Error(response.status === 401
            ? "Sign in to negotiate with this seller."
            : response.status === 409 ? "You cannot negotiate on your own listing."
              : "This conversation cannot be opened right now.");
          const room = await response.json();
          if (abort.signal.aborted) return;
          conversation.current = room.id;
          setUser(room.current_user_id);
        }
        poll = setInterval(() => { void syncHistory(); }, 20000);
        void syncHistory();
      } catch (error) {
        if (!abort.signal.aborted) setStatus(error instanceof Error && !(error instanceof TypeError)
          ? error.message : "No connection. Reopen the conversation to try again.");
      }
    })();
    return () => {
      abort.abort();
      clearInterval(poll);
      conversation.current = "";
    };
  }, [listingId, conversationId, currentUserId]);

  async function loadOlder() {
    const signal = controller.current?.signal;
    const room = conversation.current;
    if (!signal || signal.aborted || !room || !older || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const response = await fetch(roomPath(room) + `?before_id=${older}`, {
        credentials: "same-origin", cache: "no-store", signal,
      });
      if (!response.ok) throw new Error("Older messages could not be loaded.");
      const page: History = await response.json();
      if (signal.aborted) return;
      merge(page.messages);
      setOlder(page.next_before_id);
    } catch {
      if (!signal.aborted) setNotice("Older messages could not be loaded.");
    } finally {
      if (!signal.aborted) setLoadingOlder(false);
    }
  }

  async function send(retry = false) {
    const signal = controller.current?.signal;
    const room = conversation.current;
    if (!signal || signal.aborted || !room || !ready || sendPending.current) return;
    if ((!retry && (pending || !draft.trim())) || (retry && !pending)) return;
    const outgoing = retry && pending ? pending : { client_message_id: crypto.randomUUID(), body: draft.trim() };
    sendPending.current = true;
    setSending(true);
    setPending(outgoing);
    setNotice("Saving your message…");
    try {
      const response = await fetch(roomPath(room), {
        method: "POST", credentials: "same-origin", cache: "no-store", signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "message", ...outgoing }),
      });
      if (!response.ok) throw new Error(chatError(response));
      const message: ChatMessage = await response.json();
      if (signal.aborted) return;
      merge([message]);
      setPending(null);
      setDraft((previous) => previous.trim() === outgoing.body ? "" : previous);
      setNotice("Message saved.");
    } catch (error) {
      if (!signal.aborted) setNotice(error instanceof Error && !(error instanceof TypeError)
        ? error.message : "No connection. Retry this same message when you’re back online.");
    } finally {
      if (!signal.aborted) {
        sendPending.current = false;
        setSending(false);
      }
    }
  }
  return (
    <section
      aria-label={heading || "Seller negotiation"}
      className="mt-6 border-t border-[#D5D9CD] pt-5"
    >
      <h3 className="text-lg font-semibold">{heading || "Talk to the seller"}</h3>
      <p role="status" className="mt-1 text-sm text-[#5E675E]">
        {status}
      </p>
      <div className="my-4 max-h-64 space-y-3 overflow-y-auto rounded-lg border border-[#D5D9CD] p-3">
        {older && (
          <button
            onClick={() => void loadOlder()}
            disabled={loadingOlder}
            className="min-h-11 w-full text-sm text-[#A8442F]"
          >
            {loadingOlder ? "Loading…" : "Load older messages"}
          </button>
        )}
        {!messages.length && (
          <p className="text-sm text-[#5E675E]">
            Ask about price, availability, health records or collection.
          </p>
        )}
        {messages.map((m) => (
          <div
            key={m.id}
            className={`max-w-[90%] rounded-lg px-3 py-2 ${m.sender_id === user ? "ml-auto bg-[#DCE5D6]" : "bg-white"}`}
          >
            <p className="whitespace-pre-wrap break-words text-sm">{m.body}</p>
            <time
              dateTime={m.created_at}
              className="mt-1 block text-xs text-[#5E675E]"
            >
              {new Date(m.created_at).toLocaleTimeString("en-ZA", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </time>
          </div>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <label htmlFor={messageId} className="text-sm font-medium">
          Your message
        </label>
        <textarea
          id={messageId}
          maxLength={2000}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="mt-2 min-h-24 w-full rounded-lg border border-[#D5D9CD] bg-white p-3 text-base"
        />
        <button
          disabled={!ready || sending || !!pending || !draft.trim()}
          className="mt-3 min-h-11 rounded-lg bg-[#A8442F] px-5 text-sm font-semibold text-white"
        >
          Send message
        </button>
        {pending && !sending && (
          <button
            type="button"
            disabled={!ready}
            onClick={() => void send(true)}
            className="ml-3 min-h-11 text-sm text-[#A8442F]"
          >
            Retry same message
          </button>
        )}
      </form>
      {notice && (
        <p role="status" className="mt-3 text-sm text-[#5E675E]">
          {notice}
        </p>
      )}
    </section>
  );
}
