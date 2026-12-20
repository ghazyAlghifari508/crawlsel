import { isIP } from "node:net";

const BLOCKED_HOSTNAMES: Record<string, true> = {
  localhost: true,
  "ip6-localhost": true,
  "ip6-loopback": true,
};

/** A loopback hostname that must never be dialled, before DNS resolution. */
export function isBlockedHostname(host: string): boolean {
  const normalized = host.toLowerCase().replace(/^\[|\]$/g, "");
  return BLOCKED_HOSTNAMES[normalized] === true || normalized.endsWith(".localhost");
}

export function isPrivateIp(ip: string): boolean {
  const normalized = ip.replace(/^\[|\]$/g, "");
  const version = isIP(normalized);
  if (version === 4) {
    return isPrivateIPv4(normalized);
  }
  if (version === 6) {
    return isPrivateIPv6(normalized);
  }
  // An unparseable address is never safe to dial.
  return true;
}

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => Number.isNaN(part) || part < 0 || part > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0) return true; // "this network"
  if (a === 10) return true; // private
  if (a === 100 && b >= 64 && b <= 127) return true; // carrier-grade NAT
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local + cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // private
  if (a === 192 && b === 0 && c === 0) return true; // IETF protocol assignments
  if (a === 192 && b === 0 && c === 2) return true; // documentation
  if (a === 192 && b === 168) return true; // private
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // documentation
  if (a === 203 && b === 0 && c === 113) return true; // documentation
  if (a >= 224) return true; // multicast and reserved/broadcast
  return false;
}

function expandIPv6(ip: string): string[] | null {
  const normalized = ip.replace(/^\[|\]$/g, "").toLowerCase();
  const withMapped = normalized.replace(/(\d+\.\d+\.\d+\.\d+)$/, (ipv4) => {
    const parts = ipv4.split(".").map(Number);
    return `${(((parts[0] ?? 0) << 8) | (parts[1] ?? 0)).toString(16)}:${(((parts[2] ?? 0) << 8) | (parts[3] ?? 0)).toString(16)}`;
  });
  const separator = withMapped.indexOf("::");
  if (separator !== -1 && withMapped.indexOf("::", separator + 2) !== -1) {
    return null;
  }
  const left = (separator === -1 ? withMapped : withMapped.slice(0, separator))
    .split(":")
    .filter(Boolean);
  const right =
    separator === -1
      ? []
      : withMapped
          .slice(separator + 2)
          .split(":")
          .filter(Boolean);
  const missing = 8 - left.length - right.length;
  if (separator === -1 && missing !== 0) {
    return null;
  }
  if (missing < 0) {
    return null;
  }
  const groups = [...left, ...Array.from({ length: missing }, () => "0"), ...right];
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) {
    return null;
  }
  return groups.map((group) => Number.parseInt(group, 16).toString(16));
}

function isPrivateIPv6(ip: string): boolean {
  const groups = expandIPv6(ip);
  if (!groups) {
    return true;
  }
  const numbers = groups.map((group) => Number.parseInt(group, 16));
  const [first = 0, second = 0] = numbers;
  if (numbers.every((value) => value === 0)) return true; // unspecified ::
  if (numbers.slice(0, 7).every((value) => value === 0) && numbers[7] === 1) return true; // loopback ::1
  if ((first & 0xfe00) === 0xfc00) return true; // unique local fc00::/7
  if ((first & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
  if ((first & 0xff00) === 0xff00) return true; // multicast ff00::/8
  if (first === 0x2001 && second === 0x0db8) return true; // documentation 2001:db8::/32
  if (first === 0x0064 && second === 0xff9b) return true; // NAT64 64:ff9b::/96

  // IPv4-mapped, IPv4-compatible, and 6to4 addresses embed an IPv4 destination.
  const isMapped = numbers.slice(0, 5).every((value) => value === 0) && numbers[5] === 0xffff;
  const isCompatible = numbers.slice(0, 6).every((value) => value === 0);
  if (isMapped || isCompatible) {
    const ipv4 = `${numbers[6] >> 8}.${numbers[6] & 255}.${numbers[7] >> 8}.${numbers[7] & 255}`;
    return isPrivateIPv4(ipv4);
  }
  if (first === 0x2002) {
    const ipv4 = `${second >> 8}.${second & 255}.${numbers[2] >> 8}.${numbers[2] & 255}`;
    return isPrivateIPv4(ipv4);
  }
  return false;
}
