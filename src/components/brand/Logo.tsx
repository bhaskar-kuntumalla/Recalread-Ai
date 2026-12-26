import Image from "next/image";

type LogoVariant = "symbol" | "full";
type LogoTheme = "dark" | "light";
type LogoSize = "sm" | "md" | "lg";

interface LogoProps {
  /** "symbol" = book + AI circuit only (default). "full" = symbol + "RecallRead AI" wordmark. */
  variant?: LogoVariant;
  /** The app's background is dark (#0b0d12), so "dark" is the default. "light" is for light backgrounds. */
  theme?: LogoTheme;
  size?: LogoSize;
  className?: string;
}

// Square 512x512 logo: original blue-purple symbol centred on solid white, no wordmark.
const SYMBOL_SRC = "/brand/recallread-logo-square-512.png";
const SYMBOL_SIZE = { width: 512, height: 512 };

const FULL_SRC: Record<LogoTheme, string> = {
  dark: "/brand/recallread-full-dark.png",
  light: "/brand/recallread-full-light.png",
};
const FULL_SIZE = { width: 1200, height: 617 };

// Square boxes that scale with the screen. The asset is square, and object-contain keeps its
// proportions. The asset has built-in white margins, so these boxes look a little larger than the visible symbol.
const SYMBOL_BOX: Record<LogoSize, string> = {
  sm: "h-8 w-8",
  md: "h-9 w-9 sm:h-10 sm:w-10",
  lg: "h-14 w-14 sm:h-16 sm:w-16",
};

const FULL_HEIGHT: Record<LogoSize, string> = {
  sm: "h-8",
  md: "h-11",
  lg: "h-16",
};

export default function Logo({
  variant = "symbol",
  theme = "dark",
  size = "md",
  className = "",
}: LogoProps) {
  if (variant === "full") {
    return (
      <Image
        src={FULL_SRC[theme]}
        alt="RecallRead AI"
        width={FULL_SIZE.width}
        height={FULL_SIZE.height}
        className={`${FULL_HEIGHT[size]} w-auto max-w-none ${className}`}
        priority
      />
    );
  }

  // Symbol-only mode: keyboard-focusable, with a small tooltip on hover or focus.
  // On touch devices the aria-label and title still name the brand, so hover is not required.
  return (
    <span
      role="img"
      aria-label="RecallRead AI"
      title="RecallRead AI"
      tabIndex={0}
      className={`group relative inline-flex shrink-0 items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0d12] ${className}`}
    >
      {/* unoptimized: serve the original 512px PNG as-is, so Next.js does not recompress its edges. */}
      <Image
        src={SYMBOL_SRC}
        alt=""
        aria-hidden="true"
        width={SYMBOL_SIZE.width}
        height={SYMBOL_SIZE.height}
        unoptimized
        className={`${SYMBOL_BOX[size]} object-contain transition-opacity duration-150 group-hover:opacity-90`}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-full z-50 mt-2 -translate-x-1/2 whitespace-nowrap rounded-md border border-white/10 bg-[#171b26] px-2 py-1 text-[11px] font-medium text-white opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        RecallRead AI
      </span>
    </span>
  );
}
