import { useEffect, useRef, useState } from "react";
import ChatPanel from "./ChatPanel";
import type { usePilotAuth } from "./AuthPanel";

type Room = { id: string; listing_title: string; participant_name: string; last_message_at: string };

function Inbox({ userId }: { userId: string }) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [selected, setSelected] = useState<Room | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const refresh = useRef<() => void>(() => {});
  useEffect(() => {
    let pending = false;
    const controller = new AbortController();
    async function load() {
      if (pending || controller.signal.aborted) return;
      pending = true;
      setLoading(true);
      try {
        const response = await fetch("/api/conversations", {
          credentials: "same-origin", cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) {
          if (response.status === 401) throw new Error("Sign in again to see your messages.");
          throw new Error("Messages could not be checked. Try Refresh.");
        }
        const data: { conversations: Room[] } = await response.json();
        if (!controller.signal.aborted) {
          if (!Array.isArray(data.conversations)) throw new Error("The inbox response was invalid.");
          setRooms(data.conversations);
          setError("");
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error && !(err instanceof TypeError) ? err.message : "Check your connection and try Refresh.");
        }
      } finally {
        pending = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    refresh.current = () => { void load(); };
    void load();
    return () => { controller.abort(); };
  }, []);

  return <section className="pudi-auth pudi-inbox" aria-label="Your conversations">
    <div className="pudi-inbox-header">
      <h3>Your messages</h3>
      <button type="button" className="small-button" disabled={loading} onClick={() => refresh.current()}>
        {loading ? "Checking…" : "Refresh"}
      </button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!loading && !error && !rooms.length && <p>Conversations appear here after the first message.</p>}
    <ul className="pudi-inbox-list">
      {rooms.map((room) => <li key={room.id}>
        <button type="button" onClick={() => setSelected(room)} aria-pressed={room.id === selected?.id}>
          <strong>{room.listing_title}</strong><span>{room.participant_name}</span>
        </button>
      </li>)}
    </ul>
    {selected && <ChatPanel key={selected.id} conversationId={selected.id} currentUserId={userId} heading={`Message ${selected.participant_name}`} />}
  </section>;
}

export default function PilotInbox({ auth }: { auth: ReturnType<typeof usePilotAuth> }) {
  return auth.status === "authenticated" ? <Inbox key={auth.user.id} userId={auth.user.id} /> : null;
}
