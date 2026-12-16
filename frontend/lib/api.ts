import { apiCache } from "./api-cache";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "/api/v1";

interface ApiError {
  detail: string;
}

// Event emitter for auth state changes
type AuthEventListener = () => void;
const authEventListeners: AuthEventListener[] = [];

export function onAuthError(listener: AuthEventListener) {
  authEventListeners.push(listener);
  return () => {
    const index = authEventListeners.indexOf(listener);
    if (index > -1) {
      authEventListeners.splice(index, 1);
    }
  };
}

function emitAuthError() {
  authEventListeners.forEach(listener => listener());
}

class ApiClient {
  private token: string | null = null;

  setToken(token: string | null) {
    this.token = token;
    if (token) {
      localStorage.setItem("rosctl_token", token);
    } else {
      localStorage.removeItem("rosctl_token");
    }
  }

  getToken(): string | null {
    // Always try to load from localStorage if we don't have a token cached
    if (!this.token && typeof window !== "undefined") {
      this.token = localStorage.getItem("rosctl_token");
    }
    return this.token;
  }

  // Force reload token from localStorage (useful after page navigation)
  reloadToken(): string | null {
    if (typeof window !== "undefined") {
      this.token = localStorage.getItem("rosctl_token");
    }
    return this.token;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const token = this.getToken();
    const headers: HeadersInit = {
      "Content-Type": "application/json",
      ...options.headers,
    };

    if (token) {
      (headers as Record<string, string>)["Authorization"] = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
    });

    if (!response.ok) {
      // Handle 401 Unauthorized - token expired or invalid
      if (response.status === 401) {
        // Clear token and notify listeners
        this.setToken(null);
        localStorage.removeItem("rosctl_user");
        emitAuthError();
        throw new Error("Session expired. Please log in again.");
      }

      const error: ApiError = await response.json().catch(() => ({
        detail: "An unknown error occurred",
      }));
      throw new Error(error.detail);
    }

    if (response.status === 204) {
      return {} as T;
    }

