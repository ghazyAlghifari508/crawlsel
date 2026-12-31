import { describe, expect, it } from "vitest";
import {
  assertTemplateAccess,
  decideTemplateAccess,
  type TemplateViewer,
} from "~/features/templates/services/access";
import type { TemplateStatus } from "~/features/templates/types/template";
import { AuthenticationError, ForbiddenError } from "~/lib/errors";

const guest: TemplateViewer = { kind: "guest" };
const member: TemplateViewer = { kind: "member", userId: "member-1" };
const admin: TemplateViewer = { kind: "admin", userId: "admin-1", email: "owner@example.test" };

const stored = (status: TemplateStatus, deletedAt: Date | null = null) => ({ status, deletedAt });

describe("template access policy", () => {
  it("lets everyone browse published templates and their public media", () => {
    for (const viewer of [guest, member, admin]) {
      expect(decideTemplateAccess(viewer, "browse", stored("published"))).toBe("allow");
      expect(decideTemplateAccess(viewer, "media", stored("published"))).toBe("allow");
    }
  });

  it("requires a session before a published template can be opened", () => {
    expect(decideTemplateAccess(guest, "open", stored("published"))).toBe("sign-in");
    expect(decideTemplateAccess(member, "open", stored("published"))).toBe("allow");
    expect(decideTemplateAccess(admin, "open", stored("published"))).toBe("allow");
  });

  it("answers guests before looking at the template, so drafts cannot be probed", () => {
    expect(decideTemplateAccess(guest, "open", stored("draft"))).toBe("sign-in");
    expect(decideTemplateAccess(guest, "open", null)).toBe("sign-in");
  });

  it("hides unpublished content from everyone but an administrator", () => {
    for (const status of ["draft", "unpublished"] as const) {
      expect(decideTemplateAccess(member, "open", stored(status))).toBe("hidden");
      expect(decideTemplateAccess(guest, "media", stored(status))).toBe("hidden");
      expect(decideTemplateAccess(member, "media", stored(status))).toBe("hidden");
      expect(decideTemplateAccess(admin, "open", stored(status))).toBe("allow");
      expect(decideTemplateAccess(admin, "media", stored(status))).toBe("allow");
      expect(decideTemplateAccess(admin, "browse", stored(status))).toBe("hidden");
    }
  });

  it("treats a deleted or missing template as not found for everyone signed in", () => {
    const deleted = stored("unpublished", new Date("2027-01-01T00:00:00Z"));
    for (const action of ["browse", "media", "open", "manage"] as const) {
      expect(decideTemplateAccess(admin, action, deleted)).toBe("hidden");
    }
    expect(decideTemplateAccess(member, "open", null)).toBe("hidden");
  });

  it("limits management to administrators", () => {
    expect(decideTemplateAccess(guest, "manage", stored("draft"))).toBe("sign-in");
    expect(decideTemplateAccess(member, "manage", stored("draft"))).toBe("forbidden");
    expect(decideTemplateAccess(admin, "manage", stored("published"))).toBe("allow");
  });

  it("maps each refusal to the shared typed errors", () => {
    expect(() => assertTemplateAccess(guest, "open", stored("published"))).toThrow(
      AuthenticationError,
    );
    expect(() => assertTemplateAccess(member, "manage", stored("draft"))).toThrow(ForbiddenError);
    expect(() => assertTemplateAccess(member, "open", stored("draft"))).toThrow(
      expect.objectContaining({ code: "NOT_FOUND", status: 404 }),
    );
    expect(() => assertTemplateAccess(member, "open", stored("published"))).not.toThrow();
  });
});
