import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Clock,
  FileText,
  Film,
  Image as ImageIcon,
  Mic,
  Music,
  Paperclip,
  Plus,
  Send,
  Smile,
  Square,
  Sticker,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "@/aoh/lib/utils";
import { formatVoiceTime, previewLabel, stickerMessage, useVoiceRecorder, type Message, type NewPollInput } from "@/aoh/lib/messaging";
import TranslateMenu from "./TranslateMenu";

const STICKERS = [
  "🎉", "👏", "❤️", "😂", "🔥", "👍", "🙏", "🎓", "📚", "💡", "🚀", "🌟",
  "🥳", "🤝", "💪", "😍", "😎", "🦁", "🌍", "☀️", "🌈", "🏆", "🎯", "✨",
];

const EMOJI = [
  "😀","😃","😄","😁","😆","😅","🤣","😂","🙂","🙃","😉","😊","😇","🥰","😍","🤩",
  "😘","😗","😚","😋","😜","🤪","🤗","🤔","🤭","🤫","😐","😑","😶","😏","😒","🙄",
  "😬","😌","😔","😪","🤤","😴","😷","🤒","🤕","🤢","🤮","🥵","🥶","😵","🤯","🤠",
  "🥳","😎","🤓","🧐","😕","😟","🙁","😮","😯","😲","😳","🥺","😦","😨","😰","😥",
  "😢","😭","😱","😖","😣","😞","😓","😩","😫","😤","😡","😠","🤬","💀","💩","🤡",
  "👋","🤚","✋","🖖","👌","🤌","✌️","🤞","🫶","👏","🙌","🤝","🙏","💪","🫡","👀",
  "❤️","🧡","💛","💚","💙","💜","🖤","🤍","💔","❣️","💯","🔥","⭐","✨","🎉","🎊",
  "👍","👎","✅","❌","⚠️","📌","📎","📝","📷","🎤","🎧","💬","📧","📦","📁","📊",
  "💰","💳","🏦","🛒","🚗","✈️","🏠","🏫","🏥","🌍","🌙","☀️","🌧️","⚡","🌈","🍎",
  "🍌","🍉","🍇","🍓","🍒","🥑","🍅","🥦","🌽","🍞","🧀","🍗","🍕","🍔","🍜","🍰",
  "☕","🍵","🥤","🍼","🥂","🎁","🎂","🎈","🏆","🥇","🎓","📚","🖊️","🖥️","⌛","🕒",
];

export interface ComposerSend {
  body: string;
}

