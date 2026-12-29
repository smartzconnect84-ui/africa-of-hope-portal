import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowUp, Check, Copy, MessageSquare, Plus, Square, SquarePen, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../context/AppContext";
import { useAssistantVisibility } from "../../context/AssistantVisibility";
import { streamAssistant, AssistantError, cleanAssistantOutput, plainMaterialText, type AssistantMessage } from "../../lib/assistant";
import { answerLocally } from "../../lib/assistantOffline";
import { cn } from "@/aoh/lib/utils";
import { newId } from "@/aoh/lib/ids";
import { saveAssistantResearchDraft } from "@/aoh/lib/assistantResearch";

interface ChatBubble {
  id: string;
  role: "user" | "assistant" | "error";
  content: string;
  complete?: boolean;
}

interface SavedChat {
  id: string;
  title: string;
  updatedAt: number;
  bubbles: ChatBubble[];
}

const MAX_CHATS = 20;

function chatsKey(userId: string | null | undefined) {
  return `aoh-assistant-chats-${userId ?? "guest"}`;
}

function loadChats(key: string): SavedChat[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c): c is SavedChat => Boolean(c) && typeof c.id === "string" && Array.isArray(c.bubbles))
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
      .slice(0, MAX_CHATS);
  } catch {
    return [];
  }
}

function persistChats(key: string, chats: SavedChat[]) {
  try {
    localStorage.setItem(key, JSON.stringify(chats.slice(0, MAX_CHATS)));
  } catch {
    /* storage may be unavailable (private mode, quota) */
  }
}

function suggestionsFor(role: string | null): string[] {
  if (!role) {
    return [
      "What programmes do you offer?",
      "Help me write a professional letter",
      "Explain a topic for my studies",
    ];
  }
  if (role === "Student") {
    return ["How much do I still owe in fees?", "What quizzes do I have coming up?", "What programmes am I enrolled in?"];
  }
  if (role === "Teacher-Instructor") {
    return ["How many students are in my cohorts?", "How do quiz attempts get graded?"];
  }
  return ["Give me a quick overview of the academy right now", "How many students are active?"];
}

