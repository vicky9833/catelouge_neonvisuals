// Footer - server component (Req 12.8).
//
// Navy three-column footer: (1) brand + tagline + Bangalore contact line,
// phone and email; (2) the complete list of 11 collections as links;
// (3) "Get in Touch" with WhatsApp, Instagram, website, and email. A bottom
// bar carries the copyright line. Purely presentational with no client
// interactivity, so it stays a Server Component.
import Link from "next/link";

import { COLLECTIONS } from "@/lib/collections";

/** Studio contact constants (Req 12.8). Single source for header/footer reuse. */
const PHONE_DISPLAY = "+91 9019409590";
const PHONE_E164 = "919019409590";
const EMAIL = "contact@neonvisuals.com";
const INSTAGRAM_HANDLE = "@neonvisuals.co";
const INSTAGRAM_URL = "https://instagram.com/neonvisuals.co";
const WEBSITE_DISPLAY = "neonvisuals.in";
const WEBSITE_URL = "https://neonvisuals.in";
const WHATSAPP_URL = `https://wa.me/${PHONE_E164}`;

export function Footer() {
  return (
    <footer className="mt-16 bg-navy text-warm-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-3 lg:px-8">
        {/* Col 1 - Brand + tagline + contact */}
        <div className="space-y-3">
          <p className="text-lg font-bold tracking-wide text-gold">
            NEON VISUALS
          </p>
          <p className="text-sm italic text-gold">
            Crafted with Intention. Remembered with Pride.
          </p>
          <p className="text-sm text-warm-white/80">Where Creativity Sparks</p>
          <p className="text-sm text-[#6B7280]">
            Premium gifting &amp; recognition, Bangalore
          </p>
          <ul className="space-y-2 pt-2 text-sm text-warm-white/80">
            <li>
              <a
                href={`tel:+${PHONE_E164}`}
                className="transition-colors hover:text-gold"
              >
                {PHONE_DISPLAY}
              </a>
            </li>
            <li>
              <a
                href={`mailto:${EMAIL}`}
                className="transition-colors hover:text-gold"
              >
                {EMAIL}
              </a>
            </li>
          </ul>
        </div>

        {/* Col 2 - Collections list (all 11) */}
        <nav aria-label="Collections">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gold">
            Collections
          </h2>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {COLLECTIONS.map((collection) => (
              <li key={collection.code}>
                <Link
                  href={`/${collection.slug}`}
                  className="text-sm text-warm-white/70 transition-colors hover:text-gold"
                >
                  {collection.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {/* Col 3 - Get in touch */}
        <div>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gold">
            Get in Touch
          </h2>
          <ul className="space-y-2 text-sm text-warm-white/80">
            <li className="font-semibold text-warm-white">
              Main website:{" "}
              <a
                href={WEBSITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-gold underline-offset-2 transition-colors hover:underline"
              >
                {WEBSITE_DISPLAY}
              </a>
            </li>
            <li>
              WhatsApp:{" "}
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-gold"
              >
                {PHONE_DISPLAY}
              </a>
            </li>
            <li>
              Instagram:{" "}
              <a
                href={INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-gold"
              >
                {INSTAGRAM_HANDLE}
              </a>
            </li>
            <li>
              Email:{" "}
              <a
                href={`mailto:${EMAIL}`}
                className="transition-colors hover:text-gold"
              >
                {EMAIL}
              </a>
            </li>
          </ul>
        </div>
      </div>

      {/* Bottom bar */}
      <div className="border-t border-warm-white/10">
        <div className="mx-auto max-w-7xl px-4 py-6 text-center text-xs text-warm-white/60 sm:px-6 lg:px-8">
          © 2026 Neon Visuals. All rights reserved.
        </div>
      </div>
    </footer>
  );
}

export default Footer;
