const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

interface ApiError {
  detail: string;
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
  async login(username: string, password: string): Promise<{ access_token: string }> {
    const result = await this.request<{ access_token: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    this.setToken(result.access_token);
    return result;
  }

  async register(username: string, password: string, email?: string): Promise<User> {
    return this.request<User>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, password, email }),
    });
  }

  logout() {
    this.setToken(null);
  }

  // Devices
  async getDevices(params?: {
    skip?: number;
    limit?: number;
    status_filter?: string;
    group?: string;
    search?: string;
  }): Promise<DeviceList> {
    const searchParams = new URLSearchParams();
    if (params?.skip) searchParams.set("skip", params.skip.toString());
    if (params?.limit) searchParams.set("limit", params.limit.toString());
    if (params?.status_filter) searchParams.set("status_filter", params.status_filter);
    if (params?.group) searchParams.set("group", params.group);
    if (params?.search) searchParams.set("search", params.search);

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
  async executeCommand(deviceId: number, command: string): Promise<RouterOSResponse> {
    return this.request<RouterOSResponse>(`/devices/${deviceId}/command`, {
      method: "POST",
      body: JSON.stringify({ command }),
    });
  }

  // Execute any RouterOS command (full terminal access - no restrictions)
  async terminalExecute(deviceId: number, command: string): Promise<TerminalResponse> {
    return this.request<TerminalResponse>(`/devices/${deviceId}/terminal`, {
      method: "POST",
      body: JSON.stringify({ command }),
    });
  }

  // Check status of all devices
  async checkDevicesStatus(): Promise<BulkStatusResponse> {
    return this.request<BulkStatusResponse>("/devices/status/check", {
      method: "POST",
    });
  }

  // Terminal WebSocket URL for SSH connection
  getTerminalWebSocketUrl(deviceId: number): string {
    // Ensure token is loaded from localStorage
    let token = this.token;

    if (!token && typeof window !== "undefined") {
      token = localStorage.getItem("rosctl_token");
      if (token) {
        this.token = token;
      }
    }

    const wsBase = API_BASE_URL.replace(/^http/, "ws");
    return `${wsBase}/devices/${deviceId}/terminal?token=${token || ""}`;
  }

  // Get interface traffic data for a specific interface
  async getInterfaceTraffic(deviceId: number, interfaceName: string): Promise<InterfaceTrafficResponse> {
    return this.request<InterfaceTrafficResponse>(
      `/devices/${deviceId}/interface/${encodeURIComponent(interfaceName)}/traffic`
    );
  }
}

// Types
export interface User {
  id: number;
  uuid: string;
  username: string;
  email: string | null;
  role: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Device {
  id: number;
  uuid: string;
  host: string;
  api_port: number;
  api_ssl: boolean;
  api_user: string;
  ssh_port: number;
  ssh_user: string | null;
  name: string | null;
  tags: string[] | null;
  group: string | null;
  notes: string | null;
  identity: string | null;
  board: string | null;
  serial: string | null;
  version: string | null;
  architecture: string | null;
  status: "online" | "offline" | "unknown";
  last_seen: string | null;
  created_at: string;
  updated_at: string;
  terminal_enabled: boolean;
}

export interface DeviceList {
  devices: Device[];
  total: number;
}

export interface DeviceCreate {
  host: string;
  api_port?: number;
  api_ssl?: boolean;
  api_user: string;
  api_password?: string;
  ssh_port?: number;
  ssh_user?: string;
  ssh_password?: string;
  name?: string;
  tags?: string[];
  group?: string;
  notes?: string;
}

export interface DeviceUpdate {
  host?: string;
  api_port?: number;
  api_ssl?: boolean;
  api_user?: string;
  api_password?: string;
  ssh_port?: number;
  ssh_user?: string;
  ssh_password?: string;
  name?: string;
  tags?: string[];
  group?: string;
  notes?: string;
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

export interface DeviceStatusResponse {
  id: number;
  status: "online" | "offline" | "unknown";
  last_seen: string | null;
}

export interface BulkStatusResponse {
  statuses: DeviceStatusResponse[];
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

// Singleton instance
export const api = new ApiClient();