    return response.json();
  }

  // Auth
  async login(username: string, password: string): Promise<LoginResponse> {
    const result = await this.request<LoginResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    this.setToken(result.access_token);
    return result;
  }

  logout() {
    this.setToken(null);
    localStorage.removeItem("rosctl_user");
  }

  // Users
  async getCurrentUser(): Promise<CurrentUser> {
    return this.request<CurrentUser>("/users/me");
  }

  async getUsers(params?: { skip?: number; limit?: number }): Promise<UserListResponse> {
    const searchParams = new URLSearchParams();
    if (params?.skip) searchParams.set("skip", params.skip.toString());
    if (params?.limit) searchParams.set("limit", params.limit.toString());
    const query = searchParams.toString();
    return this.request<UserListResponse>(`/users${query ? `?${query}` : ""}`);
  }

  async createUser(data: UserCreate): Promise<User> {
    return this.request<User>("/users", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateUser(id: number, data: UserUpdate): Promise<User> {
    return this.request<User>(`/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async deleteUser(id: number): Promise<void> {
    return this.request<void>(`/users/${id}`, {
      method: "DELETE",
    });
  }

  // Devices
  async getDevices(params?: {
    skip?: number;
    limit?: number;
    status_filter?: string;
    group?: string;
    site_id?: number;
    search?: string;
    role?: string;            // router | switch | ap | cpe | other | unassigned
    sort?: DeviceSortKey;
    order?: "asc" | "desc";
  }): Promise<DeviceList> {
    const searchParams = new URLSearchParams();
    if (params?.skip) searchParams.set("skip", params.skip.toString());
    if (params?.limit) searchParams.set("limit", params.limit.toString());
    if (params?.status_filter) searchParams.set("status_filter", params.status_filter);
    if (params?.group) searchParams.set("group", params.group);
    if (params?.site_id !== undefined) searchParams.set("site_id", params.site_id.toString());
    if (params?.search) searchParams.set("search", params.search);
    if (params?.role) searchParams.set("role", params.role);
    if (params?.sort) searchParams.set("sort", params.sort);
    if (params?.order) searchParams.set("order", params.order);

    const query = searchParams.toString();
    return this.request<DeviceList>(`/devices${query ? `?${query}` : ""}`);
  }

  async getDevice(id: number): Promise<Device> {
    return this.request<Device>(`/devices/${id}`);
  }

  async createDevice(data: DeviceCreate): Promise<Device> {
    return this.request<Device>("/devices", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateDevice(id: number, data: DeviceUpdate): Promise<Device> {
    return this.request<Device>(`/devices/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  async deleteDevice(id: number): Promise<void> {
    return this.request<void>(`/devices/${id}`, {
      method: "DELETE",
    });
  }

  async testDeviceConnection(id: number): Promise<DeviceTestResult> {
    return this.request<DeviceTestResult>(`/devices/${id}/test`, {
      method: "POST",
    });
  }

  // Execute RouterOS command (whitelisted resources only - for UI sections)
  async executeCommand(deviceId: number, command: string, bypassCache = false): Promise<RouterOSResponse> {
    const cacheKey = `cmd:${deviceId}:${command}`;
    return apiCache.get(
      cacheKey,
      () =>
        this.request<RouterOSResponse>(`/devices/${deviceId}/command`, {
          method: "POST",
          body: JSON.stringify({ command }),
        }),
      bypassCache
    );
  }

  // Invalidate cache for a device (call after mutations)
  invalidateDeviceCache(deviceId: number): void {
    apiCache.invalidateDevice(deviceId);
  }

  // Invalidate all cache
  invalidateAllCache(): void {
    apiCache.clear();
  }

  // Execute CRUD action on a RouterOS resource
  async resourceAction(deviceId: number, request: ResourceActionRequest): Promise<ResourceActionResponse> {
    const result = await this.request<ResourceActionResponse>(`/devices/${deviceId}/resource`, {
      method: "POST",
      body: JSON.stringify(request),
    });
    // Invalidate cache for this device after any mutation
    if (result.success) {
      this.invalidateDeviceCache(deviceId);
    }
    return result;
  }

  // Execute any RouterOS command (full terminal access)
  async terminalExecute(deviceId: number, command: string): Promise<TerminalResponse> {
    return this.request<TerminalResponse>(`/devices/${deviceId}/terminal`, {
      method: "POST",
      body: JSON.stringify({ command }),
    });
  }

  // Get current status of all devices (fast, reads from DB)
  async getDevicesStatus(): Promise<BulkStatusResponse> {
    return this.request<BulkStatusResponse>("/devices/status");
  }

  // Force a live status check of all devices (slow, makes API connections)
  async checkDevicesStatus(): Promise<BulkStatusResponse> {
    return this.request<BulkStatusResponse>("/devices/status/check", {
      method: "POST",
    });
  }

  // Get dashboard statistics
  // role: router | switch | ap | cpe | other | unassigned; omit for the whole fleet
  async getDashboard(role?: string | null): Promise<DashboardResponse> {
    const qs = role && role !== "all" ? `?role=${encodeURIComponent(role)}` : "";
    return this.request<DashboardResponse>(`/devices/dashboard${qs}`);
  }

  // Build WebSocket base URL from API_BASE_URL
  // Handles both absolute (http://...) and relative (/api/v1) URLs
  private getWsBase(): string {
    if (API_BASE_URL.startsWith("http")) {
      return API_BASE_URL.replace(/^http/, "ws");
    }
    // Relative URL — derive from current page origin
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${window.location.host}${API_BASE_URL}`;
  }

  // Terminal WebSocket URL for SSH connection (direct mode)
  // Note: Token is passed via Sec-WebSocket-Protocol header for security
  // (avoiding token in URL which appears in server logs and browser history)
  getTerminalWebSocketUrl(deviceId: number): string {
    return `${this.getWsBase()}/devices/${deviceId}/terminal`;
  }

  // Get the token for WebSocket subprotocol authentication
  getWebSocketToken(): string | null {
    return this.getToken();
  }

  // Terminal WebSocket URL for agent devices (container agent mode)
  getAgentTerminalWebSocketUrl(deviceId: number): string {
    return `${this.getWsBase()}/agent/terminal/${deviceId}`;
  }

  // RoMON
  async getRomonPeers(deviceId: number): Promise<RomonPeerListResponse> {
    return this.request<RomonPeerListResponse>(`/devices/${deviceId}/romon/peers`);
  }

  async discoverRomonPeers(deviceId: number): Promise<RomonPeerListResponse> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 120000); // 2 min timeout
    try {
      return await this.request<RomonPeerListResponse>(`/devices/${deviceId}/romon/discover`, {
        method: "POST",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  getRomonTerminalWebSocketUrl(deviceId: number, mac: string): string {
    return `${this.getWsBase()}/devices/${deviceId}/romon/terminal/${encodeURIComponent(mac)}`;
  }

  // Get interface traffic data for a specific interface
  async getInterfaceTraffic(deviceId: number, interfaceName: string): Promise<InterfaceTrafficResponse> {
    return this.request<InterfaceTrafficResponse>(
      `/devices/${deviceId}/interface/${encodeURIComponent(interfaceName)}/traffic`
    );
  }

  // WiFi summary (radios, SSIDs with live monitor state, clients, uplink) in one call.
  // Routed through apiCache only for in-flight de-duplication: the key is not a
  // `cmd:` key, so the cache assigns it no TTL and nothing is stored between polls.
  async getWifiSummary(deviceId: number): Promise<WifiSummary> {
    return apiCache.get(
      `wifi:${deviceId}`,
      () => this.request<WifiSummary>(`/devices/${deviceId}/wifi`)
    );
  }

  // System operations
  async rebootDevice(deviceId: number): Promise<SystemOperationResponse> {
    return this.request<SystemOperationResponse>(`/devices/${deviceId}/system/reboot`, {
      method: "POST",
    });
  }

  async shutdownDevice(deviceId: number): Promise<SystemOperationResponse> {
    return this.request<SystemOperationResponse>(`/devices/${deviceId}/system/shutdown`, {
      method: "POST",
    });
  }

  // DNS operations
  async flushDnsCache(deviceId: number): Promise<SystemOperationResponse> {
    return this.request<SystemOperationResponse>(`/devices/${deviceId}/dns/flush`, {
      method: "POST",
    });
  }

  // Package operations
  async checkPackageUpdates(deviceId: number): Promise<PackageUpdateResponse> {
    return this.request<PackageUpdateResponse>(`/devices/${deviceId}/packages/check`, {
      method: "POST",
    });
  }

  async installPackageUpdates(deviceId: number): Promise<SystemOperationResponse> {
    return this.request<SystemOperationResponse>(`/devices/${deviceId}/packages/install`, {
      method: "POST",
    });
  }

  // Enrollment - Keys
  async getEnrollmentKeys(): Promise<EnrollmentKey[]> {
    return this.request<EnrollmentKey[]>("/enrollment/keys");
  }

  async createEnrollmentKey(data: EnrollmentKeyCreate): Promise<EnrollmentKey> {
    return this.request<EnrollmentKey>("/enrollment/keys", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async deleteEnrollmentKey(keyId: number): Promise<void> {
    return this.request<void>(`/enrollment/keys/${keyId}`, {
      method: "DELETE",
    });
  }

  // Enrollment - Pending Devices
  // Paginated, with optional source ("netbox" | "kea" | "agent") and free-text search
  async getPendingDevices(params: { skip?: number; limit?: number; source?: string; search?: string } = {}): Promise<PendingDeviceList> {
    const qs = new URLSearchParams();
    if (params.skip) qs.set("skip", String(params.skip));
    if (params.limit) qs.set("limit", String(params.limit));
    if (params.source && params.source !== "all") qs.set("source", params.source);
    if (params.search) qs.set("search", params.search);
    const query = qs.toString();
    return this.request<PendingDeviceList>(`/enrollment/pending${query ? `?${query}` : ""}`);
  }

  async adoptDevice(serial: string, data?: AdoptDeviceRequest): Promise<AdoptedDevice> {
    return this.request<AdoptedDevice>(`/enrollment/adopt/${serial}`, {
      method: "POST",
      body: JSON.stringify(data || {}),
    });
  }

  async rejectDevice(serial: string): Promise<void> {
    return this.request<void>(`/enrollment/reject/${serial}`, {
      method: "DELETE",
    });
  }

  // Bulk adopt / reject: each device is handled independently server-side, see results[]
  async adoptDevicesBulk(serials: string[]): Promise<BulkActionResponse> {
    return this.request<BulkActionResponse>("/enrollment/adopt-bulk", {
      method: "POST",
      body: JSON.stringify({ serials }),
    });
  }

  async rejectDevicesBulk(serials: string[]): Promise<BulkActionResponse> {
    return this.request<BulkActionResponse>("/enrollment/reject-bulk", {
      method: "POST",
      body: JSON.stringify({ serials }),
    });
  }

  // Settings
  async getPublicSettings(): Promise<PublicSettings> {
    return this.request<PublicSettings>("/settings/public");
  }

  async getVersion(): Promise<{ version: string; commit: string }> {
    return this.request<{ version: string; commit: string }>("/version");
  }

  async getSettings(): Promise<Settings> {
    return this.request<Settings>("/settings");
  }

  async updateSettings(data: SettingsUpdate): Promise<Settings> {
    return this.request<Settings>("/settings", {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  async testGitHubConnection(): Promise<GitHubTestResponse> {
    return this.request<GitHubTestResponse>("/settings/github/test", {
      method: "POST",
    });
  }

  async getNetBoxDeviceRoles(): Promise<NetBoxRolesResponse> {
    return this.request<NetBoxRolesResponse>("/settings/netbox/roles");
  }

  async getNetBoxPrefixRoles(): Promise<NetBoxRolesResponse> {
    return this.request<NetBoxRolesResponse>("/settings/netbox/prefix-roles");
  }

  async getKeaPrefixes(): Promise<KeaPrefixesResponse> {
    return this.request<KeaPrefixesResponse>("/kea/prefixes");
  }

  // Prefix / site drill-down (Kea DHCP pages). All read the sync snapshot; nothing hits Kea live.
  async getKeaPrefix(id: number): Promise<KeaPrefixDetail> {
    return this.request<KeaPrefixDetail>(`/kea/prefixes/${id}`);
  }

  async getKeaPrefixHistory(id: number, range: KeaHistoryRange): Promise<KeaHistoryResponse> {
    return this.request<KeaHistoryResponse>(`/kea/prefixes/${id}/history?range=${range}`);
  }

  async getKeaPrefixLeases(id: number, params: KeaLeaseQuery = {}): Promise<KeaLeaseList> {
    return this.request<KeaLeaseList>(`/kea/prefixes/${id}/leases${this.keaLeaseQuery(params)}`);
  }

  // Cmd+K: devices, sites, leases and prefixes matching one query
  // Units (customers): the units of every site, copied from NetBox, and the people at them
  async getUnits(params: UnitQuery = {}): Promise<UnitList> {
    const q = new URLSearchParams();
    if (params.search) q.set("search", params.search);
    if (params.site_id) q.set("site_id", String(params.site_id));
    if (params.building !== undefined) q.set("building", params.building);
    if (params.contact) q.set("contact", params.contact);
    if (params.skip) q.set("skip", String(params.skip));
    if (params.limit) q.set("limit", String(params.limit));
    const qs = q.toString();
    return this.request<UnitList>(`/units${qs ? `?${qs}` : ""}`);
  }

  async getUnitSites(): Promise<UnitSiteSummary[]> {
    return this.request<UnitSiteSummary[]>("/units/sites");
  }

  async getUnit(id: number): Promise<UnitDetail> {
    return this.request<UnitDetail>(`/units/${id}`);
  }

  async syncUnits(): Promise<{ units: number; created: number; updated: number; removed: number; sites_created: number }> {
    return this.request("/units/sync", { method: "POST" });
  }

  async addUnitContact(unitId: number, body: UnitContactBody): Promise<UnitContact> {
    return this.request<UnitContact>(`/units/${unitId}/contacts`, { method: "POST", body: JSON.stringify(body) });
  }

  async updateUnitContact(contactId: number, body: UnitContactBody): Promise<UnitContact> {
    return this.request<UnitContact>(`/unit-contacts/${contactId}`, { method: "PUT", body: JSON.stringify(body) });
  }

  async deleteUnitContact(contactId: number): Promise<void> {
    return this.request<void>(`/unit-contacts/${contactId}`, { method: "DELETE" });
  }

  // Calls: the phone system's call log (JustCall) and the unit each call was with
  async getCalls(params: CallQuery = {}): Promise<CallList> {
    const q = new URLSearchParams();
    if (params.state) q.set("state", params.state);
    if (params.direction) q.set("direction", params.direction);
    if (params.unit_id) q.set("unit_id", String(params.unit_id));
    if (params.site_id) q.set("site_id", String(params.site_id));
    if (params.days) q.set("days", String(params.days));
    if (params.search) q.set("search", params.search);
    if (params.skip) q.set("skip", String(params.skip));
    if (params.limit) q.set("limit", String(params.limit));
    const qs = q.toString();
    return this.request<CallList>(`/calls${qs ? `?${qs}` : ""}`);
  }

  // The numbers that still need a unit, each with its waiting calls rolled up
  async getCallers(params: { search?: string; sort?: "calls" | "recent"; suggested?: boolean; skip?: number; limit?: number } = {}): Promise<CallerList> {
    const q = new URLSearchParams();
    if (params.search) q.set("search", params.search);
    if (params.sort) q.set("sort", params.sort);
    if (params.suggested) q.set("suggested", "true");
    if (params.skip) q.set("skip", String(params.skip));
    if (params.limit) q.set("limit", String(params.limit));
    const qs = q.toString();
    return this.request<CallerList>(`/calls/callers${qs ? `?${qs}` : ""}`);
  }

  async getCallStats(params: { days?: number; site_id?: number } = {}): Promise<CallStats> {
    const q = new URLSearchParams();
    if (params.days) q.set("days", String(params.days));
    if (params.site_id) q.set("site_id", String(params.site_id));
    const qs = q.toString();
    return this.request<CallStats>(`/calls/stats${qs ? `?${qs}` : ""}`);
  }

  // Properties whose accounts agents name in call notes but which have no units in rosctl
  /** Callers who rang without getting through and have not been spoken to since. */
  async getCallbacks(params: { days?: number; search?: string; skip?: number; limit?: number } = {}): Promise<CallbackList> {
    const q = new URLSearchParams();
    if (params.days) q.set("days", String(params.days));
    if (params.search) q.set("search", params.search);
    if (params.skip) q.set("skip", String(params.skip));
    if (params.limit) q.set("limit", String(params.limit));
    const qs = q.toString();
    return this.request<CallbackList>(`/calls/callbacks${qs ? `?${qs}` : ""}`);
  }

  /** Calls per property, busiest first; `days` left out means all time. */
  async getCallsByProperty(days?: number): Promise<PropertyCallList> {
    return this.request<PropertyCallList>(`/calls/by-property${days ? `?days=${days}` : ""}`);
  }

  /** Take a caller off the Call back list: they were reached another way. */
  async markCallbackDone(contactNumber: string, done = true): Promise<{ calls: number }> {
    return this.request("/calls/callbacks/done", { method: "POST", body: JSON.stringify({ contact_number: contactNumber, done }) });
  }

  /** The support desk at a glance, for the dashboard. */
  async getSupportSummary(): Promise<SupportSummary> {
    return this.request<SupportSummary>("/calls/support-summary");
  }

  async getMissingUnits(): Promise<MissingProperty[]> {
    return this.request<MissingProperty[]>("/calls/missing-units");
  }

  async syncCalls(): Promise<{ calls: number; created: number; updated: number; matched: number }> {
    return this.request("/calls/sync", { method: "POST" });
  }

  async assignCall(callId: number, body: { unit_id: number | null; contact_name?: string | null; remember_number?: boolean; whole_number?: boolean }): Promise<Call> {
    return this.request<Call>(`/calls/${callId}/assign`, { method: "POST", body: JSON.stringify(body) });
  }

  async ignoreCall(callId: number, ignored: boolean): Promise<Call> {
    return this.request<Call>(`/calls/${callId}/ignore`, { method: "POST", body: JSON.stringify({ ignored }) });
  }

  async testJustCall(): Promise<{ success: boolean; message: string; last_sync: string | null }> {
    return this.request("/settings/justcall/test", { method: "POST" });
  }

  // Tickets: support work on a unit, stored as tasks in Vikunja
  async getTickets(params: TicketQuery = {}): Promise<TicketList> {
    const q = new URLSearchParams();
    if (params.state) q.set("state", params.state);
    if (params.assignee) q.set("assignee", params.assignee);
    if (params.unit_id) q.set("unit_id", String(params.unit_id));
    if (params.search) q.set("search", params.search);
    if (params.skip) q.set("skip", String(params.skip));
    if (params.limit) q.set("limit", String(params.limit));
    const qs = q.toString();
    return this.request<TicketList>(`/tickets${qs ? `?${qs}` : ""}`);
  }

  async getTicket(ticketId: number): Promise<TicketDetail> {
    return this.request<TicketDetail>(`/tickets/${ticketId}`);
  }

  async getTicketAssignees(): Promise<TicketUser[]> {
    return this.request<TicketUser[]>("/tickets/assignees");
  }

  async createTicket(body: TicketInput & { title: string; call_id?: number | null }): Promise<TicketDetail> {
    return this.request<TicketDetail>("/tickets", { method: "POST", body: JSON.stringify(body) });
  }

  // Only the fields sent change; assignee_id and unit_id can be null to clear them
  async updateTicket(ticketId: number, body: TicketInput & { done?: boolean }): Promise<TicketDetail> {
    return this.request<TicketDetail>(`/tickets/${ticketId}`, { method: "PUT", body: JSON.stringify(body) });
  }

  async addTicketComment(ticketId: number, text: string, close = false): Promise<TicketDetail> {
    return this.request<TicketDetail>(`/tickets/${ticketId}/comments`, { method: "POST", body: JSON.stringify({ text, close }) });
  }

  async syncTickets(): Promise<{ tasks: number; created: number; updated: number }> {
    return this.request("/tickets/sync", { method: "POST" });
  }

  // Add a call to an existing ticket, or (null) take it off its ticket
  /** Confirm every clear-cut suggestion at once; `dryRun` only counts them. */
  async confirmSuggestions(dryRun = false): Promise<{ numbers: number; calls: number; left: number; applied: boolean }> {
    return this.request(`/calls/confirm-suggestions${dryRun ? "?dry_run=true" : ""}`, { method: "POST" });
  }

  async setCallTicket(callId: number, ticketId: number | null): Promise<Call> {
    return this.request<Call>(`/calls/${callId}/ticket`, { method: "POST", body: JSON.stringify({ ticket_id: ticketId }) });
  }

  async testVikunja(): Promise<{ success: boolean; message: string; last_sync: string | null }> {
    return this.request("/settings/vikunja/test", { method: "POST" });
  }

  async globalSearch(q: string): Promise<GlobalSearchResponse> {
    return this.request<GlobalSearchResponse>(`/search?q=${encodeURIComponent(q)}`);
  }

  // Leases across every prefix and site (the search box on the Kea DHCP Leases page)
  async searchKeaLeases(params: KeaLeaseQuery = {}): Promise<KeaLeaseList> {
    return this.request<KeaLeaseList>(`/kea/leases${this.keaLeaseQuery(params)}`);
  }

  async getKeaSite(name: string): Promise<KeaSiteDetail> {
    return this.request<KeaSiteDetail>(`/kea/sites/${encodeURIComponent(name)}`);
  }

  async getKeaSiteHistory(name: string, range: KeaHistoryRange): Promise<KeaHistoryResponse> {
    return this.request<KeaHistoryResponse>(`/kea/sites/${encodeURIComponent(name)}/history?range=${range}`);
  }

  async getKeaSiteLeases(name: string, params: KeaLeaseQuery = {}): Promise<KeaLeaseList> {
    return this.request<KeaLeaseList>(`/kea/sites/${encodeURIComponent(name)}/leases${this.keaLeaseQuery(params)}`);
  }

  async getKeaAlerts(): Promise<KeaAlertsResponse> {
    return this.request<KeaAlertsResponse>("/kea/alerts");
  }

  // DHCP relays seen in option 82 and what hangs off each port
  async getKeaRelays(): Promise<KeaRelaysResponse> {
    return this.request<KeaRelaysResponse>("/kea/relays");
  }

  // Active leases relayed through one device (switch), grouped by port
  async getDeviceDhcpClients(deviceId: number): Promise<KeaDeviceDhcpClients> {
    return this.request<KeaDeviceDhcpClients>(`/kea/devices/${deviceId}/dhcp-clients`);
  }

  // Adopt the device behind a lease as a CPE (admin). Runs the normal Kea adoption path.
  // Name a relay rosctl does not manage; an empty label removes the name
  async setKeaRelayLabel(remoteId: string, label: string): Promise<void> {
    await this.request<void>("/kea/relays/label", { method: "PUT", body: JSON.stringify({ remote_id: remoteId, label }) });
  }

  async adoptKeaLease(leaseId: number, name?: string): Promise<KeaLeaseAdoptResponse> {
    const result = await this.request<KeaLeaseAdoptResponse>(`/kea/leases/${leaseId}/adopt`, {
      method: "POST",
      body: JSON.stringify({ name: name || null }),
    });
    apiCache.clear(); // a new device changes the device list, dashboard counts and site views
    return result;
  }

  private keaLeaseQuery(params: KeaLeaseQuery): string {
    const q = new URLSearchParams();
    if (params.skip) q.set("skip", String(params.skip));
    if (params.limit) q.set("limit", String(params.limit));
    if (params.search) q.set("search", params.search);
    if (params.vendor_class) q.set("vendor_class", params.vendor_class);
    if (params.include_inactive) q.set("include_inactive", "true");
    if (params.ap_device_id) q.set("ap_device_id", String(params.ap_device_id));
    if (params.sort) { q.set("sort", params.sort); q.set("order", params.order ?? "asc"); }
    const s = q.toString();
    return s ? `?${s}` : "";
  }

  // Connected clients over time for an access point (WiFi collector samples)
  /** Uplinks, routing sessions, busiest interfaces, DHCP, connection table and health of a router. */
  async getRouterSummary(deviceId: number): Promise<RouterSummary> {
    return this.request<RouterSummary>(`/devices/${deviceId}/router`);
  }

  /** Download / upload rate of a switch's or router's uplink over time. */
  async getUplinkTraffic(deviceId: number, range: "24h" | "7d" | "30d"): Promise<UplinkTrafficResponse> {
    return this.request<UplinkTrafficResponse>(`/devices/${deviceId}/uplink-traffic?range=${range}`);
  }

  /** Every physical port of a switch with link, PoE, optics, VLANs and connected devices. */
  async getSwitchSummary(deviceId: number): Promise<SwitchSummary> {
    return this.request<SwitchSummary>(`/devices/${deviceId}/switch`);
  }

  /** LTE modem, WireGuard tunnels, default routes and month-to-date usage for an out-of-band device. */
  async getOobSummary(deviceId: number): Promise<OobSummary> {
    return this.request<OobSummary>(`/devices/${deviceId}/oob`);
  }

  /** WiFi usage across the access points in a dashboard scope (role filter, or every AP). */
  async getWifiFleetStats(role?: string | null): Promise<WifiFleetStats> {
    const qs = role && role !== "all" ? `?role=${encodeURIComponent(role)}` : "";
    return this.request<WifiFleetStats>(`/wifi/fleet-stats${qs}`);
  }

  // Uplink traffic and DHCP clients across the routers or switches of a dashboard role
  // LTE data used by the OOB devices of a dashboard role
  async getOobFleetUsage(role?: string): Promise<OobFleetUsage> {
    const q = role && role !== "all" ? `?role=${encodeURIComponent(role)}` : "";
    return this.request<OobFleetUsage>(`/oob/fleet-usage${q}`);
  }

  // PoE power and port state across the devices of a dashboard role
  async getPoeFleetStats(role?: string | null): Promise<PoeFleetStats> {
    const qs = role && role !== "all" ? `?role=${encodeURIComponent(role)}` : "";
    return this.request<PoeFleetStats>(`/poe/fleet-stats${qs}`);
  }

  async getUplinkFleetStats(role?: string | null): Promise<UplinkFleetStats> {
    const qs = role && role !== "all" ? `?role=${encodeURIComponent(role)}` : "";
    return this.request<UplinkFleetStats>(`/uplink-traffic/fleet-stats${qs}`);
  }

  async getWifiHistory(deviceId: number, range: KeaHistoryRange): Promise<WifiHistoryResponse> {
    return this.request<WifiHistoryResponse>(`/devices/${deviceId}/wifi/history?range=${range}`);
  }

  async testKeaConnection(): Promise<KeaTestResponse> {
    return this.request<KeaTestResponse>("/settings/kea/test", { method: "POST" });
  }

  async fetchKeaLeases(): Promise<KeaFetchResponse> {
    return this.request<KeaFetchResponse>("/settings/kea/fetch", { method: "POST" });
  }

  async testNetBoxConnection(): Promise<NetBoxTestResponse> {
    return this.request<NetBoxTestResponse>("/settings/netbox/test", {
      method: "POST",
    });
  }

  async fetchNetBoxDevices(): Promise<NetBoxFetchResponse> {
    return this.request<NetBoxFetchResponse>("/settings/netbox/fetch", {
      method: "POST",
    });
  }

  // Backups
  async createBackup(deviceId: number): Promise<Backup> {
    return this.request<Backup>(`/devices/${deviceId}/backups`, {
      method: "POST",
    });
  }

  async getBackups(deviceId: number, params?: { skip?: number; limit?: number }): Promise<BackupList> {
    const searchParams = new URLSearchParams();
    if (params?.skip) searchParams.set("skip", params.skip.toString());
    if (params?.limit) searchParams.set("limit", params.limit.toString());
    const query = searchParams.toString();
    return this.request<BackupList>(`/devices/${deviceId}/backups${query ? `?${query}` : ""}`);
  }

  async getBackup(backupId: number): Promise<BackupDetail> {
    return this.request<BackupDetail>(`/backups/${backupId}`);
  }

  async deleteBackup(backupId: number): Promise<void> {
    return this.request<void>(`/backups/${backupId}`, {
      method: "DELETE",
    });
  }

  async pushBackupToGitHub(backupId: number): Promise<GitHubPushResponse> {
    return this.request<GitHubPushResponse>(`/backups/${backupId}/push-github`, {
      method: "POST",
    });
  }

  // Download backup using fetch with Authorization header (more secure than URL token)
  async downloadBackup(backupId: number): Promise<void> {
    const token = this.getToken();
    const response = await fetch(`${API_BASE_URL}/backups/${backupId}/download`, {
      headers: {
        Authorization: token ? `Bearer ${token}` : "",
      },
    });

    if (!response.ok) {
      throw new Error("Failed to download backup");
    }

    // Get filename from Content-Disposition header
    const disposition = response.headers.get("Content-Disposition");
    let filename = `backup-${backupId}.rsc`;
    if (disposition) {
      const match = disposition.match(/filename="?([^"]+)"?/);
      if (match) {
        filename = match[1];
      }
    }

    // Create blob and trigger download
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  }

  // Deprecated: Use downloadBackup() instead - this exposes token in URL
  getBackupDownloadUrl(backupId: number): string {
    console.warn("getBackupDownloadUrl is deprecated - token in URL is a security risk. Use downloadBackup() instead.");
    const token = this.getToken();
    return `${API_BASE_URL}/backups/${backupId}/download?token=${token || ""}`;
  }

  // Firmware
  async getLatestFirmware(): Promise<FirmwareVersionsResponse> {
    return this.request<FirmwareVersionsResponse>("/firmware");
  }

  async checkFirmwareUpdate(currentVersion: string): Promise<FirmwareCheckResponse> {
    return this.request<FirmwareCheckResponse>("/firmware/check", {
      method: "POST",
      body: JSON.stringify({ current_version: currentVersion }),
    });
  }

  // Credential Sets
  async getCredentialSets(type?: "api" | "ssh"): Promise<CredentialSetListResponse> {
    const params = type ? `?credential_type=${type}` : "";
    return this.request<CredentialSetListResponse>(`/credentials${params}`);
  }

  async createCredentialSet(data: CredentialSetCreate): Promise<CredentialSet> {
    return this.request<CredentialSet>("/credentials", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async deleteCredentialSet(id: number): Promise<void> {
    return this.request<void>(`/credentials/${id}`, {
      method: "DELETE",
    });
  }

  // Sites
  async getSites(): Promise<SiteListResponse> {
    return this.request<SiteListResponse>("/sites");
  }

  // One site at a glance: devices, DHCP prefixes and leases, the router's uplink
  async getSiteOverview(id: number): Promise<SiteOverview> {
    return this.request<SiteOverview>(`/sites/${id}/overview`);
  }

  async getSite(id: number): Promise<Site> {
    return this.request<Site>(`/sites/${id}`);
  }

  async createSite(data: SiteCreate): Promise<Site> {
    return this.request<Site>("/sites", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateSite(id: number, data: SiteUpdate): Promise<Site> {
    return this.request<Site>(`/sites/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  async deleteSite(id: number): Promise<void> {
    return this.request<void>(`/sites/${id}`, {
      method: "DELETE",
    });
  }

  // System Logs
  async getSystemLogs(params?: SystemLogsParams): Promise<SystemLogsResponse> {
    const searchParams = new URLSearchParams();
    if (params?.level) searchParams.set("level", params.level);
    if (params?.category) searchParams.set("category", params.category);
    if (params?.device_id !== undefined) searchParams.set("device_id", params.device_id.toString());
    if (params?.search) searchParams.set("search", params.search);
    if (params?.start_date) searchParams.set("start_date", params.start_date);
    if (params?.end_date) searchParams.set("end_date", params.end_date);
    if (params?.skip !== undefined) searchParams.set("skip", params.skip.toString());
    if (params?.limit !== undefined) searchParams.set("limit", params.limit.toString());
    const query = searchParams.toString();
    return this.request<SystemLogsResponse>(`/settings/logs${query ? `?${query}` : ""}`);
  }

  async clearSystemLogs(): Promise<{ message: string }> {
    return this.request<{ message: string }>("/settings/logs", {
      method: "DELETE",
    });
  }

  async getLogStats(): Promise<LogStats> {
    return this.request<LogStats>("/settings/logs/stats");
  }

  // Staging
  async getStagingSettings(deviceId: number): Promise<StagingSettings> {
    return this.request<StagingSettings>(`/devices/${deviceId}/staging`);
  }

  async updateStagingSettings(deviceId: number, data: StagingSettingsUpdate): Promise<StagingSettings> {
    return this.request<StagingSettings>(`/devices/${deviceId}/staging`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  async getStagedChanges(
    deviceId: number,
    params?: { status_filter?: StagedChangeStatus | "all"; skip?: number; limit?: number }
  ): Promise<StagedChangeList> {
    const searchParams = new URLSearchParams();
    if (params?.status_filter) searchParams.set("status_filter", params.status_filter);
    if (params?.skip !== undefined) searchParams.set("skip", params.skip.toString());
    if (params?.limit !== undefined) searchParams.set("limit", params.limit.toString());
    const query = searchParams.toString();
    return this.request<StagedChangeList>(`/devices/${deviceId}/staging/changes${query ? `?${query}` : ""}`);
  }

  async createStagedChange(deviceId: number, data: StagedChangeCreate): Promise<StagedChange> {
    return this.request<StagedChange>(`/devices/${deviceId}/staging/changes`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async getStagedChange(deviceId: number, changeId: number): Promise<StagedChangeDetail> {
    return this.request<StagedChangeDetail>(`/devices/${deviceId}/staging/changes/${changeId}`);
  }

  async updateStagedChange(deviceId: number, changeId: number, data: StagedChangeUpdate): Promise<StagedChange> {
    return this.request<StagedChange>(`/devices/${deviceId}/staging/changes/${changeId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async deleteStagedChange(deviceId: number, changeId: number): Promise<void> {
    return this.request<void>(`/devices/${deviceId}/staging/changes/${changeId}`, {
      method: "DELETE",
    });
  }

  async approveStagedChanges(deviceId: number, data: BulkApproveRequest): Promise<BulkOperationResult> {
    return this.request<BulkOperationResult>(`/devices/${deviceId}/staging/approve`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async rejectStagedChanges(deviceId: number, data: BulkRejectRequest): Promise<BulkOperationResult> {
    return this.request<BulkOperationResult>(`/devices/${deviceId}/staging/reject`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async executeStagedChanges(deviceId: number, data?: BulkExecuteRequest): Promise<ExecutionResult> {
    return this.request<ExecutionResult>(`/devices/${deviceId}/staging/execute`, {
      method: "POST",
      body: JSON.stringify(data || {}),
    });
  }

  // MAC Vendor Lookup
  async lookupMacVendor(mac: string): Promise<MacVendorResponse> {
    return this.request<MacVendorResponse>(`/mac-vendor/lookup?mac=${encodeURIComponent(mac)}`);
  }

  async lookupMacVendorsBatch(macs: string[]): Promise<MacVendorBatchResponse> {
    return this.request<MacVendorBatchResponse>("/mac-vendor/lookup/batch", {
      method: "POST",
      body: JSON.stringify({ macs }),
    });
  }

  // Permission Sets
  async getAvailableActions(): Promise<AvailableActionsResponse> {
    return this.request<AvailableActionsResponse>("/permission-sets/actions");
  }

  async getPermissionSets(params?: { skip?: number; limit?: number }): Promise<PermissionSetListResponse> {
    const searchParams = new URLSearchParams();
    if (params?.skip) searchParams.set("skip", params.skip.toString());
    if (params?.limit) searchParams.set("limit", params.limit.toString());
    const query = searchParams.toString();
    return this.request<PermissionSetListResponse>(`/permission-sets${query ? `?${query}` : ""}`);
  }

  async getPermissionSet(id: number): Promise<PermissionSet> {
    return this.request<PermissionSet>(`/permission-sets/${id}`);
  }

  async createPermissionSet(data: PermissionSetCreate): Promise<PermissionSet> {
    return this.request<PermissionSet>("/permission-sets", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updatePermissionSet(id: number, data: PermissionSetUpdate): Promise<PermissionSet> {
    return this.request<PermissionSet>(`/permission-sets/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async deletePermissionSet(id: number): Promise<void> {
    return this.request<void>(`/permission-sets/${id}`, {
      method: "DELETE",
    });
  }
}

// Types
export type UserRole = "superuser" | "admin" | "viewer";

export interface PermissionSetBrief {
  id: number;
  uuid: string;
  name: string;
}

export interface User {
  id: number;
  uuid: string;
  username: string;
  email: string | null;
  role: UserRole;
  is_active: boolean;
  permission_set_id: number | null;
  permission_set: PermissionSetBrief | null;
  created_at: string;
  updated_at: string;
}

export interface CurrentUser extends User {
  can_manage_users: boolean;
  can_manage_devices: boolean;
  effective_actions: string[] | null; // null means all actions (superuser/admin default)
}

export interface UserListResponse {
  users: User[];
  total: number;
}

export interface UserCreate {
  username: string;
  email?: string | null;
  password: string;
  role: UserRole;
}

export interface UserUpdate {
  username?: string;
  email?: string | null;
  password?: string;
  role?: UserRole;
  is_active?: boolean;
  permission_set_id?: number | null;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface AgentMetrics {
  serial?: string;
  identity?: string;
  board?: string;
  version?: string;
  architecture?: string;
  uptime?: string;
  cpu_load?: number;
  memory_free?: number;
  memory_total?: number;
  hdd_free?: number;
  hdd_total?: number;
  interfaces?: Array<{
    name: string;
    type: string;
    running: boolean;
    disabled: boolean;
  }>;
  updated_at?: string;
  connection_type?: string;
}

export interface Device {
  id: number;
  uuid: string;
  connection_mode: "direct" | "agent";
  host: string | null;
  api_port: number;
  api_ssl: boolean;
  api_user: string | null;
  ssh_port: number;
  ssh_user: string | null;
  name: string | null;
  location: string | null;
  tags: string[] | null;
  group: string | null;
  site_id: number | null;
  site_name: string | null;
  notes: string | null;
  identity: string | null;
  board: string | null;
  serial: string | null;
  version: string | null;
  architecture: string | null;
  device_role: string | null;           // raw NetBox role name
  netbox_status: string | null;         // NetBox lifecycle status (active | planned | decommissioning | …)
  role: string | null;                  // normalized: router | switch | ap | cpe | other
  role_source: "manual" | "netbox" | "kea" | "inferred" | null;
  mac_address: string | null;           // management MAC (Kea lease) when known
  status: "online" | "offline" | "unknown";
  last_seen: string | null;
  created_at: string;
  updated_at: string;
  terminal_enabled: boolean;
  org_id: string | null;
  agent_metrics: AgentMetrics | null;
  // SNMP fields
  snmp_enabled: boolean;
  snmp_use_custom: boolean;
  snmp_version: string | null;
  snmp_port: number | null;
  snmp_community_set: boolean;
}

export type DeviceSortKey = "name" | "host" | "status" | "last_seen" | "created_at" | "role" | "board" | "version" | "site" | "location";

export interface DeviceList {
  devices: Device[];              // one page
  total: number;                  // across all pages for the current filters
  role_counts: Record<string, number>; // role → count ignoring the role filter ("unassigned" for none)
}

export interface DeviceCreate {
  host: string;
  api_port?: number;
  api_ssl?: boolean;
  api_user?: string;
  api_password?: string;
  ssh_port?: number;
  ssh_user?: string;
  ssh_password?: string;
  name?: string;
  location?: string;
  tags?: string[];
  group?: string;
  site_id?: number;
  notes?: string;
  role?: string;
  api_credential_id?: number;
  ssh_credential_id?: number;
  // SNMP fields
  snmp_enabled?: boolean;
  snmp_use_custom?: boolean;
  snmp_version?: string;
  snmp_port?: number;
  snmp_community?: string;
}

export interface DeviceUpdate {
  host?: string;
  api_port?: number;
  api_ssl?: boolean;
  api_user?: string;
  api_password?: string;
  api_credential_id?: number;
  ssh_port?: number;
  ssh_user?: string;
  ssh_password?: string;
  ssh_credential_id?: number;
  name?: string;
  location?: string;
  tags?: string[];
  group?: string;
  site_id?: number | null;
  notes?: string;
  role?: string | null;   // "" or null clears a manual role and re-enables inference
  // SNMP fields
  snmp_enabled?: boolean;
  snmp_use_custom?: boolean;
  snmp_version?: string;
  snmp_port?: number;
  snmp_community?: string;
}

export interface DeviceTestResult {
  success: boolean;
  message: string;
  identity?: string;
  version?: string;
  board?: string;
}

export interface RouterOSResponse {
  success: boolean;
  data?: Record<string, any>[];
  error?: string;
}

export interface TerminalResponse {
  success: boolean;
  output?: string;
  data?: Record<string, any>[];
  error?: string;
}

export interface ResourceActionRequest {
  resource: string;
  action: "add" | "set" | "remove" | "enable" | "disable";
  id?: string;
  data?: Record<string, any>;
}

export interface ResourceActionResponse {
  success: boolean;
  message?: string;
  data?: Record<string, any>;
  error?: string;
}

export interface DeviceStatusResponse {
  id: number;
  status: "online" | "offline" | "unknown";
  last_seen: string | null;
}

export interface BulkStatusResponse {
  statuses: DeviceStatusResponse[];
}

// Dashboard types
export interface DashboardStats {
  total_devices: number;
  online_count: number;
  offline_count: number;
  unknown_count: number;
  /** NetBox status other than active (planned, decommissioning, …); not counted as online, offline or unknown */
  inactive_count: number;
  online_percentage: number;
  direct_mode_count: number;
  agent_mode_count: number;
  devices_needing_update: number;
  latest_stable_version: string | null;
  latest_lts_version: string | null;
  role: string | null;                  // active filter, null = whole fleet
  role_counts: Record<string, number>;  // fleet-wide composition; key "unassigned" for devices without a role
}

export interface DeviceUpdateInfo {
  id: number;
  name: string | null;
  identity: string | null;
  current_version: string | null;
  latest_version: string | null;
  role: string | null;
}

export interface DashboardResponse {
  stats: DashboardStats;
  outdated_devices: DeviceUpdateInfo[];
}

export interface InterfaceTrafficData {
  name: string;
  rx_bytes: number;
  tx_bytes: number;
  rx_packets: number;
  tx_packets: number;
  timestamp: string;
}

export interface InterfaceTrafficResponse {
  success: boolean;
  data?: InterfaceTrafficData;
  error?: string;
}

// WiFi summary types (GET /devices/{id}/wifi)
export interface WifiSecurity {
  authentication_types: string[];
  passphrase_set: boolean;
  ft: boolean | null;
}

export interface WifiInterface {
  name: string;
  default_name: string | null;
  mac_address: string | null;
  radio_mac: string | null;
  master: boolean;
  master_interface: string | null;
  disabled: boolean;
  inactive: boolean | null;
  comment: string | null;
  ssid: string | null;
  hide_ssid: boolean | null;
  mode: string | null;
  band: string | null;
  width: string | null;
  frequency: string | null;
  security: WifiSecurity;
  client_isolation: boolean | null;
  // Live state from `monitor`; null when unavailable (e.g. agent mode)
  state: string | null;
  channel: string | null;
  tx_power: number | null;
  registered_peers: number | null;
  authorized_peers: number | null;
  noise_floor: number | null;
}

export interface WifiRadio {
  radio_mac: string | null;
  interface: string | null;
  hw_type: string | null;
  bands: string[];
  current_country: string | null;
  tx_chains: string | null;
  rx_chains: string | null;
  max_peers: number | null;
}

export interface WifiClient {
  interface: string | null;
  ssid: string | null;
  mac_address: string | null;
  uptime: string | null;
  signal: number | null;
  tx_rate: string | null;
  rx_rate: string | null;
  band: string | null;
  authorized: boolean | null;
  auth_type: string | null;
  last_activity: string | null;
  bytes: string | null;
  packets: string | null;
  comment: string | null;
  // From the client's Kea lease when one exists (the AP itself does not run DHCP)
  ip_address: string | null;
  hostname: string | null;
  vendor: string | null;
  vendor_class: KeaVendorClass | null;
  circuit_id: string | null;        // option 82 relay port the client was seen on
  lease_id: number | null;
  lease_device_id: number | null;   // the client is itself an adopted rosctl device (a CPE)
  lease_device_name: string | null;
}

export interface WifiUplink {
  interface: string | null;
  status: string | null;
  address: string | null;
  gateway: string | null;
  dhcp_server: string | null;
  expires_after: string | null;
  link_running: boolean | null;
}

export interface WifiSummary {
  success: boolean;
  error: string | null;
  package: "wifi" | "wireless" | "none";
  capsman_enabled: boolean | null;
  monitor_available: boolean;
  radios: WifiRadio[];
  interfaces: WifiInterface[];
  clients: WifiClient[];
  uplink: WifiUplink | null;
  fetched_at: string | null;
}

export interface SystemOperationResponse {
  success: boolean;
  message: string;
}

export interface PackageUpdateResponse {
  success: boolean;
  message: string;
  channel?: string;
  installed_version?: string;
  latest_version?: string;
  update_available?: boolean;
  packages?: Array<{
    name: string;
    version: string;
  }>;
}

// Enrollment types
export interface EnrollmentKey {
  id: number;
  key: string;
  org_id: string;
  description: string | null;
  uses: number;
  max_uses: number | null;
  created_at: string;
  expires_at: string | null;
}

export interface EnrollmentKeyCreate {
  description?: string;
  max_uses?: number;
  org_id?: string;
}

export interface PendingDevice {
  id: number;
  serial: string;
  org_id: string;
  board: string | null;
  version: string | null;
  identity: string | null;
  architecture: string | null;
  first_seen: string;
  last_seen: string;
  // Import-source fields
  source: "agent" | "netbox" | "kea";
  mac_address: string | null;   // Kea: lease MAC
  ip_source: "netbox" | "kea" | null;  // "kea" when the address was resolved from a lease
  netbox_id: number | null;
  netbox_url: string | null;
  ip_address: string | null;
  platform: string | null;
  netbox_site_name: string | null;
  netbox_location: string | null;
  device_role: string | null;
}

export interface PendingDeviceList {
  devices: PendingDevice[];
  total: number;
}

export interface AdoptDeviceRequest {
  name?: string;
}

export interface AdoptedDevice {
  id: number;
  uuid: string;
  serial: string | null;
  identity: string | null;
  board: string | null;
  version: string | null;
  connection_mode: string;
  status: string;
  org_id: string;
}

export interface BulkActionResult {
  serial: string;
  success: boolean;
  device_id: number | null;
  name: string | null;
  error: string | null;
}

export interface BulkActionResponse {
  succeeded: number;
  failed: number;
  results: BulkActionResult[];
}

// Settings types
export interface PublicSettings {
  mqtt_public_host: string;
  mqtt_public_port: string;
  container_agent_enabled: boolean;
  mqtt_agent_enabled: boolean;
}

export interface Settings {
  /** Agent connection methods; false closes the method completely on the server */
  container_agent_enabled: boolean;
  mqtt_agent_enabled: boolean;
  mqtt_public_host: string;
  mqtt_public_port: string;
  github_enabled: boolean;
  github_repo: string;
  github_token_set: boolean;
  // SNMP Health Check settings
  snmp_enabled: boolean;
  snmp_version: string;
  snmp_community_set: boolean;
  snmp_port: string;
  health_check_interval: string;
  agent_timeout_threshold: string;
  /** Devices on a RouterOS release older than this are flagged as needing an update ("7.20") */
  firmware_min_version: string;
  // Ping cadence per device role, seconds (minimum 30)
  health_ping_interval_router: string;
  health_ping_interval_switch: string;
  health_ping_interval_ap: string;
  health_ping_interval_cpe: string;
  health_ping_interval_oob: string;
  health_ping_interval_other: string;
  // NetBox settings
  justcall_enabled: boolean;
  justcall_api_key_set: boolean;
  justcall_api_secret_set: boolean;
  justcall_sync_interval: string;
  vikunja_enabled: boolean;
  vikunja_url: string;
  vikunja_api_token_set: boolean;
  vikunja_project_id: string;
  netbox_enabled: boolean;
  netbox_role_map: string;   // JSON object: NetBox role name → router|switch|ap|cpe|other
  netbox_url: string;
  netbox_token_set: boolean;
  netbox_status_filter: string;
  netbox_platform_filter: string;
  netbox_sync_interval: string;
  netbox_default_api_credential_id: string;
  netbox_default_ssh_credential_id: string;
  netbox_default_snmp_enabled: boolean;
  netbox_default_terminal_enabled: boolean;
  // Kea DHCP settings
  kea_enabled: boolean;
  kea_url: string;
  kea_username: string;
  kea_password_set: boolean;
  kea_sync_interval: string;
  kea_subnet_filter: string;
  kea_match_netbox: boolean;
  kea_netbox_role: string;
  kea_netbox_prefix_role: string;
  kea_ap_hostname_pattern: string;
  kea_cpe_hostname_pattern: string;
  kea_default_api_credential_id: string;
  kea_default_ssh_credential_id: string;
  kea_default_site_id: string;
  kea_default_snmp_enabled: boolean;
  kea_default_terminal_enabled: boolean;
  // Available menus
  visible_menus: string[];
}

export interface SettingsUpdate {
  container_agent_enabled?: boolean;
  mqtt_agent_enabled?: boolean;
  mqtt_public_host?: string;
  mqtt_public_port?: string;
  github_enabled?: boolean;
  github_token?: string;
  github_repo?: string;
  // SNMP Health Check settings
  snmp_enabled?: boolean;
  snmp_version?: string;
  snmp_community?: string;
  snmp_port?: string;
  health_check_interval?: string;
  agent_timeout_threshold?: string;
  firmware_min_version?: string;
  health_ping_interval_router?: string;
  health_ping_interval_switch?: string;
  health_ping_interval_ap?: string;
  health_ping_interval_cpe?: string;
  health_ping_interval_oob?: string;
  health_ping_interval_other?: string;
  // NetBox settings
  justcall_enabled?: boolean;
  justcall_api_key?: string;
  justcall_api_secret?: string;
  justcall_sync_interval?: string;
  vikunja_enabled?: boolean;
  vikunja_url?: string;
  vikunja_api_token?: string;
  vikunja_project_id?: string;
  netbox_enabled?: boolean;
  netbox_role_map?: string;
  netbox_url?: string;
  netbox_token?: string;
  netbox_status_filter?: string;
  netbox_platform_filter?: string;
  netbox_sync_interval?: string;
  netbox_default_api_credential_id?: string;
  netbox_default_ssh_credential_id?: string;
  netbox_default_snmp_enabled?: boolean;
  netbox_default_terminal_enabled?: boolean;
  // Kea DHCP settings
  kea_enabled?: boolean;
  kea_url?: string;
  kea_username?: string;
  kea_password?: string;   // only send when changing; "" clears
  kea_sync_interval?: string;
  kea_subnet_filter?: string;
  kea_match_netbox?: boolean;
  kea_netbox_role?: string;
  kea_netbox_prefix_role?: string;
  kea_ap_hostname_pattern?: string;
  kea_cpe_hostname_pattern?: string;
  kea_default_api_credential_id?: string;
  kea_default_ssh_credential_id?: string;
  kea_default_site_id?: string;
  kea_default_snmp_enabled?: boolean;
  kea_default_terminal_enabled?: boolean;
  // Available menus
  visible_menus?: string[];
}

export interface GitHubTestResponse {
  success: boolean;
  message: string;
}

export interface NetBoxTestResponse {
  success: boolean;
  message: string;
  version: string | null;
}

export interface NetBoxFetchResponse {
  success: boolean;
  message: string;
  created: number;
  updated: number;
  unchanged: number;
  total: number;
}

// Kea DHCP integration shares the NetBox response shapes
export type KeaTestResponse = NetBoxTestResponse;
export type KeaFetchResponse = NetBoxFetchResponse;

export interface NetBoxDeviceRole {
  id: number;
  name: string;
  slug: string;
  device_count: number | null;
}

export interface NetBoxRolesResponse {
  success: boolean;
  message: string;
  roles: NetBoxDeviceRole[];
}

// Kea DHCP Leases page (GET /kea/prefixes)
export interface KeaPrefix {
  id: number;
  netbox_prefix_id: number;
  prefix: string;
  site_name: string | null;
  site_id: number | null;
  role_slug: string | null;
  status: string | null;
  description: string | null;
  vlan: string | null;        // e.g. "000007.055.vlanCX (1055)" — carries the facility code
  is_container: boolean;      // parent prefix; excluded from totals
  total_addresses: number;    // usable hosts in the prefix
  kea_subnet_id: number | null;      // matching Kea subnet (by CIDR); null = not on DHCP
  pool_size: number | null;          // addresses in the Kea subnet's pools — the real ceiling
  assigned_addresses: number | null; // Kea's own counter, cross-check against active_leases
  declined_addresses: number | null;
  active_leases: number;
  mikrotik_leases: number;
  utilization: number;        // percent of the pool (prefix size when Kea has no subnet)
  prefix_utilization: number; // percent of the prefix's usable addresses
  last_synced_at: string | null;
}

export interface KeaPrefixSummary {
  prefixes: number;
  sites: number;
  sites_with_leases: number;
  total_addresses: number;
  pool_addresses: number;     // what Kea can actually hand out
  active_leases: number;
  mikrotik_leases: number;
  utilization: number;        // active ÷ pool_addresses
  unpooled_leases: number;    // leases inside a parent prefix that no leaf pool covers
  prefixes_without_subnet: number;
  last_synced_at: string | null;
}

export interface KeaSyncStatus {
  enabled: boolean;
  interval_minutes: number;
  last_success_at: string | null;
  last_failure_at: string | null;
  last_error: string | null;   // set while the latest attempt failed; cleared on success
  stale: boolean;              // no successful sync within 2 × interval
}

export interface KeaPrefixesResponse {
  summary: KeaPrefixSummary;
  sync: KeaSyncStatus;
  prefixes: KeaPrefix[];
}

export type KeaVendorClass = "mikrotik" | "known" | "randomized" | "unknown";
export type KeaHistoryRange = "24h" | "7d" | "30d" | "90d";

export interface KeaVendorCount {
  vendor: string | null;
  vendor_class: KeaVendorClass;
  count: number;
}

export interface KeaVendorBreakdown {
  total: number;
  classes: Partial<Record<KeaVendorClass, number>>;
  vendors: KeaVendorCount[];   // top vendors + "Other"
}

export interface KeaLeaseChurn {
  new_24h: number;
  gone_24h: number;
  new_7d: number;
  gone_7d: number;
}

export interface KeaHistoryPoint {
  t: string;
  active: number;
  mikrotik: number;
  assigned: number | null;
  pool_size: number | null;
}

export interface KeaHistoryResponse {
  range: KeaHistoryRange;
  bucket_seconds: number;
  since: string;
  first_sample_at: string | null;  // when collection started; null = no samples yet
  points: KeaHistoryPoint[];
}

export interface KeaLease {
  id: number;
  mac: string;
  ip_address: string;
  hostname: string | null;
  vendor: string | null;
  vendor_class: KeaVendorClass;
  circuit_id: string | null;    // option 82: relay port, e.g. "sfp-sfpplus2:50" (port:vlan)
  remote_id: string | null;     // option 82: the relay (switch MAC)
  relay_info: string | null;    // raw option 82 sub-options hex
  relay_label?: string | null;  // name an operator gave the relay
  kea_subnet_id: number | null;
  prefix_id: number | null;
  prefix: string | null;
  site_name: string | null;
  state: number;
  cltt: string | null;
  expires_at: string | null;
  first_seen: string;
  last_seen: string;
  active: boolean;
  device_id: number | null;     // adopted rosctl device with this MAC
  device_name: string | null;
  pending_serial: string | null; // waiting on the enrollment page
  misplaced_reason: KeaMisplacedReason | null; // infrastructure sitting in a customer pool
  // Access point the client was last seen on (WiFi collector)
  ap_device_id: number | null;
  ap_device_name: string | null;
  ap_interface: string | null;
  ap_ssid: string | null;
  ap_signal: number | null;
  ap_seen_at: string | null;
}

export interface WifiHistoryPoint {
  t: string;
  clients: number;
  authorized: number;
  clients_2g: number | null;
  clients_5g: number | null;
  clients_6g: number | null;
  /** Mean client signal in the bucket (dBm); null for samples taken before it was collected */
  signal_avg: number | null;
  /** Most clients below -75 dBm seen in the bucket */
  clients_weak: number | null;
}

export interface BusiestAp {
  device_id: number;
  name: string;
  /** Most clients connected at once in the window */
  peak_clients: number;
  peak_at: string;
}

export interface WifiFleetStats {
  ap_count: number;
  aps_reporting: number;
  connected_now: number;
  /** Distinct client devices seen on an AP in the last 24 hours / 7 days */
  unique_24h: number;
  unique_7d: number;
  busiest_24h: BusiestAp | null;
  busiest_7d: BusiestAp | null;
  collecting_since: string | null;
}

// Router Simple view
export interface RouterUplink {
  gateway: string | null;
  interface: string | null;
  distance: number | null;
  /** The route carrying traffic now */
  active: boolean;
  source: string | null;
  comment: string | null;
  address: string | null;
  /** When the interface is a bridge: the member port carrying the uplink */
  physical_port: string | null;
  link_running: boolean | null;
  link_rate: string | null;
  neighbor: string | null;
  neighbor_device_id: number | null;
  rx_bps: number | null;
  tx_bps: number | null;
}

export interface RouterInterface {
  name: string;
  type: string | null;
  comment: string | null;
  running: boolean;
  rate: string | null;
  rx_bps: number | null;
  tx_bps: number | null;
  link_downs: number | null;
  address: string | null;
  neighbor: string | null;
  neighbor_device_id: number | null;
  sfp_part: string | null;
  sfp_rx_power_dbm: number | null;
  sfp_tx_power_dbm: number | null;
}

export interface OspfNeighbor {
  address: string | null;
  router_id: string | null;
  state: string | null;
  adjacency: string | null;
  adjacency_seconds: number | null;
  state_changes: number | null;
  device_id: number | null;
  device_name: string | null;
}

export interface OspfSummary {
  instances: string[];
  router_id: string | null;
  neighbors_total: number;
  neighbors_full: number;
  not_full: OspfNeighbor[];
  /** Fully adjacent, but (re)established within the last hour */
  recently_changed: OspfNeighbor[];
}

export interface BgpSession {
  name: string | null;
  remote_address: string | null;
  remote_as: string | null;
  established: boolean;
  uptime: string | null;
  prefixes: number | null;
}

export interface DhcpServerInfo {
  name: string;
  interface: string | null;
  disabled: boolean;
  pool: string | null;
  pool_used: number | null;
  pool_total: number | null;
  lease_time: string | null;
}

export interface DhcpRelayInfo {
  name: string;
  interface: string | null;
  servers: string[];
  disabled: boolean;
}

export interface NetwatchProbe {
  host: string;
  comment: string | null;
  status: string | null;
  since: string | null;
  disabled: boolean;
}

export interface RouterSummary {
  success: boolean;
  error: string | null;
  fetched_at: string | null;
  model: string | null;
  /** IPv4 default routes: the active one first, then standbys by distance */
  uplinks: RouterUplink[];
  /** Running interfaces, busiest first */
  interfaces: RouterInterface[];
  route_count: number | null;
  ospf: OspfSummary | null;
  bgp: BgpSession[];
  dhcp_servers: DhcpServerInfo[];
  dhcp_relays: DhcpRelayInfo[];
  connections: number | null;
  connections_max: number | null;
  netwatch: NetwatchProbe[];
  management_vpn: string | null;
  management_vpn_ok: boolean | null;
  health: { temperature_c: number | null; fans: Record<string, number>; states: Record<string, string> };
}

// Switch Simple view
export interface PortPoe {
  mode: string | null;
  /** powered-on | waiting-for-load | short-circuit | overload | … */
  status: string | null;
  watts: number | null;
  voltage: number | null;
  current_ma: number | null;
}

export interface PortSfp {
  present: boolean;
  vendor: string | null;
  part_number: string | null;
  serial: string | null;
  wavelength_nm: number | null;
  temperature_c: number | null;
  tx_power_dbm: number | null;
  rx_power_dbm: number | null;
  rx_loss: boolean | null;
  tx_fault: boolean | null;
}

export interface PortNeighbor {
  identity: string | null;
  board: string | null;
  version: string | null;
  mac_address: string | null;
  address: string | null;
  remote_port: string | null;
  discovered_by: string | null;
  device_id: number | null;
  device_name: string | null;
}

export interface PortHost {
  mac_address: string;
  vendor: string | null;
  hostname: string | null;
  ip_address: string | null;
  lease_id: number | null;
  device_id: number | null;
  device_name: string | null;
  device_role: string | null;
}

export interface SwitchPort {
  name: string;
  default_name: string | null;
  /** rj45 | sfp | sfp+ | sfp28 | qsfp | combo | other */
  kind: string;
  number: number | null;
  /** QSFP cage: the per-lane interfaces merged into this port */
  lanes: string[];
  comment: string | null;
  disabled: boolean;
  running: boolean;
  status: string | null;
  rate: string | null;
  rate_mbps: number | null;
  max_rate_mbps: number | null;
  full_duplex: boolean | null;
  link_downs: number | null;
  last_link_up: string | null;
  last_link_down: string | null;
  rx_bytes: number;
  tx_bytes: number;
  rx_errors: number;
  tx_errors: number;
  pvid: number | null;
  mode: string | null;
  tagged_vlans: number[];
  stp_role: string | null;
  is_uplink: boolean;
  poe: PortPoe | null;
  sfp: PortSfp | null;
  neighbor: PortNeighbor | null;
  /** All MACs learned on the port; `hosts` holds only the first few */
  hosts_count: number;
  hosts: PortHost[];
  issues: string[];
}

export interface SwitchSummary {
  success: boolean;
  error: string | null;
  fetched_at: string | null;
  model: string | null;
  ports: SwitchPort[];
  ports_up: number;
  ports_total: number;
  hosts_total: number;
  has_poe: boolean;
  poe_watts: number | null;
  poe_ports_powered: number;
  uplinks: string[];
  health: { temperature_c: number | null; psu_voltages: Record<string, number>; fans: Record<string, number> };
}

// Out-of-band (LTE) device summary
export interface LteModem {
  name: string;
  running: boolean;
  disabled: boolean;
  comment: string | null;
  /** False when the modem did not answer `monitor`; the live fields below are then null */
  monitor_available: boolean;
  status: string | null;
  registration_status: string | null;
  operator: string | null;
  access_technology: string | null;
  primary_band: string | null;
  ca_band: string | null;
  session_uptime: string | null;
  rssi: number | null;
  rsrp: number | null;
  rsrq: number | null;
  sinr: number | null;
  cqi: number | null;
  cell_id: string | null;
  enb_id: string | null;
  phy_cellid: string | null;
  lac: string | null;
  manufacturer: string | null;
  model: string | null;
  revision: string | null;
  imei: string | null;
  iccid: string | null;
  apn: string | null;
  ip_address: string | null;
  rx_bytes: number;
  tx_bytes: number;
}

export interface WireguardPeer {
  name: string | null;
  interface: string | null;
  endpoint: string | null;
  allowed_address: string | null;
  disabled: boolean;
  last_handshake: string | null;
  /** Seconds since the last handshake; null = never */
  last_handshake_seconds: number | null;
  rx_bytes: number;
  tx_bytes: number;
}

export interface WireguardTunnel {
  name: string;
  running: boolean;
  disabled: boolean;
  listen_port: number | null;
  ip_address: string | null;
  rx_bytes: number;
  tx_bytes: number;
  peers: WireguardPeer[];
}

export interface DefaultRoute {
  gateway: string | null;
  interface: string | null;
  distance: number | null;
  via_lte: boolean;
}

export interface OobUsageDay {
  day: string;
  rx_bytes: number;
  tx_bytes: number;
}

export interface OobInterfaceUsage {
  interface: string;
  kind: "lte" | "wireguard" | string;
  rx_bytes: number;
  tx_bytes: number;
  total_bytes: number;
  days: OobUsageDay[];
}

export interface OobMonthUsage {
  /** UTC calendar month, "2026-11" */
  month: string;
  interfaces: OobInterfaceUsage[];
  lte_total_bytes: number;
  projected_lte_bytes: number | null;
  collecting_since: string | null;
  last_sample_at: string | null;
  includes_live: boolean;
}

export interface OobSummary {
  /** False when the device could not be read; `usage` is still filled from stored samples */
  success: boolean;
  error: string | null;
  fetched_at: string | null;
  modems: LteModem[];
  tunnels: WireguardTunnel[];
  default_routes: DefaultRoute[];
  romon_enabled: boolean | null;
  usage: OobMonthUsage;
}

export interface UplinkTrafficPoint {
  t: string;
  rx_bps: number;        // bucket average; rx on the uplink = download
  tx_bps: number;
  rx_peak_bps: number;   // highest single sample in the bucket
  tx_peak_bps: number;
}

export interface UplinkTrafficResponse {
  range: "24h" | "7d" | "30d";
  bucket_seconds: number;
  since: string;
  first_sample_at: string | null;  // when collection started; null = no samples yet
  interface: string | null;        // the uplink at the latest sample
  points: UplinkTrafficPoint[];
  rx_bytes: number;                // carried within the range
  tx_bytes: number;
  rx_peak_bps: number | null;
  tx_peak_bps: number | null;
}

export interface WifiHistoryResponse {
  range: KeaHistoryRange;
  bucket_seconds: number;
  since: string;
  first_sample_at: string | null;
  points: WifiHistoryPoint[];
}

export type KeaMisplacedReason = "adopted_device" | "netbox_device" | "ap_hostname";

export interface KeaCapacityAlert {
  prefix_id: number;
  prefix: string;
  site_name: string | null;
  utilization: number;
  active_leases: number;
  capacity: number;
  level: "warning" | "critical";
}

export interface KeaMisplacedLease {
  lease_id: number;
  mac: string;
  ip_address: string;
  hostname: string | null;
  prefix_id: number;
  prefix: string;
  site_name: string | null;
  reason: KeaMisplacedReason;
  device_id: number | null;
}

export interface KeaAlertsResponse {
  warn_pct: number;
  critical_pct: number;
  capacity: KeaCapacityAlert[];
  misplaced: KeaMisplacedLease[];
}

export interface KeaRelayPort {
  circuit_id: string | null;  // option 82 port:vlan; null = relay sent no circuit-id
  leases: number;
  mikrotik: number;
  randomized: number;
  prefixes: string[];
  sites: string[];
}

export interface KeaRelay {
  remote_id: string;          // relay identity as sent (switch MAC, or an interface name)
  label: string | null;       // name an operator gave it
  device_id: number | null;   // rosctl device whose interface MACs include the remote-id
  device_name: string | null;
  device_role: string | null;
  leases: number;
  ports: KeaRelayPort[];
  sites: string[];
  last_seen: string | null;
}

export interface KeaRelaysResponse {
  relays: KeaRelay[];
  leases_with_option82: number;
  leases_without_option82: number;
}

export interface KeaDeviceDhcpClients {
  device_id: number;
  remote_ids: string[];
  total: number;
  ports: KeaRelayPort[];
  leases: KeaLease[];
}

export interface KeaLeaseAdoptResponse {
  device_id: number;
  name: string | null;
  host: string | null;
  role: string | null;
}

export interface KeaLeaseList {
  total: number;
  active: number;
  leases: KeaLease[];
}

export interface KeaLeaseQuery {
  skip?: number;
  limit?: number;
  search?: string;
  vendor_class?: KeaVendorClass;
  include_inactive?: boolean;
  ap_device_id?: number;
  sort?: KeaLeaseSort;      // omitted: active first, then most recently seen
  order?: "asc" | "desc";
}

export type KeaLeaseSort = "mac" | "ip" | "hostname" | "vendor" | "relay" | "prefix" | "first_seen" | "last_seen";

export interface KeaPrefixDetail {
  prefix: KeaPrefix;
  vendors: KeaVendorBreakdown;
  churn: KeaLeaseChurn;
  history_since: string | null;
}

export interface KeaSiteDetail {
  site_name: string;
  site_id: number | null;
  summary: KeaPrefixSummary;
  prefixes: KeaPrefix[];
  vendors: KeaVendorBreakdown;
  churn: KeaLeaseChurn;
  history_since: string | null;
}

// Backup types
export interface Backup {
  id: number;
  device_id: number;
  version: string;
  size_bytes: number;
  created_at: string;
  git_pushed: boolean;
  git_commit_sha: string | null;
}

export interface BackupDetail extends Backup {
  config: string;
}

export interface BackupList {
  backups: Backup[];
  total: number;
}

export interface GitHubPushResponse {
  success: boolean;
  commit_sha: string | null;
  commit_url: string | null;
  message: string;
}

// Firmware types
export interface FirmwareVersion {
  version: string;
  release_date: string;
  channel: string;
  link: string;
}

export interface FirmwareVersionsResponse {
  stable: FirmwareVersion | null;
  long_term: FirmwareVersion | null;
  cached_at: string | null;
}

export interface FirmwareCheckResponse {
  update_available: boolean;
  current_version: string;
  latest_version: string | null;
  channel: string | null;
  link: string | null;
}

// Credential Set types
export interface CredentialSet {
  id: number;
  name: string;
  username: string;
  credential_type: "api" | "ssh";
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface CredentialSetCreate {
  name: string;
  username: string;
  password: string;
  credential_type?: "api" | "ssh";
  description?: string;
}

export interface CredentialSetListResponse {
  credentials: CredentialSet[];
  total: number;
}

// Site types
export interface Site {
  id: number;
  name: string;
  description: string | null;
  location: string | null;
  device_count: number;
  online_count: number;               // of the devices in service
  offline_count: number;
  router_device_id: number | null;    // the site's router, if it has one
  router_device_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface SiteCreate {
  name: string;
  description?: string;
  location?: string;
}

export interface SiteUpdate {
  name?: string;
  description?: string;
  location?: string;
}

export interface SiteListResponse {
  sites: Site[];
  total: number;
}

// System Log types
export type LogLevel = "debug" | "info" | "warning" | "error" | "critical";
export type LogCategory = "health_check" | "connection" | "command" | "agent" | "auth" | "device" | "backup" | "enrollment" | "settings" | "user" | "staging" | "netbox" | "kea" | "romon";

export interface SystemLog {
  id: number;
  level: LogLevel;
  category: string;
  message: string;
  details: Record<string, any> | null;
  device_id: number | null;
  user_id: number | null;
  created_at: string;
}

export interface SystemLogsResponse {
  logs: SystemLog[];
  total: number;
}

export interface SystemLogsParams {
  level?: LogLevel;
  category?: LogCategory;
  device_id?: number;
  search?: string;
  start_date?: string;
  end_date?: string;
  skip?: number;
  limit?: number;
}

export interface LogStats {
  total: number;
  by_level: Record<string, number>;
  by_category: Record<string, number>;
  oldest_log: string | null;
  newest_log: string | null;
}

// Staging types
export type StagedChangeStatus = "pending" | "approved" | "rejected" | "executed" | "failed";
export type StagedChangeAction = "add" | "set" | "remove" | "enable" | "disable";

export interface StagingSettings {
  staging_enabled: boolean;
  staging_require_different_approver: boolean;
  pending_count: number;
}

export interface StagingSettingsUpdate {
  staging_enabled?: boolean;
  staging_require_different_approver?: boolean;
}

export interface StagedChangeUserInfo {
  id: number;
  username: string;
}

export interface StagedChange {
  id: number;
  uuid: string;
  device_id: number;
  resource: string;
  action: StagedChangeAction;
  resource_item_id: string | null;
  data: Record<string, any> | null;
  original_state: Record<string, any> | null;
  status: StagedChangeStatus;
  priority: number;
  reviewed_at: string | null;
  review_comment: string | null;
  executed_at: string | null;
  execution_result: Record<string, any> | null;
  description: string | null;
  created_at: string;
  updated_at: string;
  created_by: StagedChangeUserInfo | null;
  reviewed_by: StagedChangeUserInfo | null;
}

export interface StagedChangeList {
  changes: StagedChange[];
  total: number;
  pending_count: number;
  approved_count: number;
}

export interface StagedChangeDetail extends StagedChange {
  current_state: Record<string, any> | null;
  has_conflict: boolean;
}

export interface StagedChangeCreate {
  resource: string;
  action: StagedChangeAction;
  resource_item_id?: string;
  data?: Record<string, any>;
  original_state?: Record<string, any>;
  description?: string;
  priority?: number;
}

export interface StagedChangeUpdate {
  data?: Record<string, any>;
  description?: string;
  priority?: number;
}

export interface BulkApproveRequest {
  change_ids: number[];
  comment?: string;
}

export interface BulkRejectRequest {
  change_ids: number[];
  comment?: string;
}

export interface BulkExecuteRequest {
  change_ids?: number[];
  skip_conflicts?: boolean;
}

export interface BulkOperationResult {
  success: boolean;
  processed: number;
  failed: number;
  errors?: Array<{ id: number; error: string }>;
}

export interface ExecutionResult {
  success: boolean;
  executed: number;
  failed: number;
  skipped: number;
  results: Array<{
    id: number;
    uuid: string;
    resource: string;
    action: string;
    success: boolean;
    error?: string;
    result?: Record<string, any>;
  }>;
}

// RoMON types
export interface RomonPeer {
  id: number;
  device_id: number;
  address: string;
  cost: number | null;
  hops: number | null;
  path: string | null;
  l2mtu: number | null;
  identity: string | null;
  version: string | null;
  board: string | null;
  uptime: string | null;
  is_active: boolean;
  linked_device_id: number | null;
  linked_device_name: string | null;
  discovered_at: string;
}

export interface RomonPeerListResponse {
  peers: RomonPeer[];
  total: number;
  discovered_at: string | null;
}

// MAC Vendor types
export interface MacVendorResponse {
  mac: string;
  vendor: string | null;
  oui: string;
}

export interface MacVendorBatchResponse {
  results: Record<string, string | null>;
}

// Permission Set types
export interface PermissionSet {
  id: number;
  uuid: string;
  name: string;
  description: string | null;
  actions: string[];
  created_at: string;
  updated_at: string;
}

export interface PermissionSetCreate {
  name: string;
  description?: string | null;
  actions: string[];
}

export interface PermissionSetUpdate {
  name?: string;
  description?: string | null;
  actions?: string[];
}

export interface PermissionSetListResponse {
  permission_sets: PermissionSet[];
  total: number;
}

export interface AvailableActionsResponse {
  actions: Record<string, string>; // action: description
  categories: Record<string, string[]>; // category: [actions]
}

// Singleton instance
export const api = new ApiClient();

// Re-export apiCache for direct access if needed
export { apiCache } from "./api-cache";

export interface BusiestUplink {
  device_id: number;
  name: string;
  bytes: number;                // carried on its uplink, both directions, within the window
}

export interface UplinkFleetStats {
  kind: "router" | "switch" | null;   // what the scope is made of; null = no routers or switches
  device_count: number;
  reporting: number;            // with a measured sample in the last 20 minutes
  rx_bps_now: number;           // sum of the uplinks; rx = download
  tx_bps_now: number;
  rx_peak_24h: number | null;   // highest sum of the uplinks in one collection interval
  tx_peak_24h: number | null;
  rx_peak_7d: number | null;
  tx_peak_7d: number | null;
  busiest_24h: BusiestUplink | null;
  busiest_7d: BusiestUplink | null;
  clients: number;              // switches: leases relayed through them; routers: leases at their sites
  client_ports: number | null;  // switches only
  client_sites: number | null;  // routers only
  collecting_since: string | null;
}

export interface GlobalSearchResponse {
  query: string;
  devices: {
    id: number; name: string; host: string | null; status: string; role: string | null;
    board: string | null; site_name: string | null;
    matched_mac: string | null;   // set when the query matched one of the device's MAC addresses
  }[];
  sites: { id: number; name: string; location: string | null; device_count: number }[];
  leases: {
    id: number; mac: string; ip_address: string; hostname: string | null; vendor: string | null;
    circuit_id: string | null; remote_id: string | null; prefix_id: number | null; prefix: string | null;
    site_name: string | null; device_id: number | null;
  }[];
  lease_total: number;            // active leases matching; `leases` is the first few
  prefixes: { id: number; prefix: string; site_name: string | null; vlan: string | null; active_leases: number }[];
  units: { id: number; name: string; unit: string; site_name: string; contact_name: string | null; contact_phone: string | null }[];
  callers: { number: string; display: string | null; calls: number; last_call_at: string }[];
  tickets: { id: number; identifier: string; title: string; done: boolean; unit: string | null; contact_name: string | null }[];
}

export interface CallUnit {
  id: number;
  unit: string;
  name: string;
  site_id: number;
  site_name: string;
  reason?: "note" | "number" | null;       // on a candidate: why it is offered
}

export interface Call {
  id: number;
  direction: "incoming" | "outgoing";
  call_type: string;                       // answered, missed, voicemail, abandoned, ...
  contact_number: string | null;           // digits only
  contact_number_display: string | null;
  contact_name: string | null;             // the name saved in JustCall, if any
  line_name: string | null;
  agent_name: string | null;
  started_at: string;
  duration_seconds: number;
  talk_seconds: number;
  disposition: string | null;
  notes: string | null;
  recording_url: string | null;
  voicemail_text: string | null;
  summary: string | null;
  transcript: string | null;
  sentiment: string | null;
  unit: CallUnit | null;
  match_source: "auto" | "manual" | "cleared" | null;   // cleared: a person took the unit off
  ignored: boolean;
  candidates: CallUnit[];                  // for a call without a unit: units its number is recorded at
  noted_account: string | null;            // the account its notes name that rosctl has no unit for
  ticket: { id: number; identifier: string; title: string; done: boolean } | null;   // the ticket this call is about
  open_ticket?: { id: number; identifier: string; title: string; done: boolean } | null;   // with no ticket: the latest open one for its unit or number
}

export interface TicketUser {
  id: number;
  username: string;
}

export interface Ticket {
  id: number;
  identifier: string;                      // Vikunja's number for it, "TKT-12"
  title: string;
  done: boolean;
  priority: 1 | 2 | 3 | 4;                 // low, normal, high, urgent
  priority_label: string;
  unit: CallUnit | null;
  contact_number: string | null;
  contact_number_display: string | null;
  contact_name: string | null;
  assignee: TicketUser | null;
  created_by: string | null;
  opened_at: string;
  updated_at: string;
  closed_at: string | null;
  calls: number;                           // calls linked to it
}

export interface TicketComment {
  id: number;
  author: string;
  text: string;
  created_at: string | null;
}

export interface TicketDetail extends Ticket {
  details: string;
  comments: TicketComment[];
  linked_calls: Call[];
  vikunja_url: string | null;              // the same ticket in Vikunja's own pages
}

export interface TicketList {
  tickets: Ticket[];
  total: number;                           // matching the filters
  open: number;
  mine: number;                            // open and assigned to you
  unassigned: number;                      // open with nobody on it
  enabled: boolean;                        // false until Vikunja is set up in Settings
  last_sync: string | null;
  sync_error: string | null;
}

export interface TicketQuery {
  state?: "open" | "closed" | "all";
  assignee?: string;                       // "me", "none" or a user id
  unit_id?: number;
  search?: string;
  skip?: number;
  limit?: number;
}

export interface TicketInput {
  title?: string;
  details?: string | null;
  priority?: number;
  unit_id?: number | null;
  assignee_id?: number | null;
  contact_number?: string | null;
  contact_name?: string | null;
}

export interface Caller {
  contact_number: string;
  contact_number_display: string | null;
  contact_name: string | null;
  calls: number;
  incoming: number;
  last_call_at: string;
  last_call_id: number;                    // assign or set aside through this call; the number's other calls follow
  last_note: string | null;
  candidates: CallUnit[];
  noted_account: string | null;
}

export interface Callback {
  contact_number: string;
  contact_number_display: string | null;
  contact_name: string | null;
  missed: number;                          // incoming calls that did not connect since the last conversation
  last_missed_at: string;
  last_call_id: number;
  kind: string;                            // voicemail, abandoned, missed
  line_name: string | null;
  voicemail_text: string | null;
  attempts: number;                        // outgoing calls since then that did not connect
  last_attempt_at: string | null;
  unit: CallUnit | null;
}

export interface CallbackList {
  callbacks: Callback[];
  total: number;
  days: number;
}

export interface PropertyCalls {
  site_id: number | null;                  // null: a property named in notes that has no units in rosctl
  name: string;
  search: string;                          // what to search the call list for
  calls: number;
  numbers: number;
  missed: number;
  last_day: number;                        // calls in the last 24 hours
  busy: boolean;                           // the last 24 hours are well above the property's usual day
  last_call_at: string;
  devices: number;                         // the site's devices in service
  devices_offline: number;                 // of those, offline now
}

export interface PropertyCallList {
  properties: PropertyCalls[];
  days: number | null;
  calls: number;
  unattributed: number;
}

export interface SupportSummary {
  calls_last_day: number;
  missed_last_day: number;
  callbacks: number;                       // callers from the last 7 days nobody has reached
  waiting_numbers: number;
  suggested_numbers: number;
  open_tickets: number;
  unassigned_tickets: number;
  busy_properties: string[];
}

export interface CallStats {
  days: number;
  calls: number;
  incoming: number;
  answered: number;                        // incoming calls that reached an agent
  missed: number;                          // incoming calls that did not
  voicemails: number;
  waiting_numbers: number;
  waiting_calls: number;
}

export interface MissingProperty {
  property: string;                        // "Essex", from accounts like "EssexUnit216"
  accounts: number;
  numbers: number;
  calls: number;
  last_call_at: string;
  examples: string[];
}

export interface CallerList {
  callers: Caller[];
  total: number;                           // numbers waiting
  calls: number;                           // calls those numbers account for
}

export type CallState = "all" | "needs_unit" | "suggested" | "matched" | "ignored";

export interface CallQuery {
  state?: CallState;
  direction?: "incoming" | "outgoing";
  unit_id?: number;
  site_id?: number;
  days?: number;
  search?: string;
  skip?: number;
  limit?: number;
}

export interface CallList {
  calls: Call[];
  total: number;
  needs_unit: number;                      // across everything, not just this page or filter
  suggested: number;                       // of those, how many have a unit suggested by the agent's notes
  last_sync: string | null;
  sync_error: string | null;
}

export interface Unit {
  id: number;
  name: string;                  // the NetBox tenant, e.g. 000027.001.Unit101
  unit: string;                  // 101
  description: string | null;
  site_id: number;
  site_name: string;
  group_name: string;            // 000027.001
  building_code: string;         // 001
  building_name: string | null;  // the building's address
  removed: boolean;              // its tenant is gone from NetBox
  contact_count: number;
  contact_name: string | null;   // the most recently confirmed contact
  contact_phone: string | null;
  last_call_at: string | null;
  call_count: number;
}

export interface UnitList {
  units: Unit[];
  total: number;
  with_contact: number;
}

export interface UnitQuery {
  search?: string;
  site_id?: number;
  building?: string;
  contact?: "with" | "without";
  skip?: number;
  limit?: number;
}

export interface UnitSiteSummary {
  site_id: number;
  site_name: string;
  units: number;
  with_contact: number;
  buildings: { code: string; name: string | null; units: number }[];
}

export interface UnitContact {
  id: number;
  unit_id: number;
  name: string | null;
  phone: string | null;          // digits only
  phone_display: string | null;
  email: string | null;
  notes: string | null;
  source: string;                // manual | call | splynx
  confirmed_at: string;
}

export interface UnitContactBody {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
}

export interface UnitDetail extends Unit {
  contacts: UnitContact[];
}

export interface SiteDevice {
  id: number;
  name: string;
  host: string | null;
  status: string;
  in_service: boolean;          // false: planned / decommissioned in NetBox
  role: string | null;
  device_role: string | null;   // NetBox role name
  board: string | null;
  version: string | null;
  last_seen: string | null;
}

export interface SitePrefix {
  id: number;
  prefix: string;
  vlan: string | null;
  is_container: boolean;
  active_leases: number;
  capacity: number;
  utilization: number;
}

export interface SiteOverview {
  site: Site;
  devices: SiteDevice[];
  prefixes: SitePrefix[];
  active_leases: number;
  uplink: { device_id: number; interface: string; rx_bps: number; tx_bps: number; sampled_at: string } | null;
}

export interface OobFleetUsage {
  device_count: number;
  reporting: number;
  month: string | null;
  month_bytes: number;
  projected_bytes: number | null;
  last_month_bytes: number | null;
  heaviest: { device_id: number; name: string; bytes: number } | null;
}

export interface PoeDevice {
  device_id: number;
  name: string;
  watts: number;
  ports_fault: number;
}

export interface PoeFleetStats {
  device_count: number;          // devices that have reported PoE-out ports
  reporting: number;             // of those, with a recent reading
  watts_now: number;
  watts_peak_24h: number | null;
  watts_peak_7d: number | null;
  ports: number;
  ports_powered: number;
  ports_fault: number;
  highest: PoeDevice | null;     // drawing the most right now
  faulted: PoeDevice[];          // devices with a port in fault, worst first
}
