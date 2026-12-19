import { useEffect, useState } from "react";
import { openUserProfile } from "@/aoh/lib/profileView";
import { openImageView } from "@/aoh/lib/imageViewer";
import { useOnlineSet } from "@/aoh/lib/presence";
import type { User } from "@/aoh/types";
import { cn } from "@/aoh/lib/utils";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("") || "?";
}

/** Round avatar. A click on the photo opens the image viewer; initials open the profile card. */
export default function UserAvatar({ user, className, noProfile, noStatus }: { user: Pick<User, "name" | "avatarUrl"> & { id?: string }; className?: string; noProfile?: boolean; noStatus?: boolean }) {
  const canOpenProfile = !!user.id && !noProfile;
  const online = useOnlineSet().has(user.id ?? "");
  const showStatus = !!user.id && !noStatus;
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [user.avatarUrl]);
  const hasPhoto = !!user.avatarUrl && !broken;
  const openPhoto = hasPhoto
    ? {
        role: "button" as const,
        tabIndex: 0,
        title: `View ${user.name}'s photo`,
        onClick: (e: { stopPropagation: () => void }) => {
          e.stopPropagation();
          openImageView(user.avatarUrl, user.name, { userId: user.id ?? null, name: user.name });
        },
        onKeyDown: (e: { key: string; stopPropagation: () => void; preventDefault: () => void }) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            openImageView(user.avatarUrl, user.name, { userId: user.id ?? null, name: user.name });
          }
        },
      }
    : {};
  const openProfile = canOpenProfile
    ? {
        role: "button" as const,
        tabIndex: 0,
        title: `View ${user.name}'s profile`,
        onClick: (e: { stopPropagation: () => void }) => { e.stopPropagation(); openUserProfile(user.id); },
        onKeyDown: (e: { key: string; stopPropagation: () => void; preventDefault: () => void }) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); openUserProfile(user.id); } },
      }
    : {};
  const face = hasPhoto ? (
    <img
      src={user.avatarUrl}
      alt={user.name}
      onError={() => setBroken(true)}
      className={cn("shrink-0 cursor-pointer rounded-full object-cover transition hover:ring-2 hover:ring-emerald-500/60", className)}
      {...openPhoto}
    />
  ) : (
    <span
      aria-hidden={canOpenProfile ? undefined : true}
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-emerald-600 to-emerald-900 font-semibold text-white",
        canOpenProfile && "cursor-pointer transition hover:ring-2 hover:ring-emerald-500/60",
        className,
      )}
      {...openProfile}
    >
      {initials(user.name)}
    </span>
  );
  if (!showStatus) return face;
  return (
    <span className="relative inline-flex shrink-0">
      {face}
      <span
        role="img"
        aria-label={online ? "Online now" : "Offline"}
        title={online ? "Online now" : "Offline"}
        className={cn(
          "pointer-events-none absolute bottom-0 right-0 h-[28%] min-h-2 w-[28%] min-w-2 rounded-full ring-2 ring-white",
          online ? "bg-emerald-500" : "bg-slate-400",
        )}
      />
    </span>
  );
}
