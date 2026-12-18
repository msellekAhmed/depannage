/** Logotype : crochet de remorquage stylisé dans un losange corail. */
export function Logo({ light }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="relative flex h-9 w-9 rotate-45 items-center justify-center rounded-[10px] bg-accent-500 shadow-[3px_3px_0_0_rgba(0,0,0,0.25)]">
        <svg viewBox="0 0 24 24" className="h-5 w-5 -rotate-45" fill="none" stroke="white" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 3v9a4 4 0 1 1-4-4" />
          <circle cx="12" cy="3" r="0.6" fill="white" />
        </svg>
      </span>
      <span className={`font-display text-xl font-extrabold leading-none tracking-tight ${light ? 'text-white' : 'text-brand-950'}`}>
        dépannage<span className="text-accent-500">.</span>express
      </span>
    </span>
  );
}
