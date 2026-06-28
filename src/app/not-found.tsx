// Global not-found page (Req 3.12).
//
// Rendered when a product detail page calls notFound() for an inactive or
// nonexistent product, and for any unmatched route. Communicates that the
// requested item is unavailable and offers a path back into the catalog.
import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-2xl flex-col items-center justify-center px-4 py-20 text-center">
      <span className="font-numeric text-6xl font-bold text-gold">404</span>
      <h1 className="mt-4 text-2xl font-bold text-navy">
        This item is unavailable
      </h1>
      <p className="mt-2 text-body/70">
        The product or page you&apos;re looking for doesn&apos;t exist or is no
        longer available. Explore our collections to find the perfect gift.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Button asChild className="bg-gold font-semibold text-navy hover:bg-[#b08f47]">
          <Link href="/">Back to home</Link>
        </Button>
      </div>
    </main>
  );
}
