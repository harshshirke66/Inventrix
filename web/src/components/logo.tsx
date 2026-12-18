import Image from "next/image";
import { cn } from "@/lib/utils";

/** The Inventrix wordmark. Its lettering is navy, so it needs a light background. */
export function Logo({ className }: { className?: string }) {
  return (
    <Image
      src="/logo.png"
      alt="Inventrix"
      width={880}
      height={302}
      priority
      unoptimized
      className={cn("h-10 w-auto", className)}
    />
  );
}
