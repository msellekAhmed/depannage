import Image from 'next/image';

/** Logo Towzly : emblème (dépanneuse) + logotype, aux couleurs de l'application. `stacked` : version complète empilée. */
export function Logo({ stacked, className }: { stacked?: boolean; className?: string }) {
  if (stacked) return <Image src="/brand/towzly-logo.png" alt="Towzly" width={900} height={492} priority className={className ?? 'h-auto w-56'} />;
  return (
    <span className={`flex items-center gap-2 ${className ?? ''}`}>
      <Image src="/brand/towzly-mark.png" alt="" width={240} height={115} priority className="h-9 w-auto" />
      <Image src="/brand/towzly-wordmark.png" alt="Towzly" width={360} height={77} priority className="h-6 w-auto" />
    </span>
  );
}
