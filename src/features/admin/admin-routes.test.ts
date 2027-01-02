import { describe, expect, it } from "vitest";
import { getRouter } from "~/router";

const matchedRouteIds = (pathname: string) =>
  getRouter()
    .matchRoutes(pathname, {})
    .map((match) => match.routeId);

describe("admin route hierarchy", () => {
  it.each([
    ["/admin", "/admin/"],
    ["/admin/users", "/admin/users/"],
    ["/admin/users/u1", "/admin/users/$userId"],
    ["/admin/payments", "/admin/payments"],
    ["/admin/jobs", "/admin/jobs"],
    ["/admin/templates", "/admin/templates/"],
    ["/admin/templates/new", "/admin/templates/new"],
    ["/admin/templates/creating/i1", "/admin/templates/creating/$intentId"],
    ["/admin/templates/t1/edit", "/admin/templates/$templateId/edit"],
    ["/admin/templates/t1/review", "/admin/templates/$templateId/review"],
    ["/admin/templates/t1/preview", "/admin/templates/$templateId/preview"],
  ])("renders %s directly under the guarded /admin layout", (pathname, leafRouteId) => {
    // A page nested under another page would never render: neither has an outlet.
    expect(matchedRouteIds(pathname)).toEqual(["__root__", "/admin", leafRouteId]);
  });
});
