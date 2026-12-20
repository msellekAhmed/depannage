import Image from 'next/image';

/** Logo Towzy : emblème (dépanneuse) + logotype, aux couleurs de l'application. `stacked` : version complète empilée. */
export function Logo({ stacked, className }: { stacked?: boolean; className?: string }) {
  if (stacked) return <Image src="/brand/towzy-logo.png" alt="Towzy" width={900} height={537} priority className={className ?? 'h-auto w-56'} />;
  return (
    <span className={`flex items-center gap-2 ${className ?? ''}`}>
      <Image src="/brand/towzy-mark.png" alt="" width={240} height={124} priority className="h-9 w-auto" />
      <Image src="/brand/towzy-wordmark.png" alt="Towzy" width={360} height={84} priority className="h-6 w-auto" />
    </span>
  );
}
