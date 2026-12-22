import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CheckoutForm } from "@/components/CheckoutForm";
import { getConfigSafe, PREVIEW_MODE } from "@/lib/pos";
import { getMessages, hasLocale } from "@/lib/i18n";

// Opens instantly from the cached settings; the form then fetches the live status, delivery areas and
// today's menu, and the POS re-checks everything on order.
export const revalidate = 15;

export async function generateMetadata({ params }: PageProps<"/[lang]/checkout">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: getMessages(lang).meta.checkoutTitle, robots: { index: false }, alternates: { canonical: null } };
}

export default async function CheckoutPage({ params }: PageProps<"/[lang]/checkout">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const config = await getConfigSafe();
  return (
    <div className="paper-grain pt-[calc(5.5rem+env(safe-area-inset-top))]">
      <CheckoutForm config={config} lang={lang} t={getMessages(lang)} preview={PREVIEW_MODE} />
    </div>
  );
}
