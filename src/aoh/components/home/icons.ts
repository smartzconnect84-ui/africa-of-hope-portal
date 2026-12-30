import {
  Heart, Mail, Baby, Film, GraduationCap, HeartHandshake, HeartPulse, Leaf, LifeBuoy, Lightbulb, Megaphone, Sprout, TrendingUp, Zap,
  Award, BadgeCheck, BookOpen, CalendarCheck, FileText, Handshake, Search,
  ShieldCheck, Sparkles, Target, UserPlus, Users, Wallet,
  Eye, Briefcase, Wrench, ClipboardList, Landmark, Globe2, Building2, HandCoins,
  type LucideIcon,
} from "lucide-react";

/**
 * CMS content stores icons as plain strings (so they survive JSON round
 * trips). This maps the small curated set an admin can pick from in the
 * editor to the actual lucide component, falling back to a generic badge.
 */
const ICONS: Record<string, LucideIcon> = {
  Heart, Mail, Baby, Film, GraduationCap, HeartHandshake, HeartPulse, Leaf, LifeBuoy, Lightbulb, Megaphone, Sprout, TrendingUp, Zap,
  Award, BadgeCheck, BookOpen, CalendarCheck, FileText, Handshake, Search,
  ShieldCheck, Sparkles, Target, UserPlus, Users, Wallet,
  Eye, Briefcase, Wrench, ClipboardList, Landmark, Globe2, Building2, HandCoins,
};

export const ICON_NAMES = Object.keys(ICONS);

export function resolveIcon(name?: string, fallback?: LucideIcon): LucideIcon {
  return (name && ICONS[name]) || fallback || Sparkles;
}
