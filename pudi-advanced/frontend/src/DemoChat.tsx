import { useState } from "react";

type PracticeMessage = { id: number; body: string; role: "buyer" | "example" };

export default function DemoChat() {
  const [messages, setMessages] = useState<PracticeMessage[]>([]);
  const [draft, setDraft] = useState("");
  return (
    <section aria-labelledby="demo-chat-heading" className="mt-6 border-t border-[#D5D9CD] pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="demo-chat-heading" className="text-lg font-semibold">Try a seller conversation</h3>
        <span className="rounded-full bg-[#DCE5D6] px-3 py-1 text-xs font-semibold text-[#37533B]">Practice only</span>
      </div>
      <p className="mt-2 text-sm text-[#5E675E]">No seller is contacted. Messages are not saved and disappear when you close this listing. Replies are scripted examples, not AI.</p>
      <div role="log" aria-label="Practice conversation" aria-live="polite" className="my-4 max-h-64 space-y-3 overflow-y-auto rounded-lg border border-[#D5D9CD] p-3">
        {!messages.length && <p className="text-sm text-[#5E675E]">Try asking about availability, health records, or collection.</p>}
        {messages.map((message) => (
          <div key={message.id} className={`max-w-[90%] rounded-lg p-3 ${message.role === "buyer" ? "ml-auto bg-[#DCE5D6]" : "bg-white"}`}>
            <p className="mb-1 text-xs font-semibold text-[#5E675E]">{message.role === "buyer" ? "Your practice message" : "Scripted seller example"}</p>
            <p className="whitespace-pre-wrap break-words text-sm">{message.body}</p>
          </div>
        ))}
      </div>
      <form onSubmit={(event) => {
        event.preventDefault();
        if (!draft.trim() || messages.length >= 20) return;
        const body = draft.trim();
        const reply = /health|record|vaccin/i.test(body)
          ? "For a real purchase, ask the seller for vaccination records and arrange an inspection. This is an example response; no animal health claims are being made."
          : /price|offer|cost/i.test(body)
            ? "You could discuss the per-animal price, quantity, and collection costs here. This practice conversation does not create an offer or purchase."
            : "Thanks for your interest! In a live conversation you could arrange a viewing and confirm availability with the seller. These demo animals are not for sale.";
        setMessages((previous) => [...previous, { id: previous.length, body, role: "buyer" }, { id: previous.length + 1, body: reply, role: "example" }]);
        setDraft("");
      }}>
        <label htmlFor="practice-message" className="text-sm font-medium">Practice message</label>
        <textarea id="practice-message" maxLength={1000} value={draft} onChange={(event) => setDraft(event.target.value)} className="mt-2 min-h-24 w-full rounded-lg border border-[#D5D9CD] bg-white p-3 text-base" />
        <div className="mt-3 flex flex-wrap gap-3">
          <button disabled={!draft.trim() || messages.length >= 20} className="min-h-11 rounded-lg bg-[#A8442F] px-5 text-sm font-semibold text-white">Try message</button>
          <button type="button" onClick={() => { setMessages([]); setDraft(""); }} className="min-h-11 px-3 text-sm text-[#37533B]">Reset conversation</button>
        </div>
        {messages.length >= 20 && <p role="status" className="mt-2 text-sm">Practice limit reached. Reset the conversation to try again.</p>}
      </form>
    </section>
  );
}
