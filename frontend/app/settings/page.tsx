"use client"

import { JustCallSettings } from "@/components/settings/justcall-settings"
import { VikunjaSettings } from "@/components/settings/vikunja-settings"
import { useEffect, useState } from "react"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { useAuth } from "@/contexts/auth-context"
import { api, User, UserRole, Settings, CredentialSet, Site, NetBoxTestResponse, NetBoxFetchResponse, NetBoxDeviceRole, KeaTestResponse, KeaFetchResponse, PermissionSet } from "@/lib/api"
import { Loader2, Plus, Pencil, Trash2, Shield, ShieldCheck, Eye, Server, Check, Github, ExternalLink, Key, Activity, ScrollText, Box, RefreshCw, ChevronDown, LayoutGrid, Network } from "lucide-react"
import { SettingsLogsSection } from "@/components/settings-logs-section"
import { PermissionSetsSection } from "@/components/sections/permission-sets-section"
import { navItems, MENU_CATEGORIES } from "@/components/device-sidebar"
import { useSettings } from "@/contexts/settings-context"
import { Button } from "@/components/ui/button"
import { DEVICE_ROLES } from "@/lib/device-roles"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

const roleLabels: Record<UserRole, string> = {
  superuser: "Superuser",
  admin: "Admin",
  viewer: "Viewer",
}

const roleDescriptions: Record<UserRole, string> = {
  superuser: "Full access to all features including user management",
  admin: "Can manage devices but cannot manage users",
  viewer: "Read-only access to view devices and data",
}

const roleIcons: Record<UserRole, typeof Shield> = {
  superuser: ShieldCheck,
  admin: Shield,
  viewer: Eye,
}

type PingRole = "router" | "switch" | "ap" | "cpe" | "oob" | "other"
const PING_ROLE_LABEL: Record<PingRole, string> = { router: "Routers", switch: "Switches", ap: "Access points", cpe: "CPEs", oob: "OOB / LTE", other: "Other" }

