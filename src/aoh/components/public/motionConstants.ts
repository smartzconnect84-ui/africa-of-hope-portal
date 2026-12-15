import type { Variants } from "framer-motion";

/**
 * Plain constants shared by the public-site motion components in
 * `./motion.tsx`. Kept in a separate module (not a `.tsx` component file) so
 * Vite's fast-refresh lint rule (`react-refresh/only-export-components`)
 * stays happy — a component file may only export components.
 */
export const EASE = [0.16, 1, 0.3, 1] as const;

export const fadeUpVariants: Variants = {
  hidden: { opacity: 0, y: 38, scale: 0.98 },
  visible: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.7, ease: EASE } },
};

export const staggerContainer: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.14, delayChildren: 0.06 } },
};

/** Press/hover affordance for buttons and tappable chips (scale only — no layout shift). */
export const buttonMotionProps = {
  whileHover: { scale: 1.05, y: -2 },
  whileTap: { scale: 0.94 },
  transition: { duration: 0.18, ease: EASE },
};
