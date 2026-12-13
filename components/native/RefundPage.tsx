import { InnerPage } from "./InnerPage";
import type { NativeRouteProps } from "./registry";

/** The short refund policy page, in the shared reader. */
export function RefundPage(props: NativeRouteProps) {
  return <InnerPage {...props} />;
}
