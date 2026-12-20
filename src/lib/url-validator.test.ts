import { beforeEach, describe, expect, it, vi } from "vitest";
import { isPrivateIp } from "~/lib/private-ip";
import {
  isBlockedRequestUrl,
  normalizeUrl,
  parseAndValidateFormat,
  validateUrl,
} from "~/lib/url-validator";

const dns = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup: dns.lookup }));

beforeEach(() => {
  dns.lookup.mockReset();
});

describe("isPrivateIp", () => {
  it("blocks private, loopback, link-local, metadata and mapped addresses", () => {
    for (const ip of [
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "::ffff:a00:1",
      "::ffff:ac10:1",
      "::ffff:c0a8:101",
      "::ffff:6440:1",
      "::ffff:a9fe:1",
      "0:0:0:0:0:ffff:c0a8:101",
      "0:0:0:0:0:ffff:192.168.1.1",
      "127.0.0.1",
      "10.0.0.1",
      "172.16.0.1",
      "192.168.1.1",
      "100.64.0.1",
      "169.254.169.254",
      "0.0.0.0",
      "224.0.0.1",
      "255.255.255.255",
      "198.18.0.1",
      "::",
      "::1",
      "fc00::1",
      "fd12::1",
      "fe80::1",
      "ff02::1",
      "2001:db8::1",
      "64:ff9b::7f00:1",
      "2002:7f00:1::1",
      "not-an-ip",
    ]) {
      expect(isPrivateIp(ip), ip).toBe(true);
    }
  });

  it("keeps public addresses unblocked", () => {
    for (const ip of ["::ffff:808:808", "8.8.8.8", "93.184.216.34", "2606:4700:4700::1111"]) {
      expect(isPrivateIp(ip), ip).toBe(false);
    }
  });
});

describe("parseAndValidateFormat", () => {
  it("rejects private literal addresses including IPv4-mapped IPv6", () => {
    for (const raw of [
      "http://[::ffff:127.0.0.1]/",
      "http://[::ffff:7f00:1]/",
      "http://[::ffff:192.168.1.1]/",
      "http://127.0.0.1/",
      "http://10.1.2.3/",
      "http://172.20.0.1/",
      "http://192.168.0.5/",
      "http://169.254.169.254/latest/meta-data/",
      "http://100.100.0.1/",
      "http://0.0.0.0/",
      "http://[::1]/",
      "http://[fd00::1]/",
      "http://[fe80::1]/",
    ]) {
      expect(() => parseAndValidateFormat(raw), raw).toThrow(
        expect.objectContaining({ code: "PRIVATE_URL_BLOCKED" }),
      );
    }
  });

  it("rejects malformed URLs, unsafe schemes and credentials", () => {
    for (const raw of ["", "   ", "example.com", "//example.com/x", "not a url"]) {
      expect(() => parseAndValidateFormat(raw), raw).toThrow(
        expect.objectContaining({ code: "INVALID_URL" }),
      );
    }
    for (const raw of [
      "ftp://example.com/x",
      "file:///etc/passwd",
      "javascript:alert(1)",
      "data:text/html,<b>x</b>",
      "http://user:secret@example.com/",
      "https://user@example.com/",
      "http://localhost/",
      "http://LOCALHOST:3000/admin",
      "http://app.localhost/",
      "http://ip6-localhost/",
    ]) {
      expect(() => parseAndValidateFormat(raw), raw).toThrow(
        expect.objectContaining({ code: "PRIVATE_URL_BLOCKED" }),
      );
    }
  });

  it("accepts public HTTP and HTTPS destinations", () => {
    expect(parseAndValidateFormat("https://example.com/a/b?q=1").href).toBe(
      "https://example.com/a/b?q=1",
    );
    expect(parseAndValidateFormat("  http://example.com:8080/x  ").port).toBe("8080");
  });
});

