import { InnerPage } from "./InnerPage";
import type { NativeRouteProps } from "./registry";

/** The account page. On the live site the Worker serves /account/ itself
 *  (the signed-in dashboard, or a redirect to sign in); this static page is the
 *  copy the build ships for the route. */
export function AccountPage(props: NativeRouteProps) {
  return <InnerPage {...props} />;
}