export default function SettingsPage() {
  const { user: currentUser, canManageUsers, canManageDevices } = useAuth()
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // MQTT settings state
  const [mqttHost, setMqttHost] = useState("")
  const [mqttPort, setMqttPort] = useState("1883")
  // Agent connection methods (false = closed on the server)
  const [containerAgentEnabled, setContainerAgentEnabled] = useState(true)
  const [mqttAgentEnabled, setMqttAgentEnabled] = useState(true)
  const [settingsLoading, setSettingsLoading] = useState(true)
  const [settingsSaving, setSettingsSaving] = useState(false)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [settingsSaved, setSettingsSaved] = useState(false)

  // GitHub settings state
  const [githubEnabled, setGithubEnabled] = useState(false)
  const [githubRepo, setGithubRepo] = useState("")
  const [githubToken, setGithubToken] = useState("")
  const [githubTokenSet, setGithubTokenSet] = useState(false)
  const [githubSaving, setGithubSaving] = useState(false)
  const [githubError, setGithubError] = useState<string | null>(null)
  const [githubSaved, setGithubSaved] = useState(false)
  const [githubTesting, setGithubTesting] = useState(false)
  const [githubTestResult, setGithubTestResult] = useState<{ success: boolean; message: string } | null>(null)

  // SNMP Health Check settings state
  const [snmpEnabled, setSnmpEnabled] = useState(false)
  const [snmpVersion, setSnmpVersion] = useState("v2c")
  const [snmpCommunity, setSnmpCommunity] = useState("")
  const [snmpCommunitySet, setSnmpCommunitySet] = useState(false)
  const [snmpPort, setSnmpPort] = useState("161")
  const [healthCheckInterval, setHealthCheckInterval] = useState("5")
  const [agentTimeoutThreshold, setAgentTimeoutThreshold] = useState("2")
  const [firmwareMinVersion, setFirmwareMinVersion] = useState("7.20")
  // Ping cadence per device role (seconds)
  const [pingIntervals, setPingIntervals] = useState<Record<PingRole, string>>({ router: "30", switch: "60", ap: "120", cpe: "300", oob: "120", other: "120" })
  const [snmpSaving, setSnmpSaving] = useState(false)
  const [snmpError, setSnmpError] = useState<string | null>(null)
  const [snmpSaved, setSnmpSaved] = useState(false)

  // NetBox Integration state
  const [netboxEnabled, setNetboxEnabled] = useState(false)
  // NetBox role name → rosctl role overrides (built-in substring matching applies to names not listed)
  const [netboxRoleMap, setNetboxRoleMap] = useState<Record<string, string>>({})
  const [netboxUrl, setNetboxUrl] = useState("")
  const [netboxToken, setNetboxToken] = useState("")
  const [netboxTokenSet, setNetboxTokenSet] = useState(false)
  const [netboxStatusFilter, setNetboxStatusFilter] = useState("active")
  const [netboxPlatformFilter, setNetboxPlatformFilter] = useState("")
  const [netboxSyncInterval, setNetboxSyncInterval] = useState("30")
  const [netboxDefaultApiCredentialId, setNetboxDefaultApiCredentialId] = useState("")
  const [netboxDefaultSshCredentialId, setNetboxDefaultSshCredentialId] = useState("")
  const [netboxDefaultSnmpEnabled, setNetboxDefaultSnmpEnabled] = useState(false)
  const [netboxDefaultTerminalEnabled, setNetboxDefaultTerminalEnabled] = useState(true)
  const [netboxSaving, setNetboxSaving] = useState(false)
  const [netboxError, setNetboxError] = useState<string | null>(null)
  const [netboxSaved, setNetboxSaved] = useState(false)
  const [netboxTesting, setNetboxTesting] = useState(false)
  const [netboxTestResult, setNetboxTestResult] = useState<NetBoxTestResponse | null>(null)
  const [netboxFetching, setNetboxFetching] = useState(false)
  const [netboxFetchResult, setNetboxFetchResult] = useState<NetBoxFetchResponse | null>(null)

  // Kea DHCP Integration state
  const [keaEnabled, setKeaEnabled] = useState(false)
  const [keaUrl, setKeaUrl] = useState("")
  const [keaUrlSaved, setKeaUrlSaved] = useState(false)  // Test/Fetch use the saved URL, not the unsaved input
  const [keaUsername, setKeaUsername] = useState("")
  const [keaPassword, setKeaPassword] = useState("")
  const [keaPasswordSet, setKeaPasswordSet] = useState(false)
  const [keaSyncInterval, setKeaSyncInterval] = useState("15")
  const [keaSubnetFilter, setKeaSubnetFilter] = useState("")
  const [keaMatchNetbox, setKeaMatchNetbox] = useState(true)
  const [keaNetboxRole, setKeaNetboxRole] = useState("Access Point")
  const [netboxRoles, setNetboxRoles] = useState<NetBoxDeviceRole[]>([])
  const [netboxRolesLoading, setNetboxRolesLoading] = useState(false)
  const [netboxRolesError, setNetboxRolesError] = useState<string | null>(null)
  const [keaNetboxPrefixRole, setKeaNetboxPrefixRole] = useState("")
  const [netboxPrefixRoles, setNetboxPrefixRoles] = useState<NetBoxDeviceRole[]>([])
  const [netboxPrefixRolesLoading, setNetboxPrefixRolesLoading] = useState(false)
  const [netboxPrefixRolesError, setNetboxPrefixRolesError] = useState<string | null>(null)
  const [keaApHostnamePattern, setKeaApHostnamePattern] = useState("")
  const [keaCpeHostnamePattern, setKeaCpeHostnamePattern] = useState("")
  const [keaDefaultApiCredentialId, setKeaDefaultApiCredentialId] = useState("")
  const [keaDefaultSshCredentialId, setKeaDefaultSshCredentialId] = useState("")
  const [keaDefaultSiteId, setKeaDefaultSiteId] = useState("")
  const [keaDefaultSnmpEnabled, setKeaDefaultSnmpEnabled] = useState(false)
  const [keaDefaultTerminalEnabled, setKeaDefaultTerminalEnabled] = useState(true)
  const [keaSaving, setKeaSaving] = useState(false)
  const [keaError, setKeaError] = useState<string | null>(null)
  const [keaSaved, setKeaSaved] = useState(false)
  const [keaTesting, setKeaTesting] = useState(false)
  const [keaTestResult, setKeaTestResult] = useState<KeaTestResponse | null>(null)
  const [keaFetching, setKeaFetching] = useState(false)
  const [keaFetchResult, setKeaFetchResult] = useState<KeaFetchResponse | null>(null)
  const [sites, setSites] = useState<Site[]>([])

  // Available Menus state
  const { refreshSettings: refreshGlobalSettings } = useSettings()
  const [visibleMenus, setVisibleMenus] = useState<string[]>([])
  const [menusSaving, setMenusSaving] = useState(false)
  const [menusError, setMenusError] = useState<string | null>(null)
  const [menusSaved, setMenusSaved] = useState(false)

  // Credential sets state
  const [credentialSets, setCredentialSets] = useState<CredentialSet[]>([])
  const [credentialsLoading, setCredentialsLoading] = useState(true)
  const [isCreateCredentialOpen, setIsCreateCredentialOpen] = useState(false)
  const [isDeleteCredentialOpen, setIsDeleteCredentialOpen] = useState(false)
  const [selectedCredential, setSelectedCredential] = useState<CredentialSet | null>(null)
  const [credentialName, setCredentialName] = useState("")
  const [credentialUsername, setCredentialUsername] = useState("")
  const [credentialPassword, setCredentialPassword] = useState("")
  const [credentialType, setCredentialType] = useState<"api" | "ssh">("api")
  const [credentialDescription, setCredentialDescription] = useState("")
  const [credentialSaving, setCredentialSaving] = useState(false)
  const [credentialError, setCredentialError] = useState<string | null>(null)

  // Build version info
  const [buildVersion, setBuildVersion] = useState<{ version: string; commit: string } | null>(null)

  // Collapsible section states (empty set = all collapsed by default)
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set())

  const toggleSection = (section: string) => {
    setExpandedSections(prev => {
      const next = new Set(prev)
      if (next.has(section)) {
        next.delete(section)
      } else {
        next.add(section)
      }
      return next
    })
  }

  // Dialog states
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [isDeleteOpen, setIsDeleteOpen] = useState(false)
  const [selectedUser, setSelectedUser] = useState<User | null>(null)

  // Form states
  const [formUsername, setFormUsername] = useState("")
  const [formEmail, setFormEmail] = useState("")
  const [formPassword, setFormPassword] = useState("")
  const [formRole, setFormRole] = useState<UserRole>("viewer")
  const [formIsActive, setFormIsActive] = useState(true)
  const [formPermissionSetId, setFormPermissionSetId] = useState<number | null>(null)
  const [formLoading, setFormLoading] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  // Permission sets for user assignment
  const [permissionSets, setPermissionSets] = useState<PermissionSet[]>([])

  const fetchSettings = async () => {
    try {
      setSettingsLoading(true)
      setSettingsError(null)
      const settings = await api.getSettings()
      setMqttHost(settings.mqtt_public_host)
      setMqttPort(settings.mqtt_public_port)
      setContainerAgentEnabled(settings.container_agent_enabled)
      setMqttAgentEnabled(settings.mqtt_agent_enabled)
      setGithubEnabled(settings.github_enabled)
      setGithubRepo(settings.github_repo)
      setGithubTokenSet(settings.github_token_set)
      // SNMP settings
      setSnmpEnabled(settings.snmp_enabled)
      setSnmpVersion(settings.snmp_version)
      setSnmpCommunitySet(settings.snmp_community_set)
      setSnmpPort(settings.snmp_port)
      setHealthCheckInterval(settings.health_check_interval)
      setPingIntervals({
        router: settings.health_ping_interval_router ?? "30",
        switch: settings.health_ping_interval_switch ?? "60",
        ap: settings.health_ping_interval_ap ?? "120",
        cpe: settings.health_ping_interval_cpe ?? "300",
        oob: settings.health_ping_interval_oob ?? "120",
        other: settings.health_ping_interval_other ?? "120",
      })
      setAgentTimeoutThreshold(settings.agent_timeout_threshold)
      setFirmwareMinVersion(settings.firmware_min_version || "7.20")
      // NetBox settings
      setNetboxEnabled(settings.netbox_enabled)
      setNetboxUrl(settings.netbox_url)
      try {
        const parsed = JSON.parse(settings.netbox_role_map || "{}")
        setNetboxRoleMap(parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {})
      } catch { setNetboxRoleMap({}) }
      setNetboxTokenSet(settings.netbox_token_set)
      setNetboxStatusFilter(settings.netbox_status_filter)
      setNetboxPlatformFilter(settings.netbox_platform_filter)
      setNetboxSyncInterval(settings.netbox_sync_interval)
      setNetboxDefaultApiCredentialId(settings.netbox_default_api_credential_id)
      setNetboxDefaultSshCredentialId(settings.netbox_default_ssh_credential_id)
      setNetboxDefaultSnmpEnabled(settings.netbox_default_snmp_enabled)
      setNetboxDefaultTerminalEnabled(settings.netbox_default_terminal_enabled)
      // Kea settings
      setKeaEnabled(settings.kea_enabled)
      setKeaUrl(settings.kea_url)
      setKeaUrlSaved(!!settings.kea_url)
      setKeaUsername(settings.kea_username)
      setKeaPasswordSet(settings.kea_password_set)
      setKeaSyncInterval(settings.kea_sync_interval)
      setKeaSubnetFilter(settings.kea_subnet_filter)
      setKeaMatchNetbox(settings.kea_match_netbox)
      setKeaNetboxRole(settings.kea_netbox_role)
      setKeaNetboxPrefixRole(settings.kea_netbox_prefix_role)
      setKeaApHostnamePattern(settings.kea_ap_hostname_pattern)
      setKeaCpeHostnamePattern(settings.kea_cpe_hostname_pattern)
      setKeaDefaultApiCredentialId(settings.kea_default_api_credential_id)
      setKeaDefaultSshCredentialId(settings.kea_default_ssh_credential_id)
      setKeaDefaultSiteId(settings.kea_default_site_id)
      setKeaDefaultSnmpEnabled(settings.kea_default_snmp_enabled)
      setKeaDefaultTerminalEnabled(settings.kea_default_terminal_enabled)
      // Available menus
      setVisibleMenus(settings.visible_menus || [])
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : "Failed to fetch settings")
    } finally {
      setSettingsLoading(false)
    }
  }

  const saveSettings = async () => {
    try {
      setSettingsSaving(true)
      setSettingsError(null)
      setSettingsSaved(false)
      await api.updateSettings({
        container_agent_enabled: containerAgentEnabled,
        mqtt_agent_enabled: mqttAgentEnabled,
        mqtt_public_host: mqttHost,
        mqtt_public_port: mqttPort,
      })
      setSettingsSaved(true)
      setTimeout(() => setSettingsSaved(false), 3000)
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : "Failed to save settings")
    } finally {
      setSettingsSaving(false)
    }
  }

  const saveGithubSettings = async () => {
    try {
      setGithubSaving(true)
      setGithubError(null)
      setGithubSaved(false)
      setGithubTestResult(null)

      const updateData: any = {
        github_enabled: githubEnabled,
        github_repo: githubRepo,
      }

      // Only update token if a new one was entered
      if (githubToken) {
        updateData.github_token = githubToken
      }

      await api.updateSettings(updateData)
      setGithubSaved(true)
      setGithubToken("") // Clear token input after save
      setGithubTokenSet(!!githubToken || githubTokenSet) // Update token set status
      setTimeout(() => setGithubSaved(false), 3000)
    } catch (err) {
      setGithubError(err instanceof Error ? err.message : "Failed to save GitHub settings")
    } finally {
      setGithubSaving(false)
    }
  }

  const testGithubConnection = async () => {
    try {
      setGithubTesting(true)
      setGithubTestResult(null)
      const result = await api.testGitHubConnection()
      setGithubTestResult(result)
    } catch (err) {
      setGithubTestResult({
        success: false,
        message: err instanceof Error ? err.message : "Connection test failed",
      })
    } finally {
      setGithubTesting(false)
    }
  }

  const saveSnmpSettings = async () => {
    try {
      setSnmpSaving(true)
      setSnmpError(null)
      setSnmpSaved(false)

      const updateData: any = {
        snmp_enabled: snmpEnabled,
        snmp_version: snmpVersion,
        snmp_port: snmpPort,
        health_check_interval: healthCheckInterval,
        agent_timeout_threshold: agentTimeoutThreshold,
        firmware_min_version: firmwareMinVersion.trim(),
        health_ping_interval_router: pingIntervals.router,
        health_ping_interval_switch: pingIntervals.switch,
        health_ping_interval_ap: pingIntervals.ap,
        health_ping_interval_cpe: pingIntervals.cpe,
        health_ping_interval_oob: pingIntervals.oob,
        health_ping_interval_other: pingIntervals.other,
      }

      // Only update community string if a new one was entered
      if (snmpCommunity) {
        updateData.snmp_community = snmpCommunity
      }

      await api.updateSettings(updateData)
      setSnmpSaved(true)
      setSnmpCommunity("") // Clear community input after save
      setSnmpCommunitySet(!!snmpCommunity || snmpCommunitySet) // Update community set status
      setTimeout(() => setSnmpSaved(false), 3000)
    } catch (err) {
      setSnmpError(err instanceof Error ? err.message : "Failed to save SNMP settings")
    } finally {
      setSnmpSaving(false)
    }
  }

  const saveNetboxSettings = async () => {
    try {
      setNetboxSaving(true)
      setNetboxError(null)
      setNetboxSaved(false)
      setNetboxTestResult(null)
      setNetboxFetchResult(null)

      const updateData: any = {
        netbox_enabled: netboxEnabled,
        netbox_role_map: JSON.stringify(netboxRoleMap),
        netbox_url: netboxUrl,
        netbox_status_filter: netboxStatusFilter,
        netbox_platform_filter: netboxPlatformFilter,
        netbox_sync_interval: netboxSyncInterval,
        netbox_default_api_credential_id: netboxDefaultApiCredentialId,
        netbox_default_ssh_credential_id: netboxDefaultSshCredentialId,
        netbox_default_snmp_enabled: netboxDefaultSnmpEnabled,
        netbox_default_terminal_enabled: netboxDefaultTerminalEnabled,
      }

      // Only update token if a new one was entered
      if (netboxToken) {
        updateData.netbox_token = netboxToken
      }

      await api.updateSettings(updateData)
      setNetboxSaved(true)
      setNetboxToken("") // Clear token input after save
      setNetboxTokenSet(!!netboxToken || netboxTokenSet)
      setTimeout(() => setNetboxSaved(false), 3000)
    } catch (err) {
      setNetboxError(err instanceof Error ? err.message : "Failed to save NetBox settings")
    } finally {
      setNetboxSaving(false)
    }
  }

  const testNetboxConnection = async () => {
    try {
      setNetboxTesting(true)
      setNetboxTestResult(null)
      const result = await api.testNetBoxConnection()
      setNetboxTestResult(result)
    } catch (err) {
      setNetboxTestResult({
        success: false,
        message: err instanceof Error ? err.message : "Connection test failed",
        version: null,
      })
    } finally {
      setNetboxTesting(false)
    }
  }

  const fetchNetboxDevices = async () => {
    try {
      setNetboxFetching(true)
      setNetboxFetchResult(null)
      const result = await api.fetchNetBoxDevices()
      setNetboxFetchResult(result)
    } catch (err) {
      setNetboxFetchResult({
        success: false,
        message: err instanceof Error ? err.message : "Fetch failed",
        created: 0,
        updated: 0,
        unchanged: 0,
        total: 0,
      })
    } finally {
      setNetboxFetching(false)
    }
  }

  const saveKeaSettings = async () => {
    try {
      setKeaSaving(true)
      setKeaError(null)
      setKeaSaved(false)
      setKeaTestResult(null)
      setKeaFetchResult(null)

      await api.updateSettings({
        kea_enabled: keaEnabled,
        kea_url: keaUrl,
        kea_username: keaUsername,
        ...(keaPassword ? { kea_password: keaPassword } : {}),  // only when a new password was typed
        kea_sync_interval: keaSyncInterval,
        kea_subnet_filter: keaSubnetFilter,
        kea_match_netbox: keaMatchNetbox,
        kea_netbox_role: keaNetboxRole,
        kea_netbox_prefix_role: keaNetboxPrefixRole,
        kea_ap_hostname_pattern: keaApHostnamePattern,
        kea_cpe_hostname_pattern: keaCpeHostnamePattern,
        kea_default_api_credential_id: keaDefaultApiCredentialId,
        kea_default_ssh_credential_id: keaDefaultSshCredentialId,
        kea_default_site_id: keaDefaultSiteId,
        kea_default_snmp_enabled: keaDefaultSnmpEnabled,
        kea_default_terminal_enabled: keaDefaultTerminalEnabled,
      })
      setKeaSaved(true)
      setKeaUrlSaved(!!keaUrl.trim())
      if (keaPassword) setKeaPasswordSet(true)
      setKeaPassword("")
      setTimeout(() => setKeaSaved(false), 3000)
    } catch (err) {
      setKeaError(err instanceof Error ? err.message : "Failed to save Kea settings")
    } finally {
      setKeaSaving(false)
    }
  }

  const testKeaConnection = async () => {
    try {
      setKeaTesting(true)
      setKeaTestResult(null)
      setKeaTestResult(await api.testKeaConnection())
    } catch (err) {
      setKeaTestResult({ success: false, message: err instanceof Error ? err.message : "Connection test failed", version: null })
    } finally {
      setKeaTesting(false)
    }
  }

  const fetchKeaLeases = async () => {
    try {
      setKeaFetching(true)
      setKeaFetchResult(null)
      setKeaFetchResult(await api.fetchKeaLeases())
    } catch (err) {
      setKeaFetchResult({ success: false, message: err instanceof Error ? err.message : "Fetch failed", created: 0, updated: 0, unchanged: 0, total: 0 })
    } finally {
      setKeaFetching(false)
    }
  }

  const loadNetboxPrefixRoles = async () => {
    try {
      setNetboxPrefixRolesLoading(true)
      setNetboxPrefixRolesError(null)
      const result = await api.getNetBoxPrefixRoles()
      if (result.success) {
        setNetboxPrefixRoles(result.roles)
      } else {
        setNetboxPrefixRolesError(result.message || "Could not load prefix roles from NetBox")
      }
    } catch (err) {
      setNetboxPrefixRolesError(err instanceof Error ? err.message : "Could not load prefix roles from NetBox")
    } finally {
      setNetboxPrefixRolesLoading(false)
    }
  }

  const loadNetboxRoles = async () => {
    try {
      setNetboxRolesLoading(true)
      setNetboxRolesError(null)
      const result = await api.getNetBoxDeviceRoles()
      if (result.success) {
        setNetboxRoles(result.roles)
      } else {
        setNetboxRolesError(result.message || "Could not load roles from NetBox")
      }
    } catch (err) {
      setNetboxRolesError(err instanceof Error ? err.message : "Could not load roles from NetBox")
    } finally {
      setNetboxRolesLoading(false)
    }
  }

  const saveMenusSettings = async () => {
    try {
      setMenusSaving(true)
      setMenusError(null)
      setMenusSaved(false)
      await api.updateSettings({
        visible_menus: visibleMenus,
      })
      setMenusSaved(true)
      // Refresh global settings context so sidebar updates immediately
      await refreshGlobalSettings()
      setTimeout(() => setMenusSaved(false), 3000)
    } catch (err) {
      setMenusError(err instanceof Error ? err.message : "Failed to save menu settings")
    } finally {
      setMenusSaving(false)
    }
  }

  const toggleMenuVisibility = (menuId: string) => {
    setVisibleMenus(prev => {
      if (prev.length === 0) {
        // All menus currently visible, switching to explicit list
        // Include all except the one being toggled
        const allMenuIds = navItems.map(item => item.id)
        return allMenuIds.filter(id => id !== menuId)
      }
      if (prev.includes(menuId)) {
        return prev.filter(id => id !== menuId)
      }
      return [...prev, menuId]
    })
  }

  const enableAllMenus = () => {
    setVisibleMenus([]) // Empty array = all visible
  }

  const disableAllMenus = () => {
    setVisibleMenus(["__none__"]) // Placeholder to represent empty selection
  }

  const isMenuEnabled = (menuId: string): boolean => {
    if (visibleMenus.length === 0) return true // All visible
    return visibleMenus.includes(menuId)
  }

  const getEnabledMenuCount = (): number => {
    if (visibleMenus.length === 0) return navItems.length
    return navItems.filter(item => visibleMenus.includes(item.id)).length
  }

  const fetchCredentialSets = async () => {
    // Admins need credentials for NetBox adoption settings, superusers for credential management
    if (!canManageDevices) {
      setCredentialsLoading(false)
      return
    }
    try {
      setCredentialsLoading(true)
      const response = await api.getCredentialSets()
      setCredentialSets(response.credentials)
      // Sites feed the Kea "default site" selector; failure here must not block credentials
      try {
        setSites((await api.getSites()).sites)
      } catch {
        setSites([])
      }
    } catch (err) {
      console.error("Failed to load credential sets:", err)
    } finally {
      setCredentialsLoading(false)
    }
  }

  const resetCredentialForm = () => {
    setCredentialName("")
    setCredentialUsername("")
    setCredentialPassword("")
    setCredentialType("api")
    setCredentialDescription("")
    setCredentialError(null)
  }

  const handleCreateCredential = async () => {
    setCredentialSaving(true)
    setCredentialError(null)
    try {
      await api.createCredentialSet({
        name: credentialName,
        username: credentialUsername,
        password: credentialPassword,
        credential_type: credentialType,
        description: credentialDescription || undefined,
      })
      // Clear sensitive data immediately after submission
      setCredentialPassword("")
      setIsCreateCredentialOpen(false)
      resetCredentialForm()
      fetchCredentialSets()
    } catch (err) {
      setCredentialError(err instanceof Error ? err.message : "Failed to create credential set")
      // Clear password on error too to minimize exposure window
      setCredentialPassword("")
    } finally {
      setCredentialSaving(false)
    }
  }

  const handleDeleteCredential = async () => {
    if (!selectedCredential) return
    try {
      await api.deleteCredentialSet(selectedCredential.id)
      setIsDeleteCredentialOpen(false)
      fetchCredentialSets()
    } catch (err) {
      console.error("Failed to delete credential:", err)
    }
  }

  const fetchUsers = async () => {
    if (!canManageUsers) return
    try {
      setLoading(true)
      setError(null)
      const result = await api.getUsers()
      setUsers(result.users)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch users")
    } finally {
      setLoading(false)
    }
  }

  const fetchPermissionSets = async () => {
    if (!canManageUsers) return
    try {
      const result = await api.getPermissionSets()
      setPermissionSets(result.permission_sets)
    } catch (err) {
      console.error("Failed to fetch permission sets:", err)
    }
  }

  useEffect(() => {
    fetchSettings()
    fetchUsers()
    fetchCredentialSets()
    fetchPermissionSets()
    api.getVersion().then(setBuildVersion).catch(() => {})
  }, [canManageUsers, canManageDevices])

  const resetForm = () => {
    setFormUsername("")
    setFormEmail("")
    setFormPassword("")
    setFormRole("viewer")
    setFormIsActive(true)
    setFormPermissionSetId(null)
    setFormError(null)
  }

  const openCreateDialog = () => {
    resetForm()
    setIsCreateOpen(true)
  }

  const openEditDialog = (user: User) => {
    setSelectedUser(user)
    setFormUsername(user.username)
    setFormEmail(user.email || "")
    setFormPassword("")
    setFormRole(user.role)
    setFormIsActive(user.is_active)
    setFormPermissionSetId(user.permission_set_id)
    setFormError(null)
    setIsEditOpen(true)
  }

  const openDeleteDialog = (user: User) => {
    setSelectedUser(user)
    setIsDeleteOpen(true)
  }

  const handleCreate = async () => {
    setFormLoading(true)
    setFormError(null)
    try {
      await api.createUser({
        username: formUsername,
        email: formEmail || undefined,
        password: formPassword,
        role: formRole,
      })
      // Clear sensitive data immediately after submission
      setFormPassword("")
      setIsCreateOpen(false)
      fetchUsers()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create user")
      // Clear password on error too to minimize exposure window
      setFormPassword("")
    } finally {
      setFormLoading(false)
    }
  }

  const handleUpdate = async () => {
    if (!selectedUser) return
    setFormLoading(true)
    setFormError(null)
    try {
      const updateData: any = {}
      if (formUsername !== selectedUser.username) updateData.username = formUsername
      if (formEmail !== (selectedUser.email || "")) updateData.email = formEmail || null
      if (formPassword) updateData.password = formPassword
      if (formRole !== selectedUser.role) updateData.role = formRole
      if (formIsActive !== selectedUser.is_active) updateData.is_active = formIsActive
      // Handle permission set update - include if changed
      if (formPermissionSetId !== selectedUser.permission_set_id) {
        updateData.permission_set_id = formPermissionSetId
      }

      await api.updateUser(selectedUser.id, updateData)
      // Clear sensitive data immediately after submission
      setFormPassword("")
      setIsEditOpen(false)
      fetchUsers()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to update user")
      // Clear password on error too to minimize exposure window
      setFormPassword("")
    } finally {
      setFormLoading(false)
    }
  }

  const handleDelete = async () => {
    if (!selectedUser) return
    try {
      await api.deleteUser(selectedUser.id)
      setIsDeleteOpen(false)
      fetchUsers()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete user")
    }
  }

  const getRoleIcon = (role: UserRole) => {
    const Icon = roleIcons[role]
    return <Icon className="h-4 w-4" />
  }

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />

      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />

          <div className="flex-1 flex flex-col gap-6 min-w-0">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-foreground">Settings</h1>
              <p className="text-sm font-medium text-muted-foreground">
                Manage users and system settings
              </p>
            </div>

            {/* Agent Settings Section */}
            {canManageUsers && <div className="space-y-4">
              <button
                onClick={() => toggleSection('agent')}
                className="flex items-center justify-between w-full text-left"
              >
                <div>
                  <h2 className="text-lg font-medium">Agent Settings</h2>
                  <p className="text-sm text-muted-foreground">
                    Turn the agent connection methods on or off and set the broker address
                  </p>
                </div>
                <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform duration-200 ${expandedSections.has('agent') ? 'rotate-180' : ''}`} />
              </button>

              {expandedSections.has('agent') && (settingsLoading ? (
                <div className="flex items-center justify-center h-20">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <div className="bg-card rounded-lg border border-border p-4 space-y-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <Label htmlFor="container-agent-enabled" className="text-sm font-medium">
                          Container agent connections
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Off refuses the agent WebSocket and disconnects every connected container agent
                        </p>
                      </div>
                      <input
                        id="container-agent-enabled"
                        type="checkbox"
                        checked={containerAgentEnabled}
                        onChange={(e) => setContainerAgentEnabled(e.target.checked)}
                        className="h-5 w-5 shrink-0"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <Label htmlFor="mqtt-agent-enabled" className="text-sm font-medium">
                          MQTT agent connections
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Off disconnects rosctl from the MQTT broker and rejects agent polls, heartbeats and responses
                        </p>
                      </div>
                      <input
                        id="mqtt-agent-enabled"
                        type="checkbox"
                        checked={mqttAgentEnabled}
                        onChange={(e) => setMqttAgentEnabled(e.target.checked)}
                        className="h-5 w-5 shrink-0"
                      />
                    </div>
                    {(!containerAgentEnabled || !mqttAgentEnabled) && (
                      <p className="text-xs text-muted-foreground">
                        Applies when you save. Devices using a disabled method show as offline until it is enabled
                        again; direct-mode devices are not affected.
                      </p>
                    )}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2 border-t border-border pt-4">
                    <div className="space-y-2">
                      <Label htmlFor="mqtt-host">MQTT Broker Host</Label>
                      <div className="flex items-center gap-2">
                        <Server className="h-4 w-4 text-muted-foreground" />
                        <Input
                          id="mqtt-host"
                          value={mqttHost}
                          onChange={(e) => setMqttHost(e.target.value)}
                          placeholder="e.g., 172.27.29.94 or mqtt.example.com"
                          className="flex-1"
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        IP address or hostname that RouterOS devices can reach
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="mqtt-port">MQTT Broker Port</Label>
                      <Input
                        id="mqtt-port"
                        value={mqttPort}
                        onChange={(e) => setMqttPort(e.target.value)}
                        placeholder="1883"
                        className="w-32"
                      />
                      <p className="text-xs text-muted-foreground">
                        Default: 1883
                      </p>
                    </div>
                  </div>

                  {settingsError && (
                    <p className="text-sm text-destructive">{settingsError}</p>
                  )}

                  <div className="flex items-center gap-3">
                    <Button onClick={saveSettings} disabled={settingsSaving} size="sm">
                      {settingsSaving ? (
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      ) : settingsSaved ? (
                        <Check className="h-4 w-4 mr-2" />
                      ) : null}
                      {settingsSaved ? "Saved" : "Save Settings"}
                    </Button>
                    {settingsSaved && (
                      <span className="text-sm text-muted-foreground">Settings saved successfully</span>
                    )}
                  </div>
                </div>
              ))}
            </div>}

            {/* GitHub Integration Section */}
            {canManageUsers && <div className="space-y-4">
              <button
                onClick={() => toggleSection('github')}
                className="flex items-center justify-between w-full text-left"
              >
                <div>
                  <h2 className="text-lg font-medium">GitHub Integration</h2>
                  <p className="text-sm text-muted-foreground">
                    Configure GitHub for backup synchronization
                  </p>
                </div>
                <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform duration-200 ${expandedSections.has('github') ? 'rotate-180' : ''}`} />
              </button>

              {expandedSections.has('github') && (settingsLoading ? (
                <div className="flex items-center justify-center h-20">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <div className="bg-card rounded-lg border border-border p-4 space-y-4">
                  {/* Enable toggle */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Github className="h-5 w-5 text-muted-foreground" />
                      <div>
                        <Label htmlFor="github-enabled" className="text-sm font-medium">
                          Enable GitHub Sync
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Push backups to a GitHub repository
                        </p>
                      </div>
                    </div>
                    <input
                      id="github-enabled"
                      type="checkbox"
                      checked={githubEnabled}
                      onChange={(e) => setGithubEnabled(e.target.checked)}
                      className="h-5 w-5"
                    />
                  </div>

                  {githubEnabled && (
                    <div className="space-y-4 pt-2 border-t border-border">
                      {/* Repository */}
                      <div className="space-y-2">
                        <Label htmlFor="github-repo">Repository</Label>
                        <Input
                          id="github-repo"
                          value={githubRepo}
                          onChange={(e) => setGithubRepo(e.target.value)}
                          placeholder="owner/repository"
                          className="max-w-md"
                        />
                        <p className="text-xs text-muted-foreground">
                          Format: owner/repo (e.g., myorg/network-backups)
                        </p>
                      </div>

                      {/* Token */}
                      <div className="space-y-2">
                        <Label htmlFor="github-token">Personal Access Token</Label>
                        <Input
                          id="github-token"
                          type="password"
                          value={githubToken}
                          onChange={(e) => setGithubToken(e.target.value)}
                          placeholder={githubTokenSet ? "Token is set (enter new token to change)" : "ghp_xxxx..."}
                          className="max-w-md"
                        />
                        <p className="text-xs text-muted-foreground">
                          Requires repo scope.{" "}
                          <a
                            href="https://github.com/settings/tokens/new?scopes=repo&description=rosctl-backup"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-foreground hover:underline inline-flex items-center gap-1"
                          >
                            Create token <ExternalLink className="h-3 w-3" />
                          </a>
                        </p>
                      </div>

                      {/* Test result */}
                      {githubTestResult && (
                        <div
                          className={`p-3 rounded-md text-sm ${
                            githubTestResult.success
                              ? "bg-secondary text-foreground"
                              : "bg-destructive/10 text-destructive"
                          }`}
                        >
                          {githubTestResult.message}
                        </div>
                      )}
                    </div>
                  )}

                  {githubError && (
                    <p className="text-sm text-destructive">{githubError}</p>
                  )}

                  <div className="flex items-center gap-3">
                    <Button onClick={saveGithubSettings} disabled={githubSaving} size="sm">
                      {githubSaving ? (
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      ) : githubSaved ? (
                        <Check className="h-4 w-4 mr-2" />
                      ) : null}
                      {githubSaved ? "Saved" : "Save GitHub Settings"}
                    </Button>
                    {githubEnabled && githubTokenSet && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={testGithubConnection}
                        disabled={githubTesting}
                      >
                        {githubTesting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                        Test Connection
                      </Button>
                    )}
                    {githubSaved && (
                      <span className="text-sm text-muted-foreground">Settings saved successfully</span>
                    )}
                  </div>
                </div>
              ))}
            </div>}

            {/* SNMP Health Check Section */}
            {canManageUsers && <div className="space-y-4">
              <button
                onClick={() => toggleSection('snmp')}
                className="flex items-center justify-between w-full text-left"
              >
                <div>
                  <h2 className="text-lg font-medium">SNMP Health Checks</h2>
                  <p className="text-sm text-muted-foreground">
                    Configure background health monitoring for direct-mode devices
                  </p>
                </div>
                <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform duration-200 ${expandedSections.has('snmp') ? 'rotate-180' : ''}`} />
              </button>

              {expandedSections.has('snmp') && (settingsLoading ? (
                <div className="flex items-center justify-center h-20">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <div className="bg-card rounded-lg border border-border p-4 space-y-4">
                  {/* Enable toggle */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Activity className="h-5 w-5 text-muted-foreground" />
                      <div>
                        <Label htmlFor="snmp-enabled" className="text-sm font-medium">
                          Enable SNMP Health Checks
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Periodically check device status via SNMP
                        </p>
                      </div>
                    </div>
                    <input
                      id="snmp-enabled"
                      type="checkbox"
                      checked={snmpEnabled}
                      onChange={(e) => setSnmpEnabled(e.target.checked)}
                      className="h-5 w-5"
                    />
                  </div>

                  {snmpEnabled && (
                    <div className="space-y-4 pt-2 border-t border-border">
                      {/* SNMP Version and Community */}
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-2">
                          <Label htmlFor="snmp-version">SNMP Version</Label>
                          <Select value={snmpVersion} onValueChange={setSnmpVersion}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="v1">SNMPv1</SelectItem>
                              <SelectItem value="v2c">SNMPv2c</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="snmp-community">Community String</Label>
                          <Input
                            id="snmp-community"
                            type="password"
                            value={snmpCommunity}
                            onChange={(e) => setSnmpCommunity(e.target.value)}
                            placeholder={snmpCommunitySet ? "Community set (enter new to change)" : "e.g., public"}
                            className="max-w-md"
                          />
                        </div>
                      </div>

                      {/* Port and Intervals */}
                      <div className="grid gap-4 sm:grid-cols-3">
                        <div className="space-y-2">
                          <Label htmlFor="snmp-port">SNMP Port</Label>
                          <Input
                            id="snmp-port"
                            value={snmpPort}
                            onChange={(e) => setSnmpPort(e.target.value)}
                            placeholder="161"
                            className="w-24"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="health-interval">Health Check Interval</Label>
                          <div className="flex items-center gap-2">
                            <Input
                              id="health-interval"
                              value={healthCheckInterval}
                              onChange={(e) => setHealthCheckInterval(e.target.value)}
                              placeholder="5"
                              className="w-20"
                            />
                            <span className="text-sm text-muted-foreground">minutes</span>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label>Ping cadence by role</Label>
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                            {(["router", "switch", "ap", "cpe", "oob", "other"] as PingRole[]).map((role) => (
                              <div key={role} className="space-y-1">
                                <span className="text-xs text-muted-foreground">{PING_ROLE_LABEL[role]}</span>
                                <div className="flex items-center gap-1">
                                  <Input
                                    id={`ping-${role}`}
                                    value={pingIntervals[role]}
                                    onChange={(e) => setPingIntervals((prev) => ({ ...prev, [role]: e.target.value }))}
                                    className="w-20"
                                    inputMode="numeric"
                                  />
                                  <span className="text-xs text-muted-foreground">s</span>
                                </div>
                              </div>
                            ))}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            How often each kind of direct-mode device is pinged (minimum 30 s). Core routers are watched
                            closely; hundreds of APs and CPEs need not be pinged every half minute. A device goes offline
                            after 3 consecutive failures (2 for APs and CPEs).
                          </p>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="agent-timeout">Agent Timeout</Label>
                          <div className="flex items-center gap-2">
                            <Input
                              id="agent-timeout"
                              value={agentTimeoutThreshold}
                              onChange={(e) => setAgentTimeoutThreshold(e.target.value)}
                              placeholder="2"
                              className="w-20"
                            />
                            <span className="text-sm text-muted-foreground">minutes</span>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Mark agent devices offline if no heartbeat
                          </p>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="firmware-min-version">Minimum RouterOS version</Label>
                          <Input
                            id="firmware-min-version"
                            value={firmwareMinVersion}
                            onChange={(e) => setFirmwareMinVersion(e.target.value)}
                            placeholder="7.20"
                            className="w-28"
                          />
                          <p className="text-xs text-muted-foreground">
                            Devices on an older release are flagged as needing an update. 7.20 accepts every 7.20.x and newer.
                          </p>
                        </div>
                      </div>

                      <p className="text-xs text-muted-foreground">
                        Devices with &quot;Use custom SNMP settings&quot; will override these defaults.
                      </p>
                    </div>
                  )}

                  {snmpError && (
                    <p className="text-sm text-destructive">{snmpError}</p>
                  )}

                  <div className="flex items-center gap-3">
                    <Button onClick={saveSnmpSettings} disabled={snmpSaving} size="sm">
                      {snmpSaving ? (
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      ) : snmpSaved ? (
                        <Check className="h-4 w-4 mr-2" />
                      ) : null}
                      {snmpSaved ? "Saved" : "Save SNMP Settings"}
                    </Button>
                    {snmpSaved && (
                      <span className="text-sm text-muted-foreground">Settings saved successfully</span>
                    )}
                  </div>
                </div>
              ))}
            </div>}

            {canManageUsers && <JustCallSettings />}

            {canManageUsers && <VikunjaSettings />}

            {/* NetBox Integration Section */}
            {canManageUsers && <div className="space-y-4">
              <button
                onClick={() => toggleSection('netbox')}
                className="flex items-center justify-between w-full text-left"
              >
                <div>
                  <h2 className="text-lg font-medium">NetBox Integration</h2>
                  <p className="text-sm text-muted-foreground">
                    Import devices from NetBox for adoption
                  </p>
                </div>
                <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform duration-200 ${expandedSections.has('netbox') ? 'rotate-180' : ''}`} />
              </button>

              {expandedSections.has('netbox') && (settingsLoading ? (
                <div className="flex items-center justify-center h-20">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <div className="bg-card rounded-lg border border-border p-4 space-y-4">
                  {/* Enable toggle */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Box className="h-5 w-5 text-muted-foreground" />
                      <div>
                        <Label htmlFor="netbox-enabled" className="text-sm font-medium">
                          Enable NetBox Sync
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Import devices from NetBox as pending devices
                        </p>
                      </div>
                    </div>
                    <input
                      id="netbox-enabled"
                      type="checkbox"
                      checked={netboxEnabled}
                      onChange={(e) => setNetboxEnabled(e.target.checked)}
                      className="h-5 w-5"
                    />
                  </div>

                  {netboxEnabled && (
                    <div className="space-y-4 pt-2 border-t border-border">
                      {/* URL and Token */}
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-2">
                          <Label htmlFor="netbox-url">NetBox URL</Label>
                          <Input
                            id="netbox-url"
                            value={netboxUrl}
                            onChange={(e) => setNetboxUrl(e.target.value)}
                            placeholder="https://netbox.example.com"
                          />
                          <p className="text-xs text-muted-foreground">
                            Base URL of your NetBox instance
                          </p>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="netbox-token">API Token</Label>
                          <Input
                            id="netbox-token"
                            type="password"
                            value={netboxToken}
                            onChange={(e) => setNetboxToken(e.target.value)}
                            placeholder={netboxTokenSet ? "Token is set (enter new to change)" : "Enter API token"}
                          />
                          <p className="text-xs text-muted-foreground">
                            NetBox API token with read access
                          </p>
                        </div>
                      </div>

                      {/* Filters */}
                      <div className="grid gap-4 sm:grid-cols-3">
                        <div className="space-y-2">
                          <Label htmlFor="netbox-status-filter">Status Filter</Label>
                          <Input
                            id="netbox-status-filter"
                            value={netboxStatusFilter}
                            onChange={(e) => setNetboxStatusFilter(e.target.value)}
                            placeholder="active"
                          />
                          <p className="text-xs text-muted-foreground">
                            Comma-separated statuses (e.g., active,planned)
                          </p>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="netbox-platform-filter">Platform Filter</Label>
                          <Input
                            id="netbox-platform-filter"
                            value={netboxPlatformFilter}
                            onChange={(e) => setNetboxPlatformFilter(e.target.value)}
                            placeholder="mikrotik,routeros"
                          />
                          <p className="text-xs text-muted-foreground">
                            Comma-separated platforms (optional)
                          </p>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="netbox-sync-interval">Sync Interval</Label>
                          <div className="flex items-center gap-2">
                            <Input
                              id="netbox-sync-interval"
                              value={netboxSyncInterval}
                              onChange={(e) => setNetboxSyncInterval(e.target.value)}
                              placeholder="30"
                              className="w-20"
                            />
                            <span className="text-sm text-muted-foreground">minutes</span>
                          </div>
                        </div>
                        <div className="space-y-2 md:col-span-2">
                          <div className="flex items-center justify-between gap-3 flex-wrap">
                            <Label>Role mapping</Label>
                            <Button type="button" variant="outline" size="sm" onClick={loadNetboxRoles} disabled={netboxRolesLoading}>
                              {netboxRolesLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                              Load roles from NetBox
                            </Button>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            NetBox role names become rosctl roles (Router / Switch / Access Point / CPE / Other). Names are
                            matched automatically by keywords; set a mapping here for anything that comes out as
                            &ldquo;Unassigned&rdquo; (e.g. an &ldquo;OOB-lte&rdquo; management box → Router). Saving re-classifies adopted
                            devices whose role was not set by hand.
                          </p>
                          {netboxRolesError && <p className="text-xs text-destructive">{netboxRolesError}</p>}
                          {(() => {
                            // Rows: every role NetBox knows (when loaded) plus any mapping key not among them
                            const names = Array.from(new Set([
                              ...netboxRoles.map((r) => r.name),
                              ...Object.keys(netboxRoleMap),
                            ])).sort((a, b) => a.localeCompare(b))
                            if (names.length === 0) {
                              return <p className="text-xs text-muted-foreground">Load roles from NetBox to pick a rosctl role for each.</p>
                            }
                            return (
                              <div className="rounded-md border border-border divide-y divide-border">
                                {names.map((name) => {
                                  const count = netboxRoles.find((r) => r.name === name)?.device_count
                                  const value = netboxRoleMap[name.toLowerCase()] ?? netboxRoleMap[name] ?? "auto"
                                  return (
                                    <div key={name} className="flex items-center justify-between gap-3 px-3 py-2">
                                      <div className="min-w-0 text-sm">
                                        <span className="font-medium">{name}</span>
                                        {typeof count === "number" && <span className="text-xs text-muted-foreground"> · {count} device{count === 1 ? "" : "s"}</span>}
                                      </div>
                                      <Select
                                        value={value}
                                        onValueChange={(v) => setNetboxRoleMap((prev) => {
                                          const next = { ...prev }
                                          delete next[name]
                                          delete next[name.toLowerCase()]
                                          if (v !== "auto") next[name.toLowerCase()] = v
                                          return next
                                        })}
                                      >
                                        <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="auto">Auto (by name)</SelectItem>
                                          {DEVICE_ROLES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                                        </SelectContent>
                                      </Select>
                                    </div>
                                  )
                                })}
                              </div>
                            )
                          })()}
                        </div>
                      </div>

                      {/* Default Credentials */}
                      <div className="space-y-2">
                        <Label className="text-sm font-medium">Default Credentials for Adopted Devices</Label>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <div className="space-y-2">
                            <Label htmlFor="netbox-api-cred" className="text-xs text-muted-foreground">
                              API Credentials
                            </Label>
                            <Select
                              value={netboxDefaultApiCredentialId || "_none"}
                              onValueChange={(v) => setNetboxDefaultApiCredentialId(v === "_none" ? "" : v)}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="None" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="_none">None</SelectItem>
                                {credentialSets
                                  .filter((c) => c.credential_type === "api")
                                  .map((cred) => (
                                    <SelectItem key={cred.id} value={String(cred.id)}>
                                      {cred.name}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="netbox-ssh-cred" className="text-xs text-muted-foreground">
                              SSH Credentials
                            </Label>
                            <Select
                              value={netboxDefaultSshCredentialId || "_none"}
                              onValueChange={(v) => setNetboxDefaultSshCredentialId(v === "_none" ? "" : v)}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="None" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="_none">None</SelectItem>
                                {credentialSets
                                  .filter((c) => c.credential_type === "ssh")
                                  .map((cred) => (
                                    <SelectItem key={cred.id} value={String(cred.id)}>
                                      {cred.name}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </div>

                      {/* Default Settings */}
                      <div className="flex items-center gap-6">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            id="netbox-snmp-enabled"
                            checked={netboxDefaultSnmpEnabled}
                            onChange={(e) => setNetboxDefaultSnmpEnabled(e.target.checked)}
                            className="h-4 w-4"
                          />
                          <Label htmlFor="netbox-snmp-enabled" className="text-sm font-normal">
                            Enable SNMP by default
                          </Label>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            id="netbox-terminal-enabled"
                            checked={netboxDefaultTerminalEnabled}
                            onChange={(e) => setNetboxDefaultTerminalEnabled(e.target.checked)}
                            className="h-4 w-4"
                          />
                          <Label htmlFor="netbox-terminal-enabled" className="text-sm font-normal">
                            Enable SSH terminal by default
                          </Label>
                        </div>
                      </div>

                      {/* Test/Fetch results */}
                      {netboxTestResult && (
                        <div
                          className={`p-3 rounded-md text-sm ${
                            netboxTestResult.success
                              ? "bg-secondary text-foreground"
                              : "bg-destructive/10 text-destructive"
                          }`}
                        >
                          {netboxTestResult.message}
                        </div>
                      )}
                      {netboxFetchResult && (
                        <div
                          className={`p-3 rounded-md text-sm ${
                            netboxFetchResult.success
                              ? "bg-secondary text-foreground"
                              : "bg-destructive/10 text-destructive"
                          }`}
                        >
                          {netboxFetchResult.message}
                        </div>
                      )}
                    </div>
                  )}

                  {netboxError && (
                    <p className="text-sm text-destructive">{netboxError}</p>
                  )}

                  <div className="flex items-center gap-3 flex-wrap">
                    <Button onClick={saveNetboxSettings} disabled={netboxSaving} size="sm">
                      {netboxSaving ? (
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      ) : netboxSaved ? (
                        <Check className="h-4 w-4 mr-2" />
                      ) : null}
                      {netboxSaved ? "Saved" : "Save NetBox Settings"}
                    </Button>
                    {netboxEnabled && netboxTokenSet && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={testNetboxConnection}
                          disabled={netboxTesting}
                        >
                          {netboxTesting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                          Test Connection
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={fetchNetboxDevices}
                          disabled={netboxFetching}
                        >
                          {netboxFetching ? (
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          ) : (
                            <RefreshCw className="h-4 w-4 mr-2" />
                          )}
                          Fetch Now
                        </Button>
                      </>
                    )}
                    {netboxSaved && (
                      <span className="text-sm text-muted-foreground">Settings saved successfully</span>
                    )}
                  </div>
                </div>
              ))}
            </div>}

            {/* Kea DHCP Integration Section */}
            {canManageUsers && <div className="space-y-4">
              <button
                onClick={() => toggleSection('kea')}
                className="flex items-center justify-between w-full text-left"
              >
                <div>
                  <h2 className="text-lg font-medium">Kea DHCP Integration</h2>
                  <p className="text-sm text-muted-foreground">
                    Discover access points and CPEs from Kea DHCP leases for adoption
                  </p>
                </div>
                <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform duration-200 ${expandedSections.has('kea') ? 'rotate-180' : ''}`} />
              </button>

              {expandedSections.has('kea') && (settingsLoading ? (
                <div className="flex items-center justify-center h-20">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <div className="bg-card rounded-lg border border-border p-4 space-y-4">
                  {/* Enable toggle */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Network className="h-5 w-5 text-muted-foreground" />
                      <div>
                        <Label htmlFor="kea-enabled" className="text-sm font-medium">
                          Enable Kea Lease Sync
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Leases whose hostname matches a pattern below appear as pending devices
                        </p>
                      </div>
                    </div>
                    <input
                      id="kea-enabled"
                      type="checkbox"
                      checked={keaEnabled}
                      onChange={(e) => setKeaEnabled(e.target.checked)}
                      className="h-5 w-5"
                    />
                  </div>

                  {keaEnabled && (
                    <div className="space-y-4 pt-2 border-t border-border">
                      {/* Connection */}
                      <div className="grid gap-4 sm:grid-cols-3">
                        <div className="space-y-2 sm:col-span-2">
                          <Label htmlFor="kea-url">Control Agent URL</Label>
                          <Input
                            id="kea-url"
                            value={keaUrl}
                            onChange={(e) => setKeaUrl(e.target.value)}
                            placeholder="http://kea.example.com:8000"
                          />
                          <p className="text-xs text-muted-foreground">
                            kea-ctrl-agent endpoint. Requires the lease_cmds hook in kea-dhcp4.
                          </p>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="kea-sync-interval">Sync Interval</Label>
                          <div className="flex items-center gap-2">
                            <Input
                              id="kea-sync-interval"
                              value={keaSyncInterval}
                              onChange={(e) => setKeaSyncInterval(e.target.value)}
                              placeholder="15"
                              className="w-20"
                            />
                            <span className="text-sm text-muted-foreground">minutes</span>
                          </div>
                        </div>
                      </div>

                      {/* Control Agent credentials (HTTP Basic) */}
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-2">
                          <Label htmlFor="kea-username">Username</Label>
                          <Input
                            id="kea-username"
                            value={keaUsername}
                            onChange={(e) => setKeaUsername(e.target.value)}
                            placeholder="admin"
                            autoComplete="off"
                          />
                          <p className="text-xs text-muted-foreground">HTTP Basic auth user for the Control Agent; leave empty if it is unauthenticated</p>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="kea-password">Password</Label>
                          <Input
                            id="kea-password"
                            type="password"
                            value={keaPassword}
                            onChange={(e) => setKeaPassword(e.target.value)}
                            placeholder={keaPasswordSet ? "Password is set (enter new to change)" : "Enter password"}
                            autoComplete="new-password"
                          />
                          <p className="text-xs text-muted-foreground">Stored encrypted, like the NetBox token</p>
                        </div>
                      </div>

                      {/* NetBox correlation: NetBox says what is an AP, Kea says where it is */}
                      <div className="space-y-3 p-3 rounded-md bg-secondary/40">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            id="kea-match-netbox"
                            checked={keaMatchNetbox}
                            onChange={(e) => setKeaMatchNetbox(e.target.checked)}
                            className="h-4 w-4"
                          />
                          <Label htmlFor="kea-match-netbox" className="text-sm font-medium">
                            Resolve addresses for NetBox access points
                          </Label>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Only active NetBox devices with the role below and no primary IP are looked up in Kea: the active
                          lease whose hostname equals the NetBox device name (or that name plus a DNS suffix) supplies the IP
                          for adoption, and the adopted device follows that lease when it moves. Other NetBox devices never trigger a Kea lookup, and Kea is
                          contacted only when something needs resolving.
                        </p>
                        {keaMatchNetbox && (
                          <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-2">
                              <Label htmlFor="kea-netbox-role">NetBox Access Point Role</Label>
                              {netboxRoles.length > 0 ? (
                                <Select
                                  value={keaNetboxRole}
                                  onValueChange={setKeaNetboxRole}
                                >
                                  <SelectTrigger id="kea-netbox-role">
                                    <SelectValue placeholder="Select the access point role" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {netboxRoles.map((r) => (
                                      <SelectItem key={r.id} value={r.name}>
                                        {r.name}{r.device_count !== null ? ` (${r.device_count})` : ""}
                                      </SelectItem>
                                    ))}
                                    {keaNetboxRole && !netboxRoles.some((r) => r.name === keaNetboxRole) && (
                                      <SelectItem value={keaNetboxRole}>{keaNetboxRole} (not in NetBox)</SelectItem>
                                    )}
                                  </SelectContent>
                                </Select>
                              ) : (
                                <Input
                                  id="kea-netbox-role"
                                  value={keaNetboxRole}
                                  onChange={(e) => setKeaNetboxRole(e.target.value)}
                                  placeholder="Access Point"
                                />
                              )}
                              <p className="text-xs text-muted-foreground">
                                Exact NetBox role name. Required — leaving it empty disables NetBox matching.
                              </p>
                            </div>
                            <div className="space-y-2">
                              <Label className="text-xs text-muted-foreground">&nbsp;</Label>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={loadNetboxRoles}
                                disabled={netboxRolesLoading || !netboxTokenSet}
                                title={!netboxTokenSet ? "Configure NetBox above first" : undefined}
                              >
                                {netboxRolesLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Box className="h-4 w-4 mr-2" />}
                                Load roles from NetBox
                              </Button>
                              {netboxRolesError && <p className="text-xs text-destructive">{netboxRolesError}</p>}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Per-site prefix usage for the Kea DHCP Leases page */}
                      <div className="space-y-3 p-3 rounded-md bg-secondary/40">
                        <Label className="text-sm font-medium">Kea DHCP Leases page</Label>
                        <p className="text-xs text-muted-foreground">
                          NetBox prefixes carrying this IPAM role (one CGNAT prefix per site) are measured against active Kea
                          leases on every sync and shown under <span className="text-foreground">Kea DHCP</span> in the sidebar.
                        </p>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <div className="space-y-2">
                            <Label htmlFor="kea-prefix-role">NetBox CGNAT Prefix Role</Label>
                            {netboxPrefixRoles.length > 0 ? (
                              <Select value={keaNetboxPrefixRole || "_none"} onValueChange={(v) => setKeaNetboxPrefixRole(v === "_none" ? "" : v)}>
                                <SelectTrigger id="kea-prefix-role">
                                  <SelectValue placeholder="Select the prefix role" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="_none">Disabled</SelectItem>
                                  {netboxPrefixRoles.map((r) => (
                                    <SelectItem key={r.id} value={r.slug}>
                                      {r.name}{r.device_count !== null ? ` (${r.device_count} prefixes)` : ""}
                                    </SelectItem>
                                  ))}
                                  {keaNetboxPrefixRole && !netboxPrefixRoles.some((r) => r.slug === keaNetboxPrefixRole) && (
                                    <SelectItem value={keaNetboxPrefixRole}>{keaNetboxPrefixRole} (not in NetBox)</SelectItem>
                                  )}
                                </SelectContent>
                              </Select>
                            ) : (
                              <Input
                                id="kea-prefix-role"
                                value={keaNetboxPrefixRole}
                                onChange={(e) => setKeaNetboxPrefixRole(e.target.value)}
                                placeholder="cgnat"
                                className="font-mono"
                              />
                            )}
                            <p className="text-xs text-muted-foreground">NetBox IPAM role slug; empty disables the page's data</p>
                          </div>
                          <div className="space-y-2">
                            <Label className="text-xs text-muted-foreground">&nbsp;</Label>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={loadNetboxPrefixRoles}
                              disabled={netboxPrefixRolesLoading || !netboxTokenSet}
                              title={!netboxTokenSet ? "Configure NetBox above first" : undefined}
                            >
                              {netboxPrefixRolesLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Box className="h-4 w-4 mr-2" />}
                              Load prefix roles from NetBox
                            </Button>
                            {netboxPrefixRolesError && <p className="text-xs text-destructive">{netboxPrefixRolesError}</p>}
                          </div>
                        </div>
                      </div>

                      {/* Pattern discovery for hosts that are not in NetBox */}
                      <div className="grid gap-4 sm:grid-cols-3">
                        <div className="space-y-2">
                          <Label htmlFor="kea-ap-pattern">Access Point Hostname Pattern</Label>
                          <Input
                            id="kea-ap-pattern"
                            value={keaApHostnamePattern}
                            onChange={(e) => setKeaApHostnamePattern(e.target.value)}
                            placeholder="\.AP\d+$"
                            className="font-mono"
                          />
                          <p className="text-xs text-muted-foreground">
                            Fallback for hosts not in NetBox: regex matches become pending access points
                          </p>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="kea-cpe-pattern">CPE Hostname Pattern</Label>
                          <Input
                            id="kea-cpe-pattern"
                            value={keaCpeHostnamePattern}
                            onChange={(e) => setKeaCpeHostnamePattern(e.target.value)}
                            placeholder="\.CPE\d+$"
                            className="font-mono"
                          />
                          <p className="text-xs text-muted-foreground">
                            Fallback for hosts not in NetBox: regex matches become pending CPEs
                          </p>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="kea-subnet-filter">Subnet Filter</Label>
                          <Input
                            id="kea-subnet-filter"
                            value={keaSubnetFilter}
                            onChange={(e) => setKeaSubnetFilter(e.target.value)}
                            placeholder="10.44.32.0/24, 7"
                          />
                          <p className="text-xs text-muted-foreground">
                            Comma-separated CIDRs or Kea subnet IDs (optional)
                          </p>
                        </div>
                      </div>

                      {/* Default Credentials */}
                      <div className="space-y-2">
                        <Label className="text-sm font-medium">Defaults for Adopted Devices</Label>
                        <div className="grid gap-4 sm:grid-cols-3">
                          <div className="space-y-2">
                            <Label htmlFor="kea-api-cred" className="text-xs text-muted-foreground">
                              API Credentials
                            </Label>
                            <Select
                              value={keaDefaultApiCredentialId || "_none"}
                              onValueChange={(v) => setKeaDefaultApiCredentialId(v === "_none" ? "" : v)}
                            >
                              <SelectTrigger id="kea-api-cred">
                                <SelectValue placeholder="None" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="_none">None</SelectItem>
                                {credentialSets
                                  .filter((c) => c.credential_type === "api")
                                  .map((cred) => (
                                    <SelectItem key={cred.id} value={String(cred.id)}>
                                      {cred.name}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="kea-ssh-cred" className="text-xs text-muted-foreground">
                              SSH Credentials
                            </Label>
                            <Select
                              value={keaDefaultSshCredentialId || "_none"}
                              onValueChange={(v) => setKeaDefaultSshCredentialId(v === "_none" ? "" : v)}
                            >
                              <SelectTrigger id="kea-ssh-cred">
                                <SelectValue placeholder="None" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="_none">None</SelectItem>
                                {credentialSets
                                  .filter((c) => c.credential_type === "ssh")
                                  .map((cred) => (
                                    <SelectItem key={cred.id} value={String(cred.id)}>
                                      {cred.name}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="kea-site" className="text-xs text-muted-foreground">
                              Site
                            </Label>
                            <Select
                              value={keaDefaultSiteId || "_none"}
                              onValueChange={(v) => setKeaDefaultSiteId(v === "_none" ? "" : v)}
                            >
                              <SelectTrigger id="kea-site">
                                <SelectValue placeholder="No site" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="_none">No site</SelectItem>
                                {sites.map((site) => (
                                  <SelectItem key={site.id} value={String(site.id)}>
                                    {site.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </div>

                      {/* Default Settings */}
                      <div className="flex items-center gap-6">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            id="kea-snmp-enabled"
                            checked={keaDefaultSnmpEnabled}
                            onChange={(e) => setKeaDefaultSnmpEnabled(e.target.checked)}
                            className="h-4 w-4"
                          />
                          <Label htmlFor="kea-snmp-enabled" className="text-sm font-normal">
                            Enable SNMP by default
                          </Label>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            id="kea-terminal-enabled"
                            checked={keaDefaultTerminalEnabled}
                            onChange={(e) => setKeaDefaultTerminalEnabled(e.target.checked)}
                            className="h-4 w-4"
                          />
                          <Label htmlFor="kea-terminal-enabled" className="text-sm font-normal">
                            Enable SSH terminal by default
                          </Label>
                        </div>
                      </div>

                      {/* Test/Fetch results */}
                      {keaTestResult && (
                        <div
                          className={`p-3 rounded-md text-sm ${
                            keaTestResult.success
                              ? "bg-secondary text-foreground"
                              : "bg-destructive/10 text-destructive"
                          }`}
                        >
                          {keaTestResult.message}
                        </div>
                      )}
                      {keaFetchResult && (
                        <div
                          className={`p-3 rounded-md text-sm ${
                            keaFetchResult.success
                              ? "bg-secondary text-foreground"
                              : "bg-destructive/10 text-destructive"
                          }`}
                        >
                          {keaFetchResult.message}
                        </div>
                      )}
                    </div>
                  )}

                  {keaError && (
                    <p className="text-sm text-destructive">{keaError}</p>
                  )}

                  <div className="flex items-center gap-3 flex-wrap">
                    <Button onClick={saveKeaSettings} disabled={keaSaving} size="sm">
                      {keaSaving ? (
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      ) : keaSaved ? (
                        <Check className="h-4 w-4 mr-2" />
                      ) : null}
                      {keaSaved ? "Saved" : "Save Kea Settings"}
                    </Button>
                    {keaEnabled && keaUrlSaved && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={testKeaConnection}
                          disabled={keaTesting}
                        >
                          {keaTesting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                          Test Connection
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={fetchKeaLeases}
                          disabled={keaFetching}
                        >
                          {keaFetching ? (
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          ) : (
                            <RefreshCw className="h-4 w-4 mr-2" />
                          )}
                          Fetch Now
                        </Button>
                      </>
                    )}
                    {keaSaved && (
                      <span className="text-sm text-muted-foreground">Settings saved successfully</span>
                    )}
                  </div>
                </div>
              ))}
            </div>}

            {/* Available Menus Section */}
            {canManageDevices && (
              <div className="space-y-4">
                <button
                  onClick={() => toggleSection('menus')}
                  className="flex items-center justify-between w-full text-left"
                >
                  <div>
                    <h2 className="text-lg font-medium">Available Menus</h2>
                    <p className="text-sm text-muted-foreground">
                      {getEnabledMenuCount()} of {navItems.length} menus enabled
                    </p>
                  </div>
                  <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform duration-200 ${expandedSections.has('menus') ? 'rotate-180' : ''}`} />
                </button>

                {expandedSections.has('menus') && (settingsLoading ? (
                  <div className="flex items-center justify-center h-20">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <div className="bg-card rounded-lg border border-border p-4 space-y-5">
                    {/* Header */}
                    <div className="flex items-center justify-between pb-4 border-b border-border">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-lg bg-muted/50 flex items-center justify-center">
                          <LayoutGrid className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <div>
                          <p className="text-sm font-medium">
                            Device Sidebar Configuration
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Hidden menus won&apos;t appear when viewing any device
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={enableAllMenus}
                          disabled={visibleMenus.length === 0}
                          className="text-xs h-8"
                        >
                          Enable All
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={disableAllMenus}
                          disabled={getEnabledMenuCount() === 0}
                          className="text-xs h-8"
                        >
                          Disable All
                        </Button>
                      </div>
                    </div>

                    {/* Menu Categories */}
                    <div className="space-y-5">
                      {MENU_CATEGORIES.map((category) => (
                        <div key={category.name}>
                          <div className="flex items-center gap-2 mb-3">
                            <h3 className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                              {category.name}
                            </h3>
                            <div className="flex-1 h-px bg-border" />
                            <span className="text-[10px] text-muted-foreground/60">
                              {category.menuIds.filter(id => isMenuEnabled(id)).length}/{category.menuIds.length}
                            </span>
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                            {category.menuIds.map((menuId) => {
                              const menuItem = navItems.find(item => item.id === menuId)
                              if (!menuItem) return null
                              const isEnabled = isMenuEnabled(menuId)
                              const MenuIcon = menuItem.icon
                              return (
                                <label
                                  key={menuId}
                                  className={`
                                    group flex items-center gap-3 p-2.5 rounded-lg cursor-pointer
                                    border transition-all duration-150
                                    ${isEnabled
                                      ? 'border-border bg-muted/30 hover:bg-muted/50'
                                      : 'border-transparent bg-muted/10 hover:bg-muted/20 opacity-60'
                                    }
                                  `}
                                >
                                  <div className={`
                                    h-8 w-8 rounded-md flex items-center justify-center flex-shrink-0
                                    transition-colors duration-150
                                    ${isEnabled
                                      ? 'bg-foreground/5 text-foreground'
                                      : 'bg-muted/50 text-muted-foreground'
                                    }
                                  `}>
                                    <MenuIcon className="h-4 w-4" />
                                  </div>
                                  <span className={`text-sm flex-1 ${isEnabled ? 'text-foreground' : 'text-muted-foreground'}`}>
                                    {menuItem.label}
                                  </span>
                                  <input
                                    type="checkbox"
                                    checked={isEnabled}
                                    onChange={() => toggleMenuVisibility(menuId)}
                                    className="h-4 w-4 rounded border-border accent-foreground"
                                  />
                                </label>
                              )
                            })}
                          </div>
                        </div>
                      ))}
                    </div>

                    {menusError && (
                      <p className="text-sm text-destructive">{menusError}</p>
                    )}

                    {/* Footer */}
                    <div className="flex items-center justify-between pt-4 border-t border-border">
                      <p className="text-xs text-muted-foreground">
                        Changes apply to all users viewing devices
                      </p>
                      <div className="flex items-center gap-3">
                        {menusSaved && (
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <Check className="h-3 w-3" />
                            Saved
                          </span>
                        )}
                        <Button onClick={saveMenusSettings} disabled={menusSaving} size="sm">
                          {menusSaving ? (
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          ) : null}
                          Save Changes
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Saved Credentials Section */}
            {canManageUsers && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <button
                    onClick={() => toggleSection('credentials')}
                    className="flex items-center gap-2 text-left"
                  >
                    <div>
                      <h2 className="text-lg font-medium">Saved Credentials</h2>
                      <p className="text-sm text-muted-foreground">
                        {credentialSets.length} credential set{credentialSets.length !== 1 ? "s" : ""} saved
                      </p>
                    </div>
                    <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform duration-200 ${expandedSections.has('credentials') ? 'rotate-180' : ''}`} />
                  </button>
                  {expandedSections.has('credentials') && (
                    <Button onClick={() => setIsCreateCredentialOpen(true)} size="sm">
                      <Plus className="h-4 w-4 mr-1" />
                      Add Credentials
                    </Button>
                  )}
                </div>

                {expandedSections.has('credentials') && (credentialsLoading ? (
                  <div className="flex items-center justify-center h-20">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : credentialSets.length === 0 ? (
                  <div className="bg-card rounded-lg border border-border p-6 text-center">
                    <Key className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
                    <p className="text-muted-foreground">No saved credentials</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      Save credentials here to quickly add devices
                    </p>
                  </div>
                ) : (
                  <div className="bg-card rounded-lg border border-border overflow-hidden">
                    <table className="w-full">
                      <thead>
                        <tr className="border-b border-border bg-muted/30">
                          <th className="text-left p-3 text-xs font-medium text-muted-foreground">Name</th>
                          <th className="text-left p-3 text-xs font-medium text-muted-foreground">Username</th>
                          <th className="text-left p-3 text-xs font-medium text-muted-foreground">Type</th>
                          <th className="text-right p-3 text-xs font-medium text-muted-foreground">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {credentialSets.map((cred) => (
                          <tr key={cred.id} className="border-b border-border last:border-0 hover:bg-muted/20">
                            <td className="p-3">
                              <span className="text-sm font-medium">{cred.name}</span>
                              {cred.description && (
                                <p className="text-xs text-muted-foreground">{cred.description}</p>
                              )}
                            </td>
                            <td className="p-3 text-sm">{cred.username}</td>
                            <td className="p-3">
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                                {cred.credential_type.toUpperCase()}
                              </span>
                            </td>
                            <td className="p-3 text-right">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setSelectedCredential(cred)
                                  setIsDeleteCredentialOpen(true)
                                }}
                                className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}

            {/* Permission Sets Section */}
            {canManageUsers && (
              <div className="space-y-4">
                <button
                  onClick={() => toggleSection('permissions')}
                  className="flex items-center justify-between w-full text-left"
                >
                  <div>
                    <h2 className="text-lg font-medium">Permission Sets</h2>
                    <p className="text-sm text-muted-foreground">
                      Create and manage granular permission profiles
                    </p>
                  </div>
                  <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform duration-200 ${expandedSections.has('permissions') ? 'rotate-180' : ''}`} />
                </button>

                {expandedSections.has('permissions') && <PermissionSetsSection />}
              </div>
            )}

            {/* User Management Section */}
            {canManageUsers ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <button
                    onClick={() => toggleSection('users')}
                    className="flex items-center gap-2 text-left"
                  >
                    <div>
                      <h2 className="text-lg font-medium">User Management</h2>
                      <p className="text-sm text-muted-foreground">
                        {users.length} user{users.length !== 1 ? "s" : ""} registered
                      </p>
                    </div>
                    <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform duration-200 ${expandedSections.has('users') ? 'rotate-180' : ''}`} />
                  </button>
                  {expandedSections.has('users') && (
                    <Button onClick={openCreateDialog} size="sm">
                      <Plus className="h-4 w-4 mr-1" />
                      Add User
                    </Button>
                  )}
                </div>

                {expandedSections.has('users') && (loading ? (
                  <div className="flex items-center justify-center h-32">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  </div>
                ) : error ? (
                  <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4">
                    <p className="text-destructive text-sm">{error}</p>
                  </div>
                ) : (
                  <div className="bg-card rounded-lg border border-border overflow-hidden">
                    <table className="w-full">
                      <thead>
                        <tr className="border-b border-border bg-muted/30">
                          <th className="text-left p-3 text-xs font-medium text-muted-foreground">User</th>
                          <th className="text-left p-3 text-xs font-medium text-muted-foreground">Role</th>
                          <th className="text-left p-3 text-xs font-medium text-muted-foreground">Status</th>
                          <th className="text-left p-3 text-xs font-medium text-muted-foreground">Created</th>
                          <th className="text-right p-3 text-xs font-medium text-muted-foreground">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {users.map((user) => (
                          <tr key={user.id} className="border-b border-border last:border-0 hover:bg-muted/20">
                            <td className="p-3">
                              <div className="flex items-center gap-3">
                                <div className="h-8 w-8 rounded-full bg-foreground/10 flex items-center justify-center">
                                  <span className="text-xs font-medium">
                                    {user.username.charAt(0).toUpperCase()}
                                  </span>
                                </div>
                                <div>
                                  <p className="text-sm font-medium">{user.username}</p>
                                  <p className="text-xs text-muted-foreground">{user.email || "No email"}</p>
                                </div>
                              </div>
                            </td>
                            <td className="p-3">
                              <div className="flex flex-col gap-0.5">
                                <div className="flex items-center gap-2">
                                  {getRoleIcon(user.role)}
                                  <span className="text-sm">{roleLabels[user.role]}</span>
                                </div>
                                {user.permission_set && (
                                  <span className="text-xs text-muted-foreground pl-6">
                                    {user.permission_set.name}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="p-3">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                                  user.is_active
                                    ? "bg-secondary text-foreground"
                                    : "bg-muted text-muted-foreground"
                                }`}
                              >
                                {user.is_active ? "Active" : "Inactive"}
                              </span>
                            </td>
                            <td className="p-3">
                              <span className="text-sm text-muted-foreground">
                                {new Date(user.created_at).toLocaleDateString()}
                              </span>
                            </td>
                            <td className="p-3 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => openEditDialog(user)}
                                  className="h-8 w-8 p-0"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                {user.id !== currentUser?.id && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => openDeleteDialog(user)}
                                    className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-card rounded-lg border border-border p-6 text-center">
                <Shield className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
                <p className="text-muted-foreground">
                  You don&apos;t have permission to manage users.
                </p>
                <p className="text-sm text-muted-foreground mt-1">
                  Contact a superuser to get elevated access.
                </p>
              </div>
            )}

            {/* System Logs Section */}
            <div className="space-y-4">
              <button
                onClick={() => toggleSection('logs')}
                className="flex items-center justify-between w-full text-left"
              >
                <div>
                  <h2 className="text-lg font-medium">System Logs</h2>
                  <p className="text-sm text-muted-foreground">
                    View system activity and event logs
                  </p>
                </div>
                <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform duration-200 ${expandedSections.has('logs') ? 'rotate-180' : ''}`} />
              </button>

              {expandedSections.has('logs') && <SettingsLogsSection />}
            </div>

            {/* Build Info */}
            {buildVersion && (
              <div className="border-t border-border pt-4 pb-8">
                <div className="flex items-center gap-4 text-xs text-muted-foreground/60">
                  <span>rosctl v{buildVersion.version}</span>
                  <span className="text-muted-foreground/30">|</span>
                  <span>Commit {buildVersion.commit}</span>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Create User Dialog */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add New User</DialogTitle>
            <DialogDescription>
              Create a new user account with specific role permissions.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="username">Username</Label>
              <Input
                id="username"
                value={formUsername}
                onChange={(e) => setFormUsername(e.target.value)}
                placeholder="Enter username"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email (optional)</Label>
              <Input
                id="email"
                type="email"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                placeholder="user@example.com"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                value={formPassword}
                onChange={(e) => setFormPassword(e.target.value)}
                placeholder="Enter password"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="role">Role</Label>
              <Select value={formRole} onValueChange={(v) => setFormRole(v as UserRole)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["superuser", "admin", "viewer"] as UserRole[]).map((role) => (
                    <SelectItem key={role} value={role}>
                      <div className="flex items-center gap-2">
                        {getRoleIcon(role)}
                        <div>
                          <span>{roleLabels[role]}</span>
                          <span className="text-xs text-muted-foreground ml-2">
                            {roleDescriptions[role]}
                          </span>
                        </div>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {formError && (
              <p className="text-sm text-destructive">{formError}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={formLoading || !formUsername || !formPassword}>
              {formLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Create User
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit User Dialog */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit User</DialogTitle>
            <DialogDescription>
              Update user account details and permissions.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-username">Username</Label>
              <Input
                id="edit-username"
                value={formUsername}
                onChange={(e) => setFormUsername(e.target.value)}
                placeholder="Enter username"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-email">Email (optional)</Label>
              <Input
                id="edit-email"
                type="email"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                placeholder="user@example.com"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-password">New Password (leave blank to keep current)</Label>
              <Input
                id="edit-password"
                type="password"
                value={formPassword}
                onChange={(e) => setFormPassword(e.target.value)}
                placeholder="Enter new password"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-role">Role</Label>
              <Select
                value={formRole}
                onValueChange={(v) => setFormRole(v as UserRole)}
                disabled={selectedUser?.id === currentUser?.id}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["superuser", "admin", "viewer"] as UserRole[]).map((role) => (
                    <SelectItem key={role} value={role}>
                      <div className="flex items-center gap-2">
                        {getRoleIcon(role)}
                        <span>{roleLabels[role]}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedUser?.id === currentUser?.id && (
                <p className="text-xs text-muted-foreground">You cannot change your own role</p>
              )}
            </div>
            {/* Permission Set - only show for admin/viewer roles */}
            {formRole !== "superuser" && (
              <div className="space-y-2">
                <Label htmlFor="edit-permission-set">Permission Set</Label>
                <Select
                  value={formPermissionSetId ? String(formPermissionSetId) : "_none"}
                  onValueChange={(v) => setFormPermissionSetId(v === "_none" ? null : parseInt(v))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Use role defaults" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_none">Use role defaults</SelectItem>
                    {permissionSets.map((set) => (
                      <SelectItem key={set.id} value={String(set.id)}>
                        {set.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {formRole === "admin"
                    ? "Admin users have full permissions by default. Assign a permission set to restrict access."
                    : "Viewer users have no write permissions by default. Assign a permission set to grant specific access."
                  }
                </p>
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="edit-active"
                checked={formIsActive}
                onChange={(e) => setFormIsActive(e.target.checked)}
                disabled={selectedUser?.id === currentUser?.id}
                className="h-4 w-4"
              />
              <Label htmlFor="edit-active" className="text-sm font-normal">
                Account is active
              </Label>
            </div>
            {formError && (
              <p className="text-sm text-destructive">{formError}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleUpdate} disabled={formLoading || !formUsername}>
              {formLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete User</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete the user &quot;{selectedUser?.username}&quot;?
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Create Credential Dialog */}
      <Dialog open={isCreateCredentialOpen} onOpenChange={setIsCreateCredentialOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Saved Credentials</DialogTitle>
            <DialogDescription>
              Save credentials to quickly use when adding devices.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="cred-name">Name</Label>
              <Input
                id="cred-name"
                value={credentialName}
                onChange={(e) => setCredentialName(e.target.value)}
                placeholder="e.g., Main Admin, Read-Only"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cred-type">Type</Label>
              <Select value={credentialType} onValueChange={(v) => setCredentialType(v as "api" | "ssh")}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="api">API Credentials</SelectItem>
                  <SelectItem value="ssh">SSH Credentials</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="cred-username">Username</Label>
              <Input
                id="cred-username"
                value={credentialUsername}
                onChange={(e) => setCredentialUsername(e.target.value)}
                placeholder="admin"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cred-password">Password</Label>
              <Input
                id="cred-password"
                type="password"
                value={credentialPassword}
                onChange={(e) => setCredentialPassword(e.target.value)}
                placeholder="Enter password"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cred-desc">Description (optional)</Label>
              <Input
                id="cred-desc"
                value={credentialDescription}
                onChange={(e) => setCredentialDescription(e.target.value)}
                placeholder="e.g., Full access credentials for production"
              />
            </div>
            {credentialError && (
              <p className="text-sm text-destructive">{credentialError}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateCredentialOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleCreateCredential}
              disabled={credentialSaving || !credentialName || !credentialUsername || !credentialPassword}
            >
              {credentialSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save Credentials
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Credential Confirmation */}
      <AlertDialog open={isDeleteCredentialOpen} onOpenChange={setIsDeleteCredentialOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Credentials</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete &quot;{selectedCredential?.name}&quot;?
              This will not affect devices already using these credentials.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteCredential} className="bg-destructive hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
