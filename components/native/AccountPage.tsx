import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { PageShell } from "./page-blocks";

/** The account page. On the live site the Worker serves /account/ itself
 *  (the signed-in dashboard, or a redirect to sign in); this static page is the
 *  copy the build ships for the route. */
export function AccountPage({ route, content, config }: NativeRouteProps) {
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
