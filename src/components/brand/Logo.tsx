type LogoVariant = "symbol" | "full";
type LogoTheme = "dark" | "light";
type LogoSize = "sm" | "md" | "lg";

interface LogoProps {
  /** "symbol" = open book + AI nodes motif only (default). "full" = symbol + "RecallRead AI" wordmark. */
  variant?: LogoVariant;
  /** Optional explicit tone override; defaults to automatic CSS theme swap with zero flash. */
  theme?: LogoTheme;
  size?: LogoSize;
  className?: string;
}

const SYMBOL_HEIGHT: Record<LogoSize, string> = {
  sm: "h-6 w-auto",
  md: "h-7 w-auto sm:h-8",
  lg: "h-12 w-auto sm:h-14",
};

const TEXT_SIZE: Record<LogoSize, string> = {
  sm: "text-sm",
  md: "text-base",
  lg: "text-xl",
};

function BrandSymbol({
  size,
  theme,
  className = "",
}: {
  size: LogoSize;
  theme?: LogoTheme;
  className?: string;
}) {
  const imgClass = `${SYMBOL_HEIGHT[size]} shrink-0 select-none object-contain ${className}`;

  if (theme === "light") {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src="/brand/recallread-symbol-light.png"
        srcSet="/brand/recallread-symbol-light.png 1x, /brand/recallread-symbol-light@2x.png 2x"
        alt="RecallRead AI"
        width={512}
        height={411}
        decoding="async"
        className={imgClass}
      />
    );
  }

  if (theme === "dark") {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src="/brand/recallread-symbol-dark.png"
        srcSet="/brand/recallread-symbol-dark.png 1x, /brand/recallread-symbol-dark@2x.png 2x"
        alt="RecallRead AI"
        width={512}
        height={411}
        decoding="async"
        className={imgClass}
      />
    );
  }

  return (
    <>
      {/* Light mode: Black + Orange */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/recallread-symbol-light.png"
        srcSet="/brand/recallread-symbol-light.png 1x, /brand/recallread-symbol-light@2x.png 2x"
        alt="RecallRead AI"
        width={512}
        height={411}
        decoding="async"
        className={`${imgClass} block dark:hidden`}
      />
      {/* Dark mode: White + Orange */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/recallread-symbol-dark.png"
        srcSet="/brand/recallread-symbol-dark.png 1x, /brand/recallread-symbol-dark@2x.png 2x"
        alt="RecallRead AI"
        width={512}
        height={411}
        decoding="async"
        className={`${imgClass} hidden dark:block`}
      />
    </>
  );
}

export default function Logo({
  variant = "symbol",
  theme,
  size = "md",
  className = "",
}: LogoProps) {
  if (variant === "full") {
    const wordmarkColor =
      theme === "dark"
        ? "text-zinc-50"
        : theme === "light"
          ? "text-zinc-900"
          : "text-zinc-900 dark:text-zinc-50";

    return (
      <span
        className={`inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap ${className}`}
      >
        <BrandSymbol size={size} theme={theme} />
        <span className={`font-semibold tracking-tight ${wordmarkColor} ${TEXT_SIZE[size]}`}>
          RecallRead <span className="text-orange-500">AI</span>
        </span>
      </span>
    );
  }

  return (
    <span
      role="img"
      aria-label="RecallRead AI"
      title="RecallRead AI"
      tabIndex={0}
      className={`group relative inline-flex shrink-0 items-center justify-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-orange-500/70 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#09090b] ${className}`}
    >
      <BrandSymbol
        size={size}
        theme={theme}
        className="transition-opacity duration-150 group-hover:opacity-85"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-full z-50 mt-2 -translate-x-1/2 whitespace-nowrap rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-900 opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-50"
      >
        RecallRead AI
      </span>
    </span>
  );
}