export default function Composer({
  meId,
  threadKey,
  initialDraft,
  onDraftChange,
  onSend,
  onTyping,
  onAttach,
  onCreatePoll,
  replyTo,
  editing,
  onCancelReply,
  onCancelEdit,
  sending,
  uploading,
  disabled,
  error,
}: {
  meId: string;
  threadKey: string;
  initialDraft: string;
  onDraftChange: (value: string) => void;
  /** Resolves false when the message was not sent, so the text is kept. */
  onSend: (payload: ComposerSend) => Promise<boolean> | boolean | void;
  onTyping: () => void;
  /** Resolves true once the attachment message was sent. */
  onAttach: (file: File, caption: string, seconds?: number) => Promise<boolean> | boolean;
  onCreatePoll?: (input: NewPollInput) => Promise<boolean> | boolean | void;
  replyTo: Message | null;
  editing: Message | null;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  sending?: boolean;
  uploading?: boolean;
  disabled?: boolean;
  error?: string | null;
}) {
  const [value, setValue] = useState(initialDraft);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [stickerOpen, setStickerOpen] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [pollMultiple, setPollMultiple] = useState(false);
  const [pollExpiry, setPollExpiry] = useState<"never" | "1" | "3" | "7">("never");
  const [pollBusy, setPollBusy] = useState(false);
  const [pollError, setPollError] = useState<string | null>(null);
  const [pending, setPending] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [attachBusy, setAttachBusy] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const mediaInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const recorder = useVoiceRecorder();

  // A different conversation (or an edit being started) replaces the draft.
  useEffect(() => {
    setValue(initialDraft);
    setPending(null);
    setPreviewUrl(null);
    setEmojiOpen(false);
    setAttachOpen(false);
    setStickerOpen(false);
    setPollOpen(false);
    setPollError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadKey]);

  useEffect(() => {
    if (editing) {
      setValue(editing.body);
      inputRef.current?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing?.id]);

  useEffect(() => {
    const element = inputRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 128)}px`;
  }, [value]);

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  function chooseFile(file: File) {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPending(file);
    setPreviewUrl(file.type.startsWith("image/") ? URL.createObjectURL(file) : null);
    setAttachOpen(false);
  }

  function clearPending() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPending(null);
    setPreviewUrl(null);
  }

  async function submit() {
    // `sending`/`uploading`/`attachBusy` are asynchronous, so they must be
    // checked here as well or a quick double Enter sends twice.
    if (disabled || sending || uploading || attachBusy) return;
    const body = value.trim();
    if (pending) {
      setAttachBusy(true);
      try {
        const ok = await onAttach(pending, body);
        // Keep the file and caption on screen when the upload or send fails so
        // nothing the member typed is lost.
        if (ok) {
          clearPending();
          setValue("");
          onDraftChange("");
        }
      } finally {
        setAttachBusy(false);
      }
      return;
    }
    if (!body) return;
    // Wait for the result: a failed send must leave the text in the box.
    const sent = await onSend({ body });
    if (sent === false) return;
    setValue("");
    onDraftChange("");
    setEmojiOpen(false);
  }

  async function sendSticker(emoji: string) {
    if (disabled || sending || uploading || editing || pending) return;
    const sent = await onSend({ body: stickerMessage(emoji) });
    if (sent !== false) {
      setStickerOpen(false);
      setEmojiOpen(false);
    }
  }

  async function submitPoll() {
    if (!onCreatePoll || pollBusy || disabled) return;
    const question = pollQuestion.trim();
    const options = pollOptions.map((option) => option.trim()).filter(Boolean);
    if (!question) {
      setPollError("Enter a poll question.");
      return;
    }
    if (options.length < 2) {
      setPollError("Add at least two options.");
      return;
    }
    let expiresAt: string | null = null;
    if (pollExpiry !== "never") {
      expiresAt = new Date(Date.now() + Number(pollExpiry) * 24 * 60 * 60 * 1000).toISOString();
    }
    setPollBusy(true);
    setPollError(null);
    try {
      const ok = await onCreatePoll({ question, options, multiple: pollMultiple, expiresAt });
      if (ok === false) {
        setPollError("The poll could not be sent. Try again.");
        return;
      }
      setPollQuestion("");
      setPollOptions(["", ""]);
      setPollMultiple(false);
      setPollExpiry("never");
      setPollOpen(false);
    } catch (err) {
      setPollError(err instanceof Error ? err.message : "The poll could not be sent.");
    } finally {
      setPollBusy(false);
    }
  }

  async function toggleRecording() {
    if (!recorder.recording) {
      setAttachOpen(false);
      await recorder.start();
      return;
    }
    const result = await recorder.stop();
    if (!result) return;
    const extension = result.mime.includes("mp4") ? "m4a" : result.mime.includes("ogg") ? "ogg" : "webm";
    const file = new File([result.blob], `voice-${Date.now()}.${extension}`, { type: result.mime });
    onAttach(file, "", result.seconds);
  }

  return (
    <div className="relative border-t border-black/5 bg-[#f0f2f5] px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 sm:px-3">
      {replyTo && (
        <div className="mb-1.5 flex items-start gap-2 rounded-lg border-l-[3px] border-[#25d366] bg-white px-2.5 py-1.5 shadow-sm">
          <div className="min-w-0 flex-1">
            <p className="text-[10.5px] font-semibold text-[#0a7c68]">
              Replying to {replyTo.sender_id === meId ? "yourself" : "message"}
            </p>
            <p className="line-clamp-1 text-[11.5px] text-slate-600">
              {replyTo.deleted_at ? "Message deleted" : previewLabel(replyTo)}
            </p>
          </div>
          <button type="button" onClick={onCancelReply} aria-label="Cancel reply" className="text-slate-400 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {editing && (
        <div className="mb-1.5 flex items-start gap-2 rounded-lg border-l-[3px] border-amber-400 bg-white px-2.5 py-1.5 shadow-sm">
          <div className="min-w-0 flex-1">
            <p className="text-[10.5px] font-semibold text-amber-600">Editing message</p>
            <p className="line-clamp-1 text-[11.5px] text-slate-600">{editing.body}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              onCancelEdit();
              setValue("");
              onDraftChange("");
            }}
            aria-label="Cancel edit"
            className="text-slate-400 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {pending && (
        <div className="mb-1.5 flex items-center gap-2 rounded-lg bg-white px-2.5 py-2 shadow-sm">
          {pending.type.startsWith("image/") && previewUrl ? (
            <img src={previewUrl} alt="Attachment preview" className="h-12 w-12 rounded object-cover" />
          ) : (
            <span className="grid h-12 w-12 place-items-center rounded bg-slate-100 text-slate-500">
              {pending.type.startsWith("video/") ? (
                <Film className="h-5 w-5" />
              ) : pending.type.startsWith("audio/") ? (
                <Music className="h-5 w-5" />
              ) : (
                <FileText className="h-5 w-5" />
              )}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-medium text-slate-800">{pending.name}</p>
            <p className="text-[10.5px] text-slate-500">{(pending.size / 1024).toFixed(0)} KB · add a caption or send</p>
          </div>
          <button type="button" onClick={clearPending} aria-label="Remove attachment" className="text-slate-400 hover:text-rose-600">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )}

      {recorder.recording && (
        <div className="mb-1.5 flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-[12px] text-rose-700 shadow-sm">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-600" />
          <span className="font-semibold">Recording {formatVoiceTime(recorder.seconds)}</span>
          <span className="hidden sm:inline text-rose-600/80">Tap the square to send</span>
          <button
            type="button"
            onClick={recorder.cancel}
            aria-label="Discard recording"
            className="ml-auto text-rose-600 hover:text-rose-800"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )}

      {(error || recorder.error) && (
        <p role="alert" className="mb-1.5 rounded-lg bg-rose-50 px-3 py-1.5 text-[11.5px] text-rose-700">
          {recorder.error || error}
        </p>
      )}

      {stickerOpen && (
        <>
          <button
            type="button"
            aria-label="Close sticker picker"
            className="fixed inset-0 z-20 cursor-default"
            onClick={() => setStickerOpen(false)}
          />
          <div className="absolute bottom-[110%] left-2 z-30 grid max-h-60 w-[min(92vw,300px)] grid-cols-6 gap-1 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-2xl">
            {STICKERS.map((sticker) => (
              <button
                key={sticker}
                type="button"
                onClick={() => void sendSticker(sticker)}
                aria-label={`Send ${sticker} sticker`}
                className="grid h-10 w-10 place-items-center rounded-lg text-[26px] transition hover:bg-slate-100"
              >
                {sticker}
              </button>
            ))}
          </div>
        </>
      )}

      {pollOpen && (
        <>
          <button
            type="button"
            aria-label="Close poll form"
            className="fixed inset-0 z-20 cursor-default"
            onClick={() => setPollOpen(false)}
          />
          <div className="absolute bottom-[110%] left-2 z-30 max-h-[65dvh] w-[min(96vw,360px)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12.5px] font-semibold text-slate-800">Create poll</p>
              <button type="button" onClick={() => setPollOpen(false)} aria-label="Close poll form" className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              value={pollQuestion}
              onChange={(event) => setPollQuestion(event.target.value)}
              maxLength={300}
              placeholder="Ask a question"
              aria-label="Poll question"
              className="mt-2 h-9 w-full rounded-lg border border-slate-200 px-2.5 text-[12.5px] outline-none focus:border-[#25d366] focus:ring-2 focus:ring-[#25d366]/20"
            />
            <div className="mt-2 space-y-1.5">
              {pollOptions.map((option, index) => (
                <div key={index} className="flex items-center gap-1">
                  <input
                    value={option}
                    onChange={(event) => setPollOptions((current) => current.map((value, i) => (i === index ? event.target.value : value)))}
                    maxLength={120}
                    placeholder={`Option ${index + 1}`}
                    aria-label={`Poll option ${index + 1}`}
                    className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 text-[12.5px] outline-none focus:border-[#25d366] focus:ring-2 focus:ring-[#25d366]/20"
                  />
                  {pollOptions.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((current) => current.filter((_, i) => i !== index))}
                      aria-label={`Remove option ${index + 1}`}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {pollOptions.length < 8 && (
              <button
                type="button"
                onClick={() => setPollOptions((current) => [...current, ""])}
                className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#0a7c68] hover:text-[#075e54]"
              >
                <Plus className="h-3.5 w-3.5" /> Add option
              </button>
            )}
            <label className="mt-2 flex items-center gap-2 text-[11.5px] text-slate-600">
              <input type="checkbox" checked={pollMultiple} onChange={(event) => setPollMultiple(event.target.checked)} />
              Allow multiple answers
            </label>
            <div className="mt-2 flex items-center gap-2 text-[11.5px] text-slate-600">
              <label htmlFor="poll-expiry">Closes</label>
              <select
                id="poll-expiry"
                value={pollExpiry}
                onChange={(event) => setPollExpiry(event.target.value as "never" | "1" | "3" | "7")}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11.5px]"
              >
                <option value="never">Never</option>
                <option value="1">In 1 day</option>
                <option value="3">In 3 days</option>
                <option value="7">In 7 days</option>
              </select>
            </div>
            {pollError && <p role="alert" className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11.5px] text-rose-700">{pollError}</p>}
            <div className="mt-2.5 flex justify-end gap-2">
              <button type="button" onClick={() => setPollOpen(false)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11.5px] font-medium text-slate-600 hover:bg-slate-50">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void submitPoll()}
                disabled={pollBusy || !onCreatePoll}
                className="rounded-lg bg-[#075e54] px-3 py-1.5 text-[11.5px] font-semibold text-white hover:bg-[#054d45] disabled:opacity-50"
              >
                {pollBusy ? "Sending…" : "Send poll"}
              </button>
            </div>
          </div>
        </>
      )}

      {emojiOpen && (
        <>
          <button
            type="button"
            aria-label="Close emoji picker"
            className="fixed inset-0 z-20 cursor-default"
            onClick={() => setEmojiOpen(false)}
          />
          <div className="absolute bottom-[110%] left-2 z-30 grid max-h-56 w-[min(92vw,320px)] grid-cols-8 gap-0.5 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-2xl">
            {EMOJI.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  const next = value + emoji;
                  setValue(next);
                  onDraftChange(next);
                  inputRef.current?.focus();
                }}
                className="grid h-8 w-8 place-items-center rounded text-[17px] hover:bg-slate-100"
              >
                {emoji}
              </button>
            ))}
          </div>
        </>
      )}

      {attachOpen && (
        <>
          <button
            type="button"
            aria-label="Close attachment menu"
            className="fixed inset-0 z-20 cursor-default"
            onClick={() => setAttachOpen(false)}
          />
          <div className="absolute bottom-[110%] left-2 z-30 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 text-[12.5px] text-slate-700 shadow-2xl">
            <button
              type="button"
              onClick={() => {
                setAttachOpen(false);
                setStickerOpen(false);
                setEmojiOpen(false);
                setPollError(null);
                setPollOpen(true);
              }}
              disabled={uploading || !!editing || !!pending || disabled || !onCreatePoll}
              className="flex w-full items-center gap-2 px-3 py-2 hover:bg-slate-50 disabled:opacity-40"
            >
              <BarChart3 className="h-4 w-4 text-[#0a7c68]" /> Voting poll
            </button>
            <button
              type="button"
              onClick={() => {
                setAttachOpen(false);
                setPollOpen(false);
                setEmojiOpen(false);
                setStickerOpen(true);
              }}
              disabled={uploading || !!editing || !!pending || disabled}
              className="flex w-full items-center gap-2 px-3 py-2 hover:bg-slate-50 disabled:opacity-40"
            >
              <Sticker className="h-4 w-4 text-[#0a7c68]" /> Stickers
            </button>
            <button
              type="button"
              onClick={() => {
                setAttachOpen(false);
                mediaInput.current?.click();
              }}
              className="flex w-full items-center gap-2 px-3 py-2 hover:bg-slate-50"
            >
              <ImageIcon className="h-4 w-4 text-[#0a7c68]" /> Photos, videos & audio
            </button>
            <button
              type="button"
              onClick={() => {
                setAttachOpen(false);
                fileInput.current?.click();
              }}
              className="flex w-full items-center gap-2 px-3 py-2 hover:bg-slate-50"
            >
              <FileText className="h-4 w-4 text-[#0a7c68]" /> Document
            </button>
            <button
              type="button"
              onClick={() => {
                setAttachOpen(false);
                void toggleRecording();
              }}
              className="flex w-full items-center gap-2 px-3 py-2 hover:bg-slate-50"
            >
              <Mic className="h-4 w-4 text-[#0a7c68]" /> Voice note
            </button>
          </div>
        </>
      )}

      <div className="flex items-end gap-1 sm:gap-1.5">
        <TranslateMenu align="left" placement="above" className="[&>button]:h-10 [&>button]:w-10" />
        <button
          type="button"
          onClick={() => {
            setEmojiOpen((open) => !open);
            setAttachOpen(false);
            setStickerOpen(false);
            setPollOpen(false);
          }}
          aria-label="Emoji"
          aria-expanded={emojiOpen}
          className="hidden h-10 w-10 shrink-0 place-items-center rounded-full text-slate-500 transition hover:bg-black/5 min-[360px]:grid"
        >
          <Smile className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setAttachOpen((open) => !open);
            setEmojiOpen(false);
            setStickerOpen(false);
            setPollOpen(false);
          }}
          aria-label="Attach a file"
          aria-expanded={attachOpen}
          disabled={uploading}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-500 transition hover:bg-black/5 disabled:opacity-40"
        >
          <Paperclip className="h-5 w-5" />
        </button>
        <textarea
          ref={inputRef}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            onDraftChange(event.target.value);
            onTyping();
          }}
          onKeyDown={(event) => {
            // isComposing protects IME input (e.g. typing in another script).
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void submit();
            }
          }}
          rows={1}
          maxLength={2000}
          disabled={disabled || uploading}
          placeholder={editing ? "Edit the message…" : "Type a message"}
          aria-label="Message"
          className="max-h-32 min-h-[44px] flex-1 resize-none rounded-xl border border-transparent bg-white px-3 py-2.5 text-[13.5px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#25d366]/50 focus:ring-2 focus:ring-[#25d366]/20 disabled:opacity-70"
        />

        {value.trim() || pending ? (
          <button
            type="button"
            onClick={() => void submit()}
            disabled={sending || uploading || attachBusy || disabled}
            aria-label={editing ? "Save edit" : "Send message"}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#075e54] text-white shadow-sm transition hover:bg-[#054d45] disabled:opacity-50"
          >
            {attachBusy ? <Clock className="h-4 w-4 animate-spin" /> : <Send className="h-4.5 w-4.5" />}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void toggleRecording()}
            disabled={uploading || disabled}
            aria-label={recorder.recording ? "Stop and send voice note" : "Record a voice note"}
            className={cn(
              "grid h-10 w-10 shrink-0 place-items-center rounded-full shadow-sm transition",
              recorder.recording ? "bg-rose-600 text-white" : "bg-[#075e54] text-white hover:bg-[#054d45]",
            )}
          >
            {recorder.recording ? <Square className="h-4 w-4" /> : <Mic className="h-4.5 w-4.5" />}
          </button>
        )}
      </div>

      <input
        ref={mediaInput}
        type="file"
        accept="image/*,video/*,audio/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) chooseFile(file);
        }}
      />
      <input
        ref={fileInput}
        type="file"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) chooseFile(file);
        }}
      />
    </div>
  );
}
