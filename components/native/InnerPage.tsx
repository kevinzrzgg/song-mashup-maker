import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { PageShell } from "./page-blocks";

/** Legal pages share a reader. They still render copy through RichText, never as a bare string. */
export function InnerPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content">
        <PageShell content={content} />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
