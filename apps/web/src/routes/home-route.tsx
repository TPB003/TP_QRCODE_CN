import { useSession } from "@client/components/auth/use-session";
import type { CSSProperties } from "react";
import { DataCtaSection, HeroSection, StylesSection, TemplatesSection, WorkflowSection } from "@client/features/marketing";
import { generatedAssets } from "@client/lib/assets";
import "@client/features/marketing/marketing.css";
import "@client/features/marketing/hero.css";

export function Component() {
  const { data } = useSession();
  const account = data?.displayName || data?.email;
  return (
    <main
      className="marketing-page"
      style={{ "--paper-texture": `url(${generatedAssets.archivalPaperTexture})` } as CSSProperties}
    >
      <HeroSection account={account} />
      <WorkflowSection />
      <StylesSection signedIn={Boolean(account)} />
      <TemplatesSection />
      <DataCtaSection signedIn={Boolean(account)} />
    </main>
  );
}