describe("normalizeUrl", () => {
  it("collapses one destination to a canonical key", () => {
    expect(normalizeUrl(new URL("https://Example.COM/a/b///?q=1#frag"))).toBe(
      "https://example.com/a/b?q=1",
    );
    expect(normalizeUrl(new URL("https://example.com/"))).toBe("https://example.com");
    expect(normalizeUrl(new URL("http://example.com:8080/"))).toBe("http://example.com:8080");
  });
});

describe("validateUrl destination guard", () => {
  it("pins the request to the resolved public address", async () => {
    dns.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    const result = await validateUrl("https://Example.com/Docs/?q=1");
    expect(dns.lookup).toHaveBeenCalledWith("example.com", { all: true });
    expect(result.ip).toBe("93.184.216.34");
    expect(result.normalized).toBe("https://example.com/Docs?q=1");
  });

  it.each([
    ["a private IPv4 answer", [{ address: "10.0.0.7", family: 4 }]],
    ["a loopback answer", [{ address: "127.0.0.1", family: 4 }]],
    ["an IPv6 loopback answer", [{ address: "::1", family: 6 }]],
    [
      "a mixed public and private answer",
      [
        { address: "93.184.216.34", family: 4 },
        { address: "192.168.1.5", family: 4 },
      ],
    ],
    ["an empty DNS answer", []],
  ])("blocks a hostname resolving to %s", async (_label, answers) => {
    dns.lookup.mockResolvedValue(answers);
    await expect(validateUrl("https://rebind.example/")).rejects.toMatchObject({
      code: "PRIVATE_URL_BLOCKED",
    });
  });

  it("classifies an unresolvable host as a blocked website, not a private one", async () => {
    dns.lookup.mockRejectedValue(Object.assign(new Error("ENOTFOUND"), { code: "ENOTFOUND" }));
    await expect(validateUrl("https://gone.example/")).rejects.toMatchObject({
      code: "WEBSITE_BLOCKED",
    });
  });

  it("never consults DNS for a literal address", async () => {
    await expect(validateUrl("http://8.8.8.8/x")).resolves.toMatchObject({ ip: "8.8.8.8" });
    await expect(validateUrl("http://127.0.0.1/x")).rejects.toMatchObject({
      code: "PRIVATE_URL_BLOCKED",
    });
    expect(dns.lookup).not.toHaveBeenCalled();
  });
});

describe("isBlockedRequestUrl", () => {
  it("blocks non-http schemes, credentials, loopback names and private literals", async () => {
    await expect(isBlockedRequestUrl("file:///etc/passwd")).resolves.toBe(true);
    await expect(isBlockedRequestUrl("http://localhost/a")).resolves.toBe(true);
    await expect(isBlockedRequestUrl("http://user:pass@example.com/a")).resolves.toBe(true);
    await expect(isBlockedRequestUrl("http://169.254.169.254/latest")).resolves.toBe(true);
    await expect(isBlockedRequestUrl("data:image/png;base64,AAAA")).resolves.toBe(false);
    await expect(isBlockedRequestUrl("blob:https://example.com/1")).resolves.toBe(false);
  });

  it("treats unresolvable hosts and private DNS answers as blocked", async () => {
    dns.lookup.mockRejectedValue(new Error("EAI_AGAIN"));
    await expect(isBlockedRequestUrl("https://unresolved.example/a.png")).resolves.toBe(true);
    dns.lookup.mockResolvedValue([{ address: "192.168.10.4", family: 4 }]);
    await expect(isBlockedRequestUrl("https://internal.example/a.png")).resolves.toBe(true);
  });

  it("caches resolved public hosts within the window", async () => {
    dns.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    await expect(isBlockedRequestUrl("https://cdn.example/a.png")).resolves.toBe(false);
    await expect(isBlockedRequestUrl("https://cdn.example/b.png")).resolves.toBe(false);
    expect(dns.lookup).toHaveBeenCalledOnce();
  });
});
