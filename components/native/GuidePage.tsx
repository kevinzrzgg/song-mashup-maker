import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { PageShell } from "./page-blocks";

/** A guide page: the same header, footer and section components as the inner pages,
 *  with the "guide" layout (one reading measure, the moves as numbered cards). */
export function GuidePage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content">
        <PageShell content={content} layout="guide" />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
