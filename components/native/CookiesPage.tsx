import { InnerPage } from "./InnerPage";
import type { NativeRouteProps } from "./registry";

/** The cookie policy page, in the shared reader. */
export function CookiesPage(props: NativeRouteProps) {
  return <InnerPage {...props} />;
}
