export default function DeviceManagementPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Device Management</h1>
        <p className="text-xl text-muted-foreground">
          Add, organize, and manage your RouterBoard fleet.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Devices Overview</h2>
        <p className="text-muted-foreground leading-7">
          The Devices page displays all your devices in a sortable, filterable table.
          Each device shows its connection status, IP address, RouterOS version, site, and last seen time.
          Use Cmd+K to quickly search and navigate to any device.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Filtering Devices</h2>
        <p className="text-muted-foreground leading-7">
          The toolbar provides several filters to narrow down your device list:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>Search</strong> - Filter by name, IP address, or identity</li>
          <li><strong>Status</strong> - Filter by online, offline, or all devices</li>
          <li><strong>Site</strong> - Filter by site assignment</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Adding Devices</h2>
        <p className="text-muted-foreground">
          Click <strong>Add Device</strong> to register a new RouterBoard:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>Name</strong> - Descriptive name for identification</li>
          <li><strong>Host</strong> - IP address or hostname</li>
          <li><strong>Port</strong> - API port (default 8728)</li>
          <li><strong>Credentials</strong> - Select from saved credentials or enter manually</li>
          <li><strong>Site</strong> - Assign to a site for organization (optional)</li>
          <li><strong>Connection Mode</strong> - Direct, MQTT, or Container</li>
          <li><strong>Use SSL</strong> - Enable encrypted connections</li>
          <li><strong>SNMP Monitoring</strong> - Enable SNMP health checks (direct mode only)</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">SNMP Settings</h2>
        <p className="text-muted-foreground leading-7">
          For direct-mode devices, enable SNMP monitoring for background health checks.
          Global SNMP defaults are configured in Settings, but you can override them per-device.
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>Enable SNMP Monitoring</strong> - Turn on SNMP health checks for this device</li>
          <li><strong>Use Custom Settings</strong> - Override global SNMP version, community, and port</li>
          <li><strong>SNMP Version</strong> - v1 or v2c (v2c recommended for most devices)</li>
          <li><strong>Community String</strong> - SNMP read community (encrypted at rest)</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Saved Credentials</h2>
        <p className="text-muted-foreground leading-7">
          For faster device onboarding, save frequently-used credentials in <strong>Settings → Saved Credentials</strong>.
          These credential sets can be reused when adding new devices, eliminating the need to enter the same
          username and password repeatedly.
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>API Credentials</strong> - For RouterOS API connections</li>
          <li><strong>SSH Credentials</strong> - For terminal access (can be different from API)</li>
        </ul>
        <p className="text-muted-foreground leading-7">
          All saved passwords are encrypted at rest using Fernet symmetric encryption. Only admins can
          create and manage saved credentials.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Device Details</h2>
        <p className="text-muted-foreground">
          Click on any device to access its detail page with:
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">System Overview</div>
            <p className="text-sm text-muted-foreground">CPU, memory, disk, uptime stats</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Interfaces</div>
            <p className="text-sm text-muted-foreground">Network ports, VLANs, bonding, inline comment editing, PVID dropdown</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Bridge</div>
            <p className="text-sm text-muted-foreground">Bridges, ports, VLANs, MAC hosts</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Wireless</div>
            <p className="text-sm text-muted-foreground">WiFi config, connected clients</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">DHCP</div>
            <p className="text-sm text-muted-foreground">Leases, servers, reservations</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Firewall</div>
            <p className="text-sm text-muted-foreground">Filter rules, NAT, mangle</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Routing</div>
            <p className="text-sm text-muted-foreground">Routes, BGP, OSPF</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">VPN</div>
            <p className="text-sm text-muted-foreground">WireGuard, IPsec, ZeroTier, L2TP, PPP</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Neighbors</div>
            <p className="text-sm text-muted-foreground">LLDP/CDP topology with interactive graph</p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">MAC Vendor Lookup</h2>
        <p className="text-muted-foreground leading-7">
          rosctl automatically identifies device manufacturers using the IEEE OUI database. When viewing
          MAC addresses in sections like ARP, DHCP Leases, Bridge Hosts, and Neighbors, hover over any
          MAC address to see the vendor name in a tooltip.
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>ARP Table</strong> - See vendor for each MAC in ARP entries</li>
          <li><strong>DHCP Leases</strong> - Identify client devices by manufacturer</li>
          <li><strong>Bridge Hosts</strong> - View vendor info in MAC address table</li>
          <li><strong>Neighbors</strong> - Identify neighbor devices by MAC vendor</li>
          <li><strong>Bonding</strong> - View member interface MAC vendors</li>
        </ul>
        <p className="text-muted-foreground leading-7">
          The OUI database is downloaded from IEEE on backend startup and cached in memory. You can
          manually update it via the API if needed.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Bridge Management</h2>
        <p className="text-muted-foreground leading-7">
          The Bridge submenu provides comprehensive management of bridge interfaces and related configurations:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>Overview</strong> - Dashboard with stats for bridges, ports, VLANs, and hosts with quick access to each section</li>
          <li><strong>Bridges</strong> - Create and manage bridge interfaces with STP settings</li>
          <li><strong>Ports</strong> - Add interfaces to bridges, configure PVID, priority, and path cost</li>
          <li><strong>VLANs</strong> - Bridge VLAN table entries showing tagged and untagged interfaces per VLAN</li>
          <li><strong>Hosts</strong> - MAC address table (FDB) with filtering by dynamic, static, or local entries</li>
        </ul>
        <p className="text-muted-foreground leading-7">
          The VLANs view displays tagged and untagged interfaces as color-coded badges for easy identification
          of port membership across multiple VLANs.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Configuration Management</h2>
        <p className="text-muted-foreground leading-7">
          Beyond viewing device information, rosctl allows you to modify RouterOS configuration directly.
          CRUD operations (Create, Read, Update, Delete) are available for supported resources with built-in safety guards.
        </p>
        <div className="space-y-3">
          <div className="font-medium">Supported Resources:</div>
          <ul className="list-disc list-inside space-y-1 text-muted-foreground">
            <li>Interfaces - Comments, base interface settings</li>
            <li>VLANs - Create, edit, enable/disable, delete VLAN interfaces</li>
            <li>Bridges - Bridge interfaces, ports, VLANs, bonding</li>
            <li>IP Addresses, Routes, Pools - Network configuration</li>
            <li>Firewall Rules - Filter, NAT, mangle, raw, address lists</li>
            <li>DHCP - Servers, networks, static leases</li>
            <li>DNS - Static DNS entries</li>
            <li>Queues - Simple and tree queues</li>
            <li>PPP - Secrets and profiles</li>
            <li>Scripts, Schedulers, Netwatch - Automation and monitoring</li>
          </ul>
        </div>
        <div className="space-y-3">
          <div className="font-medium">Safety Guards:</div>
          <p className="text-muted-foreground leading-7">
            Before any configuration change, rosctl verifies device identity by comparing the connected
            device&apos;s serial number (or system identity for CHR/x86) with the database record.
            If there&apos;s a mismatch, the operation is aborted to prevent accidental changes to the wrong device.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Inline Interface Editing</h2>
        <p className="text-muted-foreground leading-7">
          The Interfaces table supports inline editing for common operations without navigating away from the page:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>Comment Editing</strong> - Click on an interface comment (or &quot;Add comment&quot;) to open a popover with a text input. Save to update, clear the text to remove the comment.</li>
          <li><strong>PVID Dropdown</strong> - Click the PVID value on bridge port interfaces to select a different VLAN from the dropdown. Available VLANs are populated from the bridge VLAN table with comments shown.</li>
        </ul>
        <p className="text-muted-foreground leading-7">
          When staging mode is enabled, these inline edits are staged for review. Visual indicators (colored dots)
          show which interfaces have pending or approved staged changes.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Permission Sets</h2>
        <p className="text-muted-foreground leading-7">
          Beyond the three basic roles (Superuser, Admin, Viewer), rosctl supports granular permission sets
          that grant specific write capabilities to users. Permission sets are managed by superusers in Settings.
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>interfaces:write</strong> - Edit interface comments</li>
          <li><strong>bridge-ports:write</strong> - Change PVID on bridge ports</li>
          <li><strong>terminal</strong> - Access SSH terminal</li>
        </ul>
        <p className="text-muted-foreground leading-7">
          For example, the &quot;CX Tech&quot; permission set grants bridge-ports:write and interfaces:write,
          allowing technicians to change PVID and add interface comments with all changes routed through staging.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Status Indicators</h2>
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <span className="w-3 h-3 bg-foreground rounded-full"></span>
            <span className="text-muted-foreground">Online - Device is connected and responding</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="w-3 h-3 bg-muted-foreground rounded-full"></span>
            <span className="text-muted-foreground">Reconnecting - Attempting to establish connection</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="w-3 h-3 bg-border rounded-full"></span>
            <span className="text-muted-foreground">Offline - Unable to reach device</span>
          </div>
        </div>
      </div>
    </div>
  )
}