export default function HopeAssistant() {
  const { state, currentUser } = useApp();
  const { hidden } = useAssistantVisibility();
  const [open, setOpen] = useState(false);
  // Hidden only until the page is refreshed (not saved anywhere).
  const [dismissed, setDismissed] = useState(false);
  const [bubbles, setBubbles] = useState<ChatBubble[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [lessonSavedIds, setLessonSavedIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [inputNotice, setInputNotice] = useState("");
  const [materialCohortId, setMaterialCohortId] = useState("");
  const [chatId, setChatId] = useState<string | null>(null);
  const [chats, setChats] = useState<SavedChat[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const userKey = currentUser?.id ?? null;
  // Hooks must run on every render, before any early return below.
  const suggestions = useMemo(() => suggestionsFor(currentUser?.role ?? null), [currentUser?.role]);

  // Load this account's saved chats. Never carry another account's history.
  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBubbles([]);
    setDraft("");
    setInputNotice("");
    setSending(false);
    setChatId(null);
    setLessonSavedIds([]);
    setChats(loadChats(chatsKey(userKey)));
  }, [userKey]);

  // Keep the sidebar list in step with the open conversation.
  useEffect(() => {
    if (!chatId || sending) return;
    const firstUser = bubbles.find((b) => b.role === "user" && b.content.trim());
    if (!firstUser) return;
    const title = firstUser.content.trim().replace(/\s+/g, " ").slice(0, 48);
    setChats((prev) => {
      const next = [{ id: chatId, title, updatedAt: Date.now(), bubbles }, ...prev.filter((c) => c.id !== chatId)].slice(0, MAX_CHATS);
      persistChats(chatsKey(userKey), next);
      return next;
    });
  }, [bubbles, chatId, sending, userKey]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [bubbles, sending]);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // Step aside whenever a dialog, drawer or popover is open (messaging, notifications,
  // forms...) so the launcher never covers the action the person is doing.
  const [covered, setCovered] = useState(false);
  useEffect(() => {
    const COVER = '[role="dialog"],[role="alertdialog"],[data-assistant-cover]';
    let frame = 0;
    const check = () => {
      frame = 0;
      setCovered(Boolean(document.querySelector(COVER)));
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(check); };
    check();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => { observer.disconnect(); if (frame) window.cancelAnimationFrame(frame); };
  }, []);

  if (!state.settings.assistantEnabled || hidden || dismissed) return null;

  const configuredLabel = state.websiteSettings.assistantLauncherLabel?.trim();
  const label = !configuredLabel || /luna|hope assistant|afrohope ai/i.test(configuredLabel)
    ? "AOH AI"
    : configuredLabel;
  const surface: "public" | "portal" = currentUser ? "portal" : "public";
  // Only Instructors, Staff and Admin accounts may save research into the Resource Center.
  // Explicit staff allowlist: every non-student staff role qualifies; Students never see the save control.
  const STAFF_SAVE_ROLES = ["Teacher-Instructor", "Registrar", "Admission Officer", "Finance Officer", "School Admin", "Super Admin", "Director of Education", "Founder", "CEO", "Program Director", "Coordinator", "Research Officer", "Executive Assistant", "Data Entry Officer", "Public Relations Officer", "Customer Care Officer"] as const;
  const canSaveMaterial = !!currentUser && (STAFF_SAVE_ROLES as readonly string[]).includes(currentUser.role);
  const materialCohorts = (state.cohorts ?? []).filter((c) => !currentUser || currentUser.role !== "Teacher-Instructor" || c.teacherId === currentUser.id).slice(0, 50);

  function saveToMaterials(bubbleId: string, content: string) {
    const text = plainMaterialText(content);
    if (!text) return;
    const cohort = (state.cohorts ?? []).find((c) => c.id === (materialCohortId || materialCohorts[0]?.id)) ?? null;
    const program = (state.programs ?? []).find((p) => p.id === cohort?.programId) ?? null;
    try {
      const key = "aoh-assistant-material-queue";
      const existing = JSON.parse(localStorage.getItem(key) ?? "[]");
      const queue = Array.isArray(existing) ? existing : [];
      const title = text.split("\n").map((line) => line.trim()).find(Boolean)?.slice(0, 80) || "AOH AI resource";
      queue.push({ id: newId(), title, body: text, savedAt: new Date().toISOString(), savedBy: currentUser?.id ?? null, programId: program?.id ?? null, cohortId: cohort?.id ?? null, programTitle: program?.title ?? null, cohortName: cohort?.name ?? null });
      localStorage.setItem(key, JSON.stringify(queue.slice(-20)));
      window.dispatchEvent(new CustomEvent("aoh:assistant-material", { detail: { count: queue.length, programId: program?.id ?? null, cohortId: cohort?.id ?? null } }));
      setSavedIds((prev) => (prev.includes(bubbleId) ? prev : [...prev, bubbleId]));
    } catch { /* storage unavailable — guidance below still shows */ }
  }

  async function saveToLessonBuilder(bubbleId: string, content: string) {
    if (!currentUser) return;
    const body = content.trim();
    if (!body) return;
    const firstLine = body.split("\n").map((line) => line.replace(/^[#>*_\-\s]+/, "").trim()).find(Boolean) || "AOH AI research";
    try {
      await saveAssistantResearchDraft({ ownerId: currentUser.id, title: firstLine.slice(0, 120), content: body });
      window.dispatchEvent(new CustomEvent("aoh:assistant-lesson-draft", { detail: { savedBy: currentUser.id } }));
      setLessonSavedIds((prev) => (prev.includes(bubbleId) ? prev : [...prev, bubbleId]));
      toast.success("Saved to Lesson Builder drafts.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the lesson draft.");
    }
  }

  async function send(text: string) {
    const content = text.trim();
    if (!content || content.length > 1500 || sending) return;
    if (/data:image\//i.test(content) || /<\s*img\b/i.test(content) || /!\[[^\]]*\]\([^)]+\)/.test(content)) {
      setInputNotice("AOH AI accepts text only. Remove images, image links or files and send your question as text.");
      return;
    }
    setInputNotice("");
    if (!chatId) setChatId(newId());
    const history: AssistantMessage[] = [
      ...bubbles.filter((b) => b.role === "user" || (b.role === "assistant" && b.complete)).map((b) => ({ role: b.role as "user" | "assistant", content: b.content })),
      { role: "user", content },
    ];
    setBubbles((prev) => [...prev, { id: newId(), role: "user", content }]);
    setDraft("");
    setSending(true);

    const assistantId = newId();
    setBubbles((prev) => [...prev, { id: assistantId, role: "assistant", content: "" }]);

    const controller = new AbortController();
    let receivedText = false;
    abortRef.current = controller;
    try {
      await streamAssistant({
        messages: history,
        surface,
        signal: controller.signal,
        onDelta: (delta) => {
          receivedText = receivedText || Boolean(delta.trim());
          if (!controller.signal.aborted) setBubbles((prev) => prev.map((b) => (b.id === assistantId ? { ...b, content: b.content + delta } : b)));
        },
      });
      if (!controller.signal.aborted) setBubbles((prev) => prev.map((b) => b.id === assistantId ? { ...b, content: cleanAssistantOutput(b.content), complete: true } : b));
    } catch (e) {
      if (controller.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) {
        setBubbles((prev) => prev.filter((b) => !(b.id === assistantId && b.content === "")));
        return;
      }
      const code = e instanceof AssistantError ? e.code : "unavailable";
      // The live assistant currently rejects signed-out visitors; say so plainly instead of asking them to use the portal.
      const publicBlocked = surface === "public" && ["unauthorized", "auth_required", "forbidden"].includes(code);
      const message = publicBlocked
        ? "The full AI chat is available after you sign in. Here is what I can answer from the school's public information."
        : e instanceof AssistantError ? e.message : "AOH AI is unavailable right now. Please try again shortly.";
      // Preserve the actual failure, even when a limited local answer is available.
      // Local/failed/partial replies must never become AI conversation context.
      const hasPartialReply = receivedText;
      if (!hasPartialReply && (["missing_key", "unavailable", "network", "timeout", "server_error", "empty"].includes(code) || publicBlocked)) {
        const local = answerLocally(content, {
          academyName: state.settings.academyName,
          programmes: state.programs.map((p) => ({ title: p.title, category: p.category, description: p.description })),
          contactEmail: state.settings.contactEmail,
          contactPhone: state.settings.contactPhone,
          address: state.settings.address,
          intakeStatus: state.settings.intakeStatus,
        });
        if (local) {
          setBubbles((prev) => [
            ...prev.map((b) => (b.id === assistantId ? { ...b, content: `**Limited local response — not an AI answer**\n\n${local}` } : b)),
            { id: newId(), role: "error", content: message },
          ]);
          return;
        }
      }
      setBubbles((prev) => {
        const withoutEmptyDraft = prev.filter((b) => !(b.id === assistantId && b.content === ""));
        return [...withoutEmptyDraft, { id: newId(), role: "error", content: message }];
      });
    } finally {
      if (abortRef.current === controller) {
        setSending(false);
        abortRef.current = null;
      }
    }
  }

  function newChat() {
    abortRef.current?.abort();
    abortRef.current = null;
    setBubbles([]);
    setDraft("");
    setInputNotice("");
    setSending(false);
    setChatId(null);
    inputRef.current?.focus();
  }

  function openChat(id: string) {
    const chat = chats.find((c) => c.id === id);
    if (!chat) return;
    abortRef.current?.abort();
    abortRef.current = null;
    setInputNotice("");
    setSending(false);
    setChatId(chat.id);
    setBubbles(chat.bubbles.some((b) => !b.complete && b.role === "assistant") ? chat.bubbles.map((b) => ({ ...b, complete: true })) : chat.bubbles);
    setOpen(true);
  }

  function deleteChat(id: string) {
    setChats((prev) => {
      const next = prev.filter((c) => c.id !== id);
      persistChats(chatsKey(userKey), next);
      return next;
    });
    if (id === chatId) newChat();
  }

  function stop() {
    abortRef.current?.abort();
  }

  function copyReply(id: string, content: string) {
    void navigator.clipboard?.writeText(content).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
    }).catch(() => undefined);
  }

  const firstName = currentUser?.name?.split(" ")[0];
  const recentChats = chats.slice(0, 12);

  return (
    <>
      {!open && (
        <div
          className={cn(
            "fixed z-40",
            surface === "portal" ? "bottom-4 right-4" : "bottom-5 right-5 max-sm:bottom-4 max-sm:right-3",
          )}
        >
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={label}
            className={cn(
              "flex h-9 items-center gap-1.5 rounded-full bg-[#171717] text-[11px] font-semibold text-white shadow-lg transition hover:bg-black max-sm:h-11",
              surface === "portal"
                ? "w-9 justify-center p-0 max-sm:w-11 lg:w-auto lg:justify-start lg:px-3"
                : "px-3 max-sm:w-11 max-sm:justify-center max-sm:p-0",
            )}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span className={surface === "portal" ? "sr-only lg:not-sr-only" : "max-sm:sr-only"}>{label}</span>
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Hide assistant until the page is refreshed"
            title="Hide"
            className="group absolute grid h-11 w-11 place-items-center rounded-full text-white"
            style={{ right: -18, top: -18 }}
          >
            <span className="grid h-5 w-5 place-items-center rounded-full border border-white bg-slate-700 shadow group-hover:bg-black">
              <X className="h-3 w-3" />
            </span>
          </button>
        </div>
      )}

      {open && (
        <div
          data-assistant-cover
          className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/40 sm:items-center sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={label}
            data-aoh-assistant
            className="flex h-full w-full max-w-[1100px] overflow-hidden bg-[#ffffff] text-[#0d0d0d] sm:h-[min(760px,calc(100dvh-2rem))] sm:rounded-2xl sm:border sm:border-black/10 sm:shadow-2xl"
          >
            {/* Sidebar — chat history, as in ChatGPT. Hidden on phones. */}
            <aside className="hidden w-60 shrink-0 flex-col border-r border-black/10 bg-[#f9f9f9] sm:flex">
              <div className="flex items-center justify-between px-2.5 py-2.5">
                <span className="px-1.5 text-[13px] font-semibold tracking-tight">{label}</span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close assistant"
                  className="grid h-8 w-8 place-items-center rounded-lg text-[#5d5d5d] hover:bg-[#ececec]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="px-2">
                <button
                  type="button"
                  onClick={newChat}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm font-medium hover:bg-[#ececec]"
                >
                  <SquarePen className="h-4 w-4" /> New chat
                </button>
              </div>
              <div className="mt-3 flex-1 overflow-y-auto px-2 pb-2">
                <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-[#8f8f8f]">Chats</p>
                {recentChats.length === 0 ? (
                  <p className="px-2 py-3 text-xs text-[#8f8f8f]">Your chats will appear here.</p>
                ) : (
                  <ul className="space-y-0.5">
                    {recentChats.map((chat) => (
                      <li key={chat.id} className="group flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openChat(chat.id)}
                          className={cn(
                            "min-w-0 flex-1 truncate rounded-lg px-2 py-2 text-left text-[13px] hover:bg-[#ececec]",
                            chat.id === chatId && "bg-[#ececec] font-medium",
                          )}
                          title={chat.title}
                        >
                          {chat.title || "New chat"}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteChat(chat.id)}
                          aria-label={`Delete chat ${chat.title}`}
                          className="grid h-7 w-7 place-items-center rounded-md text-[#8f8f8f] opacity-0 transition hover:bg-[#e3e3e3] group-hover:opacity-100 focus-visible:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="border-t border-black/10 px-3 py-2.5">
                <p className="truncate text-[13px] font-medium">{currentUser?.name ?? "Guest"}</p>
                <p className="truncate text-[11px] text-[#8f8f8f]">{currentUser?.role ?? "Public visitor"}</p>
              </div>
            </aside>

            {/* Main column */}
            <div className="flex min-w-0 flex-1 flex-col">
              <header className="flex h-14 shrink-0 items-center gap-1 border-b border-black/5 px-2.5">
                <button
                  type="button"
                  onClick={newChat}
                  aria-label="New chat"
                  title="New chat"
                  className="grid h-9 w-9 place-items-center rounded-lg text-[#424242] hover:bg-[#f4f4f4] sm:hidden"
                >
                  <Plus className="h-[18px] w-[18px]" />
                </button>
                <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5 sm:justify-start sm:pl-1">
                  <span className="truncate text-[15px] font-semibold">{chatId ? "Chat" : label}</span>
                  <span className="hidden rounded-full border border-black/10 px-2 py-0.5 text-[10px] font-medium text-[#5d5d5d] sm:inline">
                    School assistant
                  </span>
                </div>
                <button
                  type="button"
                  onClick={newChat}
                  aria-label="New chat"
                  title="New chat"
                  className="hidden h-9 w-9 place-items-center rounded-lg text-[#424242] hover:bg-[#f4f4f4] sm:grid"
                >
                  <SquarePen className="h-[18px] w-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close assistant"
                  className="grid h-9 w-9 place-items-center rounded-lg text-[#424242] hover:bg-[#f4f4f4] sm:hidden"
                >
                  <X className="h-[18px] w-[18px]" />
                </button>
              </header>

              <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
                {bubbles.length === 0 ? (
                  <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center text-center">
                    <h2 className="text-[26px] font-semibold tracking-tight sm:text-[30px]">
                      {firstName ? `What can I help with, ${firstName}?` : "What can I help with?"}
                    </h2>
                    <p className="mt-2 text-sm text-[#6b6b6b]">
                      Ask about {state.settings.academyName || "AFRICA OF HOPE"}, your studies or anything else.
                    </p>
                    <div className="mt-7 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
                      {suggestions.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => void send(s)}
                          className="rounded-2xl border border-black/10 px-3 py-2.5 text-left text-[13px] text-[#2f2f2f] transition hover:bg-[#f7f7f8] sm:max-w-[220px]"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="mx-auto max-w-2xl space-y-6">
                    {bubbles.map((b) => {
                      const replyText = b.role === "assistant" ? cleanAssistantOutput(b.content) : b.content;
                      return (
                      <div key={b.id} className={cn("flex", b.role === "user" ? "justify-end" : "justify-start")}>
                        {b.role === "error" ? (
                          <p className="max-w-full rounded-2xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700">{b.content}</p>
                        ) : b.role === "user" ? (
                          <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-3xl bg-[#f4f4f4] px-4 py-2.5 text-[15px] leading-relaxed">{b.content}</p>
                        ) : (
                          <div className="flex w-full gap-3">
                            <span className="mt-0.5 grid h-7 w-7 flex-none place-items-center rounded-full border border-black/10 bg-[#ffffff] text-[10px] font-semibold text-[#0d0d0d]">
                              AI
                            </span>
                            <div className="min-w-0 flex-1 break-words text-[15px] leading-7 [overflow-wrap:anywhere]">
                              {replyText ? (
                                <>
                                  <div className="[&_a]:break-words [&_a]:underline [&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-black/15 [&_blockquote]:pl-3 [&_blockquote]:text-[#4a4a4a] [&_code]:rounded [&_code]:bg-[#f4f4f4] [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[13px] [&_h1]:my-3 [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:my-3 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:my-2 [&_h3]:font-semibold [&_li]:my-1 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-[#0d0d0d] [&_pre]:p-3 [&_pre]:text-[13px] [&_pre]:text-white [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_table]:my-2 [&_table]:w-full [&_td]:border [&_td]:border-black/10 [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-black/10 [&_th]:bg-[#f9f9f9] [&_th]:px-2 [&_th]:py-1 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5">
                                    <ReactMarkdown
                                      remarkPlugins={[remarkGfm]}
                                      components={{
                                        img: ({ alt }) => (alt ? <span>{alt}</span> : null),
                                        a: ({ children, href, title }) => (
                                          <a href={href} title={title} target="_blank" rel="noopener noreferrer">{children}</a>
                                        ),
                                        table: ({ children }) => (
                                          <div className="my-3 overflow-x-auto">
                                            <table>{children}</table>
                                          </div>
                                        ),
                                      }}
                                    >
                                      {replyText}
                                    </ReactMarkdown>
                                  </div>
                                  {b.complete && (
                                    <div className="mt-1 flex items-center gap-1 text-[#6b6b6b]">
                                      <button type="button" onClick={() => copyReply(b.id, replyText)} aria-label="Copy reply" className="grid h-8 w-8 place-items-center rounded-lg hover:bg-[#f4f4f4]">
                                        {copiedId === b.id ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                                      </button>
                                    </div>
                                  )}
                                  {b.complete && canSaveMaterial && (
                                    <div className="mt-2 space-y-1.5">
                                      {materialCohorts.length > 0 && (
                                        <label className="flex items-center gap-1.5 text-xs text-[#6b6b6b]">Course:
                                          <select value={materialCohortId || materialCohorts[0].id} onChange={(e) => setMaterialCohortId(e.target.value)} className="max-w-[200px] rounded-full border border-black/10 bg-[#ffffff] px-2 py-1 text-xs" aria-label="Course for training material">
                                            {materialCohorts.map((c) => (
                                              <option key={c.id} value={c.id}>{(state.programs ?? []).find((p) => p.id === c.programId)?.title ?? "Course"} · {c.name}</option>
                                            ))}
                                          </select>
                                        </label>
                                      )}
                                      <div className="flex flex-wrap gap-1.5">
                                        <button type="button" disabled={savedIds.includes(b.id)} onClick={() => saveToMaterials(b.id, replyText)} className="inline-flex min-h-9 items-center gap-1 rounded-full border border-black/10 bg-[#ffffff] px-3 text-xs font-medium hover:bg-[#f7f7f8] disabled:opacity-60">
                                          {savedIds.includes(b.id) ? "Saved to training materials ✓" : "Save to training materials"}
                                        </button>
                                        <button type="button" disabled={lessonSavedIds.includes(b.id)} onClick={() => void saveToLessonBuilder(b.id, replyText)} className="inline-flex min-h-9 items-center gap-1 rounded-full border border-black/10 bg-[#ffffff] px-3 text-xs font-medium hover:bg-[#f7f7f8] disabled:opacity-60">
                                          {lessonSavedIds.includes(b.id) ? "Saved to Lesson Builder ✓" : "Save to Lesson Builder"}
                                        </button>
                                      </div>
                                      {savedIds.includes(b.id) && (
                                        <p className="text-xs text-[#6b6b6b]">Open Academic Planning → Materials to review and submit it.</p>
                                      )}
                                      {lessonSavedIds.includes(b.id) && (
                                        <p className="text-xs text-[#6b6b6b]">Open Learning → Lesson Builder → AI research drafts to edit and publish it for a cohort or self-paced students.</p>
                                      )}
                                    </div>
                                  )}
                                </>
                              ) : sending ? (
                                <span className="inline-flex items-center gap-1 py-2" aria-label="Waiting for a reply">
                                  <i className="h-2 w-2 animate-pulse rounded-full bg-[#0d0d0d]" />
                                </span>
                              ) : (
                                <span className="text-[#6b6b6b]">No reply came back. Please try again.</span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <form
                className="shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1 sm:px-6"
                onSubmit={(e) => { e.preventDefault(); void send(draft); }}
              >
                <div className="mx-auto flex max-w-2xl items-end gap-1 rounded-[26px] border border-black/15 bg-[#ffffff] py-2 pl-2 pr-2 shadow-[0_2px_10px_rgba(0,0,0,0.06)]">
                  <button
                    type="button"
                    onClick={() => inputRef.current?.focus()}
                    aria-label="Start a new message"
                    title="Start a new message"
                    className="grid h-8 w-8 flex-none place-items-center rounded-full text-[#5d5d5d] hover:bg-[#f4f4f4]"
                  >
                    <Plus className="h-5 w-5" />
                  </button>
                  <textarea
                    ref={inputRef}
                    value={draft}
                    rows={1}
                    onChange={(e) => {
                      const el = e.currentTarget;
                      const value = el.value;
                      setDraft(value);
                      if (inputNotice) setInputNotice("");
                      el.style.height = "auto";
                      el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
                    }}
                    onPaste={(e) => {
                      const items = Array.from(e.clipboardData?.items ?? []);
                      if (items.some((item) => item.kind === "file" && item.type.startsWith("image/"))) {
                        e.preventDefault();
                        setInputNotice("AOH AI accepts text only. Images cannot be added to the chat.");
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        void send(draft);
                      }
                    }}
                    placeholder="Ask anything"
                    aria-label="Ask anything"
                    maxLength={1500}
                    style={{ border: "0", boxShadow: "none", background: "transparent" }}
                    className="max-h-36 min-h-[28px] flex-1 resize-none bg-transparent px-1 py-1 text-[15px] leading-6 outline-none placeholder:text-[#8f8f8f]"
                  />
                  {sending ? (
                    <button type="button" onClick={stop} aria-label="Stop generating" className="grid h-8 w-8 flex-none place-items-center rounded-full bg-[#0d0d0d] text-white">
                      <Square className="h-3 w-3 fill-current" />
                    </button>
                  ) : (
                    <button type="submit" disabled={!draft.trim()} aria-label="Send message" className="grid h-8 w-8 flex-none place-items-center rounded-full bg-[#0d0d0d] text-white transition disabled:bg-[#d0d0d0]">
                      <ArrowUp className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {inputNotice && (
                  <p className="mt-2 text-center text-[11px] text-rose-600" role="status">{inputNotice}</p>
                )}
                <p className="mt-2 text-center text-[11px] text-[#8f8f8f]">
                  {label} can make mistakes. Check important information and school details.
                </p>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
