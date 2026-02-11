/**
 * Smart API Caching with Request Deduplication
 *
 * Features:
 * - Deduplicates in-flight requests (main benefit)
 * - Tiered TTL caching based on data volatility
 * - Manual cache bypass for forced refresh
 */

interface CacheEntry {
  data: unknown;
  expires: number;
}

// Static commands - rarely change (TTL: 5 minutes)
const STATIC_COMMANDS = [
  "/system/routerboard/print",
  "/system/license/print",
  "/system/identity/print",
  "/system/package/print",
  "/user/print",
  "/user/group/print",
  "/certificate/print",
  "/snmp/community/print",
  "/disk/print",
];

// Structural commands - change occasionally (TTL: 30 seconds)
const STRUCTURAL_COMMANDS = [
  "/interface/print",
  "/interface/ethernet/print",
  "/interface/vlan/print",
  "/interface/bridge/print",
  "/interface/bridge/port/print",
  "/interface/bonding/print",
  "/interface/wireless/print",
  "/interface/wireguard/print",
  "/interface/wireguard/peers/print",
  "/interface/list/print",
  "/interface/list/member/print",
  "/ip/address/print",
  "/ip/pool/print",
  "/ip/firewall/filter/print",
  "/ip/firewall/nat/print",
  "/ip/firewall/mangle/print",
  "/ip/firewall/raw/print",
  "/ip/firewall/address-list/print",
  "/ip/dhcp-server/print",
  "/ip/dhcp-server/network/print",
  "/ip/dns/print",
  "/ip/dns/static/print",
  "/ip/route/print",
  "/ip/service/print",
  "/ipv6/address/print",
  "/ipv6/route/print",
  "/ipv6/firewall/filter/print",
  "/ipv6/firewall/nat/print",
  "/ipv6/firewall/mangle/print",
  "/ipv6/firewall/raw/print",
  "/ipv6/firewall/address-list/print",
  "/routing/bgp/connection/print",
  "/routing/bgp/template/print",
  "/routing/ospf/instance/print",
  "/routing/ospf/area/print",
  "/routing/ospf/interface-template/print",
  "/routing/filter/rule/print",
  "/routing/table/print",
  "/routing/rule/print",
  "/queue/simple/print",
  "/queue/tree/print",
  "/queue/type/print",
  "/ppp/profile/print",
  "/ppp/secret/print",
  "/ip/ipsec/policy/print",
  "/ip/ipsec/peer/print",
  "/ip/ipsec/profile/print",
  "/ip/ipsec/proposal/print",
  "/ip/ipsec/identity/print",
  "/ip/ipsec/mode-config/print",
];

// Dynamic commands that should NEVER be cached
const DYNAMIC_PATTERNS = [
  "/system/resource/print",
  "/system/health/print",
  "/system/clock/print",
  "/ip/firewall/connection/print",
  "/ip/ipsec/active-peers/print",
  "/ppp/active/print",
  "/ip/dhcp-server/lease/print",
  "/ip/arp/print",
  "/ip/neighbor/print",
  "/routing/ospf/neighbor/print",
  "/routing/bgp/session/print",
  "/routing/bfd/session/print",
  "/log/print",
  "/system/history/print",
  "monitor",
  "active",
];

class ApiCache {
  private inFlight: Map<string, Promise<unknown>> = new Map();
  private cache: Map<string, CacheEntry> = new Map();

  /**
   * Get TTL for a command based on its volatility
   * @returns TTL in milliseconds (0 = no cache)
   */
  getTTL(command: string): number {
    const normalizedCommand = command.toLowerCase().trim();

    // Check if it's a dynamic command (no cache)
    for (const pattern of DYNAMIC_PATTERNS) {
      if (normalizedCommand.includes(pattern.toLowerCase())) {
        return 0;
      }
    }

    // Check if it's a static command (5 min cache)
    for (const staticCmd of STATIC_COMMANDS) {
      if (normalizedCommand.startsWith(staticCmd.toLowerCase())) {
        return 300000; // 5 minutes
      }
    }

    // Check if it's a structural command (120s cache)
    for (const structuralCmd of STRUCTURAL_COMMANDS) {
      if (normalizedCommand.startsWith(structuralCmd.toLowerCase())) {
        return 120000; // 120 seconds
      }
    }

    // Default: no cache for unknown commands
    return 0;
  }

  /**
   * Get cached data or fetch it
   * @param key - Cache key (usually `cmd:${deviceId}:${command}`)
   * @param fetcher - Function to fetch data if not cached
   * @param bypassCache - Force fresh fetch, ignoring cache
   */
  async get<T>(
    key: string,
    fetcher: () => Promise<T>,
    bypassCache = false
  ): Promise<T> {
    // Extract command from key to determine TTL
    // Key format: cmd:${deviceId}:${command}
    const commandMatch = key.match(/^cmd:\d+:(.+)$/);
    const command = commandMatch ? commandMatch[1] : "";
    const ttl = this.getTTL(command);

    // Check cache first (unless bypassing)
    if (!bypassCache && ttl > 0) {
      const cached = this.cache.get(key);
      if (cached && cached.expires > Date.now()) {
        return cached.data as T;
      }
    }

    // Check for in-flight request (deduplication always active)
    const inFlightRequest = this.inFlight.get(key);
    if (inFlightRequest && !bypassCache) {
      return inFlightRequest as Promise<T>;
    }

    // Create new request
    const request = fetcher()
      .then((data) => {
        // Cache the result if TTL > 0
        if (ttl > 0) {
          this.cache.set(key, {
            data,
            expires: Date.now() + ttl,
          });
        }
        return data;
      })
      .finally(() => {
        // Remove from in-flight after completion
        this.inFlight.delete(key);
      });

    // Track in-flight request
    this.inFlight.set(key, request);

    return request;
  }

  /**
   * Invalidate cache entries matching a pattern
   * @param pattern - String or regex to match cache keys
   */
  invalidate(pattern: string | RegExp): void {
    const regex = typeof pattern === "string" ? new RegExp(pattern) : pattern;

    for (const key of this.cache.keys()) {
      if (regex.test(key)) {
        this.cache.delete(key);
      }
    }
  }

  /**
   * Invalidate all cache entries for a specific device
   * @param deviceId - Device ID to invalidate
   */
  invalidateDevice(deviceId: number): void {
    this.invalidate(`^cmd:${deviceId}:`);
  }

  /**
   * Clear all cached data
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Get cache stats for debugging
   */
  getStats(): { cacheSize: number; inFlightCount: number } {
    return {
      cacheSize: this.cache.size,
      inFlightCount: this.inFlight.size,
    };
  }
}

// Singleton instance
export const apiCache = new ApiCache();
