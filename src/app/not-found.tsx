import { NotFoundMessage } from "@/components/site/not-found-message";
import { SiteFooter, SiteHeader } from "@/components/site/site-header";

/** Addresses that match no page at all. These sit outside the (site) layout, so they bring its header. */
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="flex-1">
        <NotFoundMessage />
      </main>
      <SiteFooter />
    </>
  );
}
