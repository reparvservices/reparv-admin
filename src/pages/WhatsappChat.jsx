import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FaWhatsapp } from "react-icons/fa";
import {
  FiArrowLeft,
  FiCheck,
  FiDownload,
  FiPlus,
  FiPaperclip,
  FiSearch,
  FiSend,
  FiX,
} from "react-icons/fi";
import { useAuth } from "../store/auth";
import { apiFetch } from "../lib/apiClient";

const field =
  "min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100";
const button =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-40";
const time = (value) =>
  new Date(value).toLocaleString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
const day = (value) =>
  new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
function number(value) {
  const raw = String(value || "").trim();
  if (!/^\+?[\d ()-]+$/.test(raw)) return "";
  const digits = raw.replace(/\D/g, "");
  if (!raw.startsWith("+") && /^[6-9]\d{9}$/.test(digits)) return "91" + digits;
  return /^[1-9]\d{9,14}$/.test(digits) ? digits : "";
}
async function request(url, options) {
  const res = await apiFetch(url, options);
  const data = res.status === 204 ? {} : await res.json();
  if (!res.ok) throw new Error(data.message || "Could not load WhatsApp.");
  return data;
}
function Avatar({ name }) {
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-semibold text-emerald-800">
      {name?.trim()?.[0]?.toUpperCase() || <FaWhatsapp size={20} />}
    </div>
  );
}
function AgentControls({ api, phone = "*", agent, onUpdate }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const global = phone === "*";
  const automatic = agent?.effective === "automatic";
  async function save(mode, audience = agent?.audience || "auto") {
    if (busy) return;
    if (
      global &&
      mode === "automatic" &&
      !window.confirm(
        "Enable Reaper for new messages in all chats using the inbox default? Reaper will process recent chat text with OpenAI and send real WhatsApp replies."
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const saved = await request(api + "/agent", {
        method: "POST",
        body: JSON.stringify({ phone, mode, audience }),
      });
      onUpdate(saved);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (!agent) return null;
  return (
    <section
      className={
        global
          ? "mb-3 rounded-xl border bg-slate-50 p-3"
          : "border-b bg-white px-4 py-2"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="font-semibold">
          {global
            ? "Inbox default"
            : automatic
            ? "Reaper · Automatic"
            : "Manual replies"}
        </div>
        <div
          className="flex gap-1 rounded-lg bg-slate-100 p-1"
          role="group"
          aria-label={global ? "Default reply mode" : "Chat reply mode"}
        >
          {["manual", "automatic"].map((mode) => (
            <button
              type="button"
              key={mode}
              aria-pressed={agent.effective === mode}
              disabled={busy}
              onClick={() => save(mode)}
              className={
                "rounded-md px-2 py-1.5 font-medium capitalize " +
                (agent.effective === mode
                  ? "bg-emerald-700 text-white shadow-sm"
                  : "text-slate-600")
              }
            >
              {mode}
            </button>
          ))}
        </div>
      </div>
      {global ? (
        <p className="mt-2 text-xs leading-4 text-slate-500">
          {automatic
            ? "Reaper replies to new messages. Manual overrides stay paused."
            : "Your team replies unless a chat has an override."}
        </p>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <label>
            Audience{" "}
            <select
              aria-label="Audience"
              className="rounded-lg border bg-white p-1 capitalize"
              disabled={busy}
              value={agent.audience}
              onChange={(e) => save(agent.mode, e.target.value)}
            >
              <option value="auto">Auto · {agent.detected}</option>
              <option value="partner">Partner</option>
              <option value="customer">Customer</option>
            </select>
          </label>
          {agent.mode === "inherit" ? (
            <span>Using inbox default</span>
          ) : (
            <button
              disabled={busy}
              onClick={() => save("inherit")}
              className="text-emerald-800 underline"
            >
              Use inbox default ({agent.defaultMode})
            </button>
          )}
          {agent.listingStep && (
            <span className="text-emerald-800">
              Listing · {agent.listingStep}
            </span>
          )}
          {agent.awaiting && <span>Awaiting confirmation</span>}
          {agent.notice && (
            <strong className="text-amber-800">{agent.notice}</strong>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
function Thread({ api, phone, name, back, templates, refresh }) {
  const [agent, setAgent] = useState(null);
  const [listings, setListings] = useState([]);
  const [messages, setMessages] = useState([]);
  const [more, setMore] = useState(false);
  const [reply, setReply] = useState(null);
  const latest = messages.at(-1);
  const missingWebhook =
    reply && latest?.direction === "inbound" && !latest.source;
  const [draft, setDraft] = useState("");
  const [template, setTemplate] = useState("");
  const [firstName, setFirstName] = useState(name?.split(" ")[0] || "");
  const [consent, setConsent] = useState(false);
  const [file, setFile] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [tick, setTick] = useState(0);
  const scroll = useRef(null);
  const newest = useRef(0);
  const seen = useRef(0);
  const sendingRef = useRef(false);
  const selected = templates.find((t) => t.name === template);
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    const poll = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const result = await request(api + "/messages?phone=" + phone, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setListings(result.listings || []);
        setAgent(result.agent);
        setReply(result.canReply);
        setLoadError("");
        const box = scroll.current;
        const nearEnd =
          box && box.scrollHeight - box.scrollTop - box.clientHeight < 100;
        const last = result.messages.at(-1)?.id || 0;
        if (!newest.current) setMore(result.hasMore);
        setMessages((old) => {
          const map = new Map(old.map((m) => [m.id, m]));
          for (const msg of result.messages) map.set(msg.id, msg);
          return [...map.values()].sort((a, b) => a.id - b.id);
        });
        if (last !== newest.current && (!newest.current || nearEnd))
          requestAnimationFrame(() => {
            if (box) box.scrollTop = box.scrollHeight;
          });
        newest.current = last;
        const inbound = result.messages
          .filter((m) => m.direction === "inbound")
          .at(-1)?.id;
        if (inbound && inbound > seen.current && !document.hidden) {
          await request(api + "/seen", {
            method: "POST",
            signal: controller.signal,
            body: JSON.stringify({ phone, through: inbound }),
          });
          seen.current = inbound;
          refresh();
        }
      } catch (e) {
        if (e.name !== "AbortError") setLoadError(e.message);
      } finally {
        busy = false;
      }
    };
    poll();
    const timer = setInterval(poll, 4000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [api, phone, tick, refresh]);
  async function older() {
    try {
      const page = await request(
        api + "/messages?phone=" + phone + "&beforeId=" + messages[0].id
      );
      const box = scroll.current;
      if (!box) return;
      const height = box.scrollHeight;
      setMessages((old) => [
        ...page.messages,
        ...old.filter((m) => !page.messages.some((p) => p.id === m.id)),
      ]);
      setMore(page.hasMore);
      requestAnimationFrame(() => {
        box.scrollTop += box.scrollHeight - height;
      });
    } catch (e) {
      setError(e.message);
    }
  }
  async function send(e) {
    e.preventDefault();
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError("");
    try {
      const form = new FormData();
      if (file && !template) {
        form.set("attachment", file);
        form.set("text", draft.trim());
        form.set("phone", phone);
      }
      const data = await request(api + "/send", {
        method: "POST",
        body:
          file && !template
            ? form
            : JSON.stringify(
                template
                  ? { phone, template, firstName, consent }
                  : { phone, text: draft.trim() }
              ),
      });
      if (!template) {
        setDraft("");
        setFile(null);
      }
      setConsent(false);
      setTemplate("");
      if (data.history_pending)
        setError(
          "Meta accepted this message but history could not be saved. Do not resend."
        );
      if (scroll.current)
        scroll.current.scrollTop = scroll.current.scrollHeight;
    } catch (e) {
      setError(e.message);
    } finally {
      sendingRef.current = false;
      setSending(false);
      setTick((t) => t + 1);
      refresh();
    }
  }
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#f1f5f3]">
      <header className="flex items-center gap-3 border-b bg-white px-4 py-3">
        <button aria-label="Back to inbox" onClick={back} className="md:hidden">
          <FiArrowLeft size={20} />
        </button>
        <Avatar name={name} />
        <div className="min-w-0">
          <h2 className="truncate font-semibold">{name || "+" + phone}</h2>
          <p className="text-xs text-slate-500">
            {name && "+" + phone + " · "}
            {reply === null
              ? "Loading…"
              : reply
              ? "Reply window open"
              : "Template required"}
          </p>
        </div>
      </header>
      <AgentControls
        api={api}
        agent={agent}
        phone={phone}
        onUpdate={(saved) => {
          setAgent(saved);
          setTick((v) => v + 1);
          refresh();
        }}
      />
      {listings.length > 0 && (
        <details className="max-h-52 overflow-auto border-b bg-emerald-50 px-4 py-2 text-sm">
          <summary className="cursor-pointer font-semibold text-emerald-900">
            Property submissions · Latest #{listings[0].id}
          </summary>
          {listings.map((item) => (
            <article key={item.id} className="my-2 rounded-lg bg-white p-3">
              <h3 className="font-semibold">Listing #{item.id}</h3>
              <p className="whitespace-pre-wrap break-words">{item.summary}</p>
              {item.propertyId ? (
                <strong>Partner draft #{item.propertyId}</strong>
              ) : item.signupPending ? (
                <strong>Awaiting partner registration</strong>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {item.photos?.map((url, index) => (
                  <a key={url} href={url} target="_blank" rel="noreferrer">
                    <img
                      className="h-16 w-20 rounded object-cover"
                      src={url}
                      alt={"Property photo " + (index + 1)}
                    />
                  </a>
                ))}
              </div>
            </article>
          ))}
        </details>
      )}
      <div ref={scroll} className="min-h-0 flex-1 overflow-y-auto p-4 md:px-7">
        {more && (
          <button
            className="mx-auto mb-3 block text-xs font-semibold text-emerald-800"
            onClick={older}
          >
            Load older messages
          </button>
        )}
        {reply !== null && !messages.length && (
          <p className="mt-8 text-center text-sm text-slate-500">
            Start this conversation with an approved template.
          </p>
        )}
        {messages.map((m, i) => {
          const out = m.direction === "outbound";
          return (
            <div key={m.id}>
              {(!i ||
                day(m.created_at) !== day(messages[i - 1].created_at)) && (
                <div className="my-4 text-center text-xs text-slate-500">
                  {day(m.created_at)}
                </div>
              )}
              <div
                className={
                  "mb-2 flex " + (out ? "justify-end" : "justify-start")
                }
              >
                <div
                  className={
                    "max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-sm md:max-w-[72%] " +
                    (out
                      ? "rounded-tr-sm bg-[#d6f5e4]"
                      : "rounded-tl-sm bg-white")
                  }
                >
                  {out && m.source && (
                    <div className="mb-1 text-xs font-semibold text-emerald-800">
                      {m.source}
                      {m.template_name ? " · " + m.template_name : ""}
                    </div>
                  )}
                  <div className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                    {m.body}
                  </div>
                  {!!m.has_media && (
                    <a
                      href={api + "/media/" + m.id}
                      className="mt-2 flex items-center gap-1 text-emerald-800 underline"
                    >
                      <FiDownload />
                      Download attachment
                    </a>
                  )}
                  <div className="mt-1 flex items-center justify-end gap-1 text-[11px] text-slate-500">
                    {time(m.created_at)}
                    {out && m.delivery && (
                      <span
                        className={
                          "flex items-center gap-0.5 " +
                          (m.delivery === "failed"
                            ? "font-semibold text-red-700"
                            : m.delivery === "read"
                            ? "text-blue-700"
                            : "")
                        }
                      >
                        {m.delivery !== "failed" && <FiCheck />}
                        {m.delivery}
                        {m.failure_code && m.delivery === "failed"
                          ? " (" + m.failure_code + ")"
                          : ""}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {agent?.effective === "automatic" ? (
        <div className="flex items-center justify-between gap-2 border-t bg-white px-4 py-3 text-sm">
          {missingWebhook ? (
            <span role="alert" className="text-amber-900">
              Reaper skipped this message because the webhook did not record
              verification. Take over to reply and check the hosted API.
            </span>
          ) : (
            <span>Reaper handles new verified messages.</span>
          )}
          <button
            onClick={async () => {
              try {
                setAgent(
                  await request(api + "/agent", {
                    method: "POST",
                    body: JSON.stringify({
                      phone,
                      mode: "manual",
                      audience: agent.audience,
                    }),
                  })
                );
                refresh();
              } catch (e) {
                setError(e.message);
              }
            }}
            className={button}
          >
            Take over
          </button>
          {error && <span role="alert">{error}</span>}
        </div>
      ) : (
        <form
          onSubmit={send}
          className="max-h-[54%] overflow-y-auto border-t bg-white p-3 md:p-4"
        >
          {(error || loadError) && (
            <p role="alert" className="mb-2 text-sm text-red-700">
              {error || loadError}
            </p>
          )}
          {reply === false && (
            <p className="mb-2 text-xs text-slate-600">
              You can send text for 24 hours after a customer replies. Choose a
              template to start a new conversation.
            </p>
          )}
          {file && !selected && (
            <button
              type="button"
              disabled={sending}
              onClick={() => setFile(null)}
              className="mb-2 flex max-w-full items-center gap-2 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-900"
            >
              <span className="truncate">{file.name}</span>
              <FiX />
            </button>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {reply && !selected && (
              <label
                title="Attach JPEG, PNG or PDF (up to 5 MB)"
                className="cursor-pointer p-1 text-slate-600"
              >
                <FiPaperclip size={19} />
                <input
                  type="file"
                  aria-label="Attach image or PDF"
                  className="sr-only"
                  accept="image/jpeg,image/png,application/pdf"
                  disabled={sending}
                  onChange={(e) => {
                    const next = e.target.files?.[0];
                    e.target.value = "";
                    if (!next) return;
                    if (
                      next.size > 5242880 ||
                      !["image/png", "image/jpeg", "application/pdf"].includes(
                        next.type
                      )
                    ) {
                      setError("Choose a JPEG, PNG or PDF up to 5 MB.");
                      return;
                    }
                    setError("");
                    setFile(next);
                  }}
                />
              </label>
            )}
            <select
              aria-label="Message type"
              className={field + " max-w-full"}
              disabled={sending}
              value={template}
              onChange={(e) => {
                setTemplate(e.target.value);
                setFile(null);
                setConsent(false);
                setError("");
              }}
            >
              <option value="">
                {reply ? "Text reply" : "Choose a template"}
              </option>
              {templates.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.label}
                </option>
              ))}
            </select>
            {selected ? (
              <input
                className={field + " flex-1"}
                aria-label="First name"
                placeholder="First name"
                disabled={sending}
                value={firstName}
                maxLength={100}
                onChange={(e) => setFirstName(e.target.value)}
              />
            ) : (
              reply && (
                <textarea
                  className={field + " flex-1 resize-none"}
                  rows={1}
                  maxLength={file ? 1024 : 4096}
                  disabled={sending}
                  placeholder={file ? "Optional caption" : "Write a reply"}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      e.currentTarget.form.requestSubmit();
                    }
                  }}
                />
              )
            )}
            <button
              className={button + " ml-auto"}
              disabled={
                sending ||
                (selected
                  ? !firstName.trim() || !consent
                  : !reply ||
                    (!file && !draft.trim()) ||
                    (file && draft.length > 1024))
              }
            >
              <FiSend />
              {sending ? "Sending…" : "Send"}
            </button>
          </div>
          {selected && (
            <>
              <p className="my-3 whitespace-pre-line rounded-xl bg-slate-50 p-3 text-sm">
                {selected.body.replace(
                  "{{1}}",
                  () => firstName || "[First name]"
                )}
              </p>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                This person opted in to receive this type of WhatsApp message.
              </label>
            </>
          )}
        </form>
      )}
    </section>
  );
}
export default function WhatsappChat() {
  const [defaultMode, setDefaultMode] = useState(null);
  const { URI } = useAuth();
  const api = URI + "/admin/whatsapp-chat";
  const [params, setParams] = useSearchParams();
  const phone = number(params.get("phone"));
  const [list, setList] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(60);
  const [more, setMore] = useState(false);
  const [newChat, setNewChat] = useState(false);
  const [recipient, setRecipient] = useState("");
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);
  const current = list.find((c) => c.phone_e164 === phone);
  useEffect(() => {
    const c = new AbortController();
    let busy = false;
    async function load() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const data = await request(
          api + "/conversations?" + new URLSearchParams({ q: query, limit }),
          { signal: c.signal }
        );
        if (c.signal.aborted) return;
        setDefaultMode(data.defaultMode);
        setList(data.conversations);
        setTemplates(data.templates || []);
        setMore(data.hasMore);
        setError("");
      } catch (e) {
        if (e.name !== "AbortError") setError(e.message);
      } finally {
        busy = false;
      }
    }
    const timer = setTimeout(load, 180);
    const interval = setInterval(load, 6000);
    return () => {
      c.abort();
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [api, query, limit, tick]);
  return (
    <div className="flex h-full min-h-0 overflow-hidden border border-slate-200 bg-white text-slate-900 md:rounded-2xl">
      <aside
        className={
          (phone ? "hidden md:flex" : "flex") +
          " w-full min-h-0 shrink-0 flex-col border-r md:w-[34%] md:min-w-[265px] md:max-w-[390px]"
        }
      >
        <div className="border-b p-4">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h1 className="flex items-center gap-2 text-lg font-semibold">
              <FaWhatsapp className="text-emerald-600" size={23} />
              WhatsApp Inbox
            </h1>
            <button
              aria-label="New conversation"
              title="New conversation"
              className="rounded-full bg-emerald-700 p-2 text-white"
              onClick={() => setNewChat((v) => !v)}
            >
              {newChat ? <FiX /> : <FiPlus />}
            </button>
          </div>
          <AgentControls
            api={api}
            agent={defaultMode && { effective: defaultMode }}
            onUpdate={(saved) => {
              setDefaultMode(saved.defaultMode);
              refresh();
            }}
          />
          {newChat ? (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (number(recipient)) {
                  setParams({ phone: number(recipient) });
                  setNewChat(false);
                  setRecipient("");
                  setQuery("");
                }
              }}
            >
              <input
                autoFocus
                type="tel"
                className={field + " flex-1"}
                placeholder="+91 phone number"
                aria-label="WhatsApp number"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
              />
              <button className={button} disabled={!number(recipient)}>
                Open
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-2 rounded-xl bg-slate-100 px-3">
              <FiSearch className="text-slate-400" />
              <input
                className="w-full bg-transparent py-2.5 text-sm outline-none"
                placeholder="Search name or number"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(60);
                }}
              />
            </div>
          )}
        </div>
        {error && (
          <p role="alert" className="p-3 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex-1 overflow-y-auto">
          {!list.length && !error && (
            <p className="p-5 text-sm text-slate-500">
              No conversations found.
            </p>
          )}
          {list.map((c) => (
            <button
              key={c.phone_e164}
              onClick={() => setParams({ phone: c.phone_e164 })}
              className={
                "flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3 text-left hover:bg-slate-50 " +
                (phone === c.phone_e164 ? "bg-emerald-50" : "")
              }
            >
              <Avatar name={c.customer_name} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="flex-1 truncate text-sm font-semibold">
                    {c.customer_name || "+" + c.phone_e164}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {day(c.created_at) === day(Date.now())
                      ? time(c.created_at)
                      : day(c.created_at)}
                  </span>
                </div>
                {c.notice ? (
                  <div className="truncate text-xs font-semibold text-amber-800">
                    {c.notice}
                  </div>
                ) : (
                  (c.agent_mode === "automatic" ||
                    (!["manual", "automatic"].includes(c.agent_mode) &&
                      defaultMode === "automatic")) && (
                    <div className="text-xs font-medium text-emerald-700">
                      Reaper · Automatic
                    </div>
                  )
                )}
                <div className="mt-1 flex items-center gap-2">
                  <span className="flex-1 truncate text-xs text-slate-500">
                    {c.direction === "outbound" ? "You: " : ""}
                    {c.last_message}
                  </span>
                  {Number(c.unread) > 0 && (
                    <span className="rounded-full bg-emerald-700 px-2 text-xs text-white">
                      {c.unread}
                    </span>
                  )}
                </div>
              </div>
            </button>
          ))}
          {more && limit < 500 && (
            <button
              className="w-full p-3 text-sm text-emerald-800"
              onClick={() => setLimit((v) => Math.min(v + 60, 500))}
            >
              Load more
            </button>
          )}
        </div>
      </aside>
      {phone ? (
        <Thread
          key={phone}
          phone={phone}
          name={current?.customer_name}
          templates={templates}
          back={() => setParams({})}
          api={api}
          refresh={refresh}
        />
      ) : (
        <div className="hidden flex-1 flex-col items-center justify-center bg-slate-50 p-8 text-center md:flex">
          <FaWhatsapp size={48} className="mb-4 text-emerald-600" />
          <h2 className="text-xl font-semibold">Select a conversation</h2>
          <p className="mt-2 text-sm text-slate-500">
            Choose a contact or use + to start a chat.
          </p>
        </div>
      )}
    </div>
  );
}
