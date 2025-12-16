# rosctl Agent for RouterOS
# Connects to rosctl controller via MQTT (telemetry) and HTTP (commands)
#
# Requirements:
# - RouterOS 7.x with /iot package installed
# - Network connectivity to rosctl controller
#
# Architecture:
# - MQTT: Used for heartbeat telemetry and command responses
# - HTTP: Used for polling pending commands (via /tool/fetch)
#
# Installation:
# 1. Copy this script to the router
# 2. Set the global variables below
# 3. Run: /system script run rosctl-agent-setup

# ===================== CONFIGURATION =====================
# Set these before running setup
:global rosctlBroker "your-controller-ip"
:global rosctlBrokerPort 1883
:global rosctlApiUrl "http://your-controller-ip:8000"
:global rosctlEnrollmentKey "enroll_your_key_here"
:global rosctlOrgId "default"
:global rosctlHeartbeatInterval "00:00:30"
:global rosctlPollInterval "00:00:03"

# ===================== INTERNAL STATE =====================
:global rosctlDeviceId
:global rosctlDeviceToken
:global rosctlAdopted false
:global rosctlConnected false

# ===================== HELPER FUNCTIONS =====================

# Get system serial number
:global rosctlGetSerial do={
    :local serial [/system routerboard get serial-number]
    :if ([:len $serial] = 0) do={
        :set serial [/system resource get board-name]
    }
    :return $serial
}

# Get system identity
:global rosctlGetIdentity do={
    :return [/system identity get name]
}

# Build system info JSON for heartbeat
:global rosctlBuildSystemInfo do={
    :global rosctlGetSerial
    :global rosctlGetIdentity

    :local serial [$rosctlGetSerial]
    :local identity [$rosctlGetIdentity]
    :local board [/system resource get board-name]
    :local version [/system resource get version]
    :local arch [/system resource get architecture-name]
    :local uptime [/system resource get uptime]
    :local cpuLoad [/system resource get cpu-load]
    :local freeMemory [/system resource get free-memory]
    :local totalMemory [/system resource get total-memory]
    :local freeHdd [/system resource get free-hdd-space]
    :local totalHdd [/system resource get total-hdd-space]

    :local json "{"
    :set json ($json . "\"serial\":\"" . $serial . "\",")
    :set json ($json . "\"identity\":\"" . $identity . "\",")
    :set json ($json . "\"board\":\"" . $board . "\",")
    :set json ($json . "\"version\":\"" . $version . "\",")
    :set json ($json . "\"architecture\":\"" . $arch . "\",")
    :set json ($json . "\"uptime\":\"" . $uptime . "\",")
    :set json ($json . "\"cpu_load\":" . $cpuLoad . ",")
    :set json ($json . "\"memory_free\":" . $freeMemory . ",")
    :set json ($json . "\"memory_total\":" . $totalMemory . ",")
    :set json ($json . "\"hdd_free\":" . $freeHdd . ",")
    :set json ($json . "\"hdd_total\":" . $totalHdd . ",")

    # Collect interfaces
    :local ifaceJson "["
    :local ifaceFirst true
    :foreach iface in=[/interface find] do={
        :local ifName [/interface get $iface name]
        :local ifType [/interface get $iface type]
        :local ifDisabled [/interface get $iface disabled]
        :local ifRunning [/interface get $iface running]
        :local ifMac ""
        :do { :set ifMac [/interface get $iface mac-address] } on-error={}

        :if ($ifaceFirst = false) do={ :set ifaceJson ($ifaceJson . ",") }
        :set ifaceFirst false

        :set ifaceJson ($ifaceJson . "{")
        :set ifaceJson ($ifaceJson . "\"name\":\"" . $ifName . "\",")
        :set ifaceJson ($ifaceJson . "\"type\":\"" . $ifType . "\",")
        :set ifaceJson ($ifaceJson . "\"disabled\":" . $ifDisabled . ",")
        :set ifaceJson ($ifaceJson . "\"running\":" . $ifRunning)
        :if ([:len $ifMac] > 0) do={
            :set ifaceJson ($ifaceJson . ",\"mac\":\"" . $ifMac . "\"")
        }
        :set ifaceJson ($ifaceJson . "}")
    }
    :set ifaceJson ($ifaceJson . "]")
    :set json ($json . "\"interfaces\":" . $ifaceJson . ",")

    # Collect IP addresses
    :local ipJson "["
    :local ipFirst true
    :foreach addr in=[/ip address find] do={
        :local ipAddr [/ip address get $addr address]
        :local ipIface [/ip address get $addr interface]
        :local ipDisabled [/ip address get $addr disabled]
        :local ipNetwork [/ip address get $addr network]

        :if ($ipFirst = false) do={ :set ipJson ($ipJson . ",") }
        :set ipFirst false

        :set ipJson ($ipJson . "{")
        :set ipJson ($ipJson . "\"address\":\"" . $ipAddr . "\",")
        :set ipJson ($ipJson . "\"interface\":\"" . $ipIface . "\",")
        :set ipJson ($ipJson . "\"network\":\"" . $ipNetwork . "\",")
        :set ipJson ($ipJson . "\"disabled\":" . $ipDisabled)
        :set ipJson ($ipJson . "}")
    }
    :set ipJson ($ipJson . "]")
    :set json ($json . "\"ip_addresses\":" . $ipJson . ",")

    # Collect routes (limit to 50)
    :local routeJson "["
    :local routeFirst true
    :local routeCount 0
    :foreach route in=[/ip route find] do={
        :if ($routeCount < 50) do={
            :local rtDst [/ip route get $route dst-address]
            :local rtGw ""
            :do { :set rtGw [/ip route get $route gateway] } on-error={}
            :local rtDistance [/ip route get $route distance]
            :local rtActive [/ip route get $route active]

            :if ($routeFirst = false) do={ :set routeJson ($routeJson . ",") }
            :set routeFirst false

            :set routeJson ($routeJson . "{")
            :set routeJson ($routeJson . "\"dst\":\"" . $rtDst . "\",")
            :set routeJson ($routeJson . "\"gateway\":\"" . $rtGw . "\",")
            :set routeJson ($routeJson . "\"distance\":" . $rtDistance . ",")
            :set routeJson ($routeJson . "\"active\":" . $rtActive)
            :set routeJson ($routeJson . "}")

            :set routeCount ($routeCount + 1)
        }
    }
    :set routeJson ($routeJson . "]")
    :set json ($json . "\"routes\":" . $routeJson . ",")

    # Collect DHCP server leases count
    :local leaseCount 0
    :do { :set leaseCount [:len [/ip dhcp-server lease find]] } on-error={}
    :set json ($json . "\"dhcp_lease_count\":" . $leaseCount . ",")

    # Collect firewall rule counts
    :local filterCount 0
    :local natCount 0
    :local mangleCount 0
    :do { :set filterCount [:len [/ip firewall filter find]] } on-error={}
    :do { :set natCount [:len [/ip firewall nat find]] } on-error={}
    :do { :set mangleCount [:len [/ip firewall mangle find]] } on-error={}
    :set json ($json . "\"firewall\":{")
    :set json ($json . "\"filter_rules\":" . $filterCount . ",")
    :set json ($json . "\"nat_rules\":" . $natCount . ",")
    :set json ($json . "\"mangle_rules\":" . $mangleCount)
    :set json ($json . "}")

    :set json ($json . "}")

    :return $json
}

# ===================== MQTT SETUP =====================

# Configure MQTT broker connection
:global rosctlSetupMqtt do={
    :global rosctlBroker
    :global rosctlBrokerPort
    :global rosctlGetSerial

    :local serial [$rosctlGetSerial]
    :local clientId ("rosctl-" . $serial)

    # Remove existing broker if present
    :do {
        /iot mqtt brokers remove [find name="rosctl"]
    } on-error={}

    # Add MQTT broker
    /iot mqtt brokers add \
        name="rosctl" \
        address=$rosctlBroker \
        port=$rosctlBrokerPort \
        client-id=$clientId \
        auto-connect=yes \
        keep-alive=30

    :log info "rosctl: MQTT broker configured - $rosctlBroker:$rosctlBrokerPort"
    :return true
}

# ===================== REGISTRATION =====================

# Send registration request to controller
:global rosctlRegister do={
    :global rosctlBroker
    :global rosctlEnrollmentKey
    :global rosctlOrgId
    :global rosctlGetSerial
    :global rosctlBuildSystemInfo

    :local serial [$rosctlGetSerial]
    :local sysInfo [$rosctlBuildSystemInfo]

    :local payload "{"
    :set payload ($payload . "\"enrollment_key\":\"" . $rosctlEnrollmentKey . "\",")
    :set payload ($payload . "\"system\":" . $sysInfo)
    :set payload ($payload . "}")

    :log info "rosctl: Registering device - serial: $serial"

    # Inline topic expression to avoid :local variable issue with /iot mqtt
    /iot mqtt publish broker="rosctl" topic=("rosctl/" . $rosctlOrgId . "/pending/" . $serial) message=$payload qos=1

    :return true
}

# ===================== HEARTBEAT =====================

# Send heartbeat to controller via MQTT
:global rosctlHeartbeat do={
    :global rosctlOrgId
    :global rosctlDeviceId
    :global rosctlAdopted
    :global rosctlGetSerial
    :global rosctlBuildSystemInfo

    :if ($rosctlAdopted != true) do={
        :return false
    }

    :local deviceId $rosctlDeviceId
    :if ([:len $deviceId] = 0) do={
        :set deviceId [$rosctlGetSerial]
    }

    :local topic ("rosctl/" . $rosctlOrgId . "/devices/" . $deviceId . "/status")
    :local sysInfo [$rosctlBuildSystemInfo]

    :local payload "{"
    :set payload ($payload . "\"type\":\"heartbeat\",")
    :set payload ($payload . "\"ts\":\"" . [/system clock get date] . " " . [/system clock get time] . "\",")
    :set payload ($payload . "\"system\":" . $sysInfo)
    :set payload ($payload . "}")

    /iot mqtt publish broker="rosctl" topic=$topic message=$payload qos=0

    :return true
}

# ===================== COMMAND POLLING (HTTP) =====================

# Poll for pending commands via HTTP
:global rosctlPollCommands do={
    :global rosctlApiUrl
    :global rosctlDeviceToken
    :global rosctlAdopted
    :global rosctlGetSerial
    :global rosctlExecuteCommand

    :if ($rosctlAdopted != true) do={
        :return false
    }

    :local serial [$rosctlGetSerial]
    :local url ($rosctlApiUrl . "/api/v1/agent/poll/" . $serial)

    # Add token if we have one
    :if ([:len $rosctlDeviceToken] > 0) do={
        :set url ($url . "?token=" . $rosctlDeviceToken)
    }

    # Fetch pending command
    :local result ""
    :do {
        /tool/fetch url=$url mode=http output=user as-value do={
            :set result $data
        }
    } on-error={
        :log debug "rosctl: Poll failed - connection error"
        :return false
    }

    # Check if we got a command (format: CMD_ID|TYPE|COMMAND)
    :if ([:len $result] > 0 && [:find $result "|"] > 0) do={
        :local firstPipe [:find $result "|"]
        :local cmdId [:pick $result 0 $firstPipe]

        :local remainder [:pick $result ($firstPipe + 1) [:len $result]]
        :local secondPipe [:find $remainder "|"]
        :local cmdType [:pick $remainder 0 $secondPipe]
        :local command [:pick $remainder ($secondPipe + 1) [:len $remainder]]

        :log info "rosctl: Received command $cmdId type=$cmdType"

        # Execute the command
        [$rosctlExecuteCommand $cmdId $cmdType $command]
    }

    :return true
}

# Fetch data as JSON for a resource path
:global rosctlFetchData do={
    :local resource $1
    :local json "["
    :local first true

    # Handle different resource types
    :if ($resource = "/interface") do={
        :foreach i in=[/interface find] do={
            :if ($first = false) do={ :set json ($json . ",") }
            :set first false
            :local n [/interface get $i name]
            :local t [/interface get $i type]
            :local d [/interface get $i disabled]
            :local r [/interface get $i running]
            :local m ""
            :do { :set m [/interface get $i mac-address] } on-error={}
            :local mtu ""
            :do { :set mtu [/interface get $i mtu] } on-error={}
            :local c ""
            :do { :set c [/interface get $i comment] } on-error={}
            :set json ($json . "{\"name\":\"" . $n . "\",\"type\":\"" . $t . "\",\"disabled\":" . $d . ",\"running\":" . $r)
            :if ([:len $m] > 0) do={ :set json ($json . ",\"mac_address\":\"" . $m . "\"") }
            :if ([:len $mtu] > 0) do={ :set json ($json . ",\"mtu\":\"" . $mtu . "\"") }
            :if ([:len $c] > 0) do={ :set json ($json . ",\"comment\":\"" . $c . "\"") }
            :set json ($json . "}")
        }
    }
    :if ($resource = "/ip/address") do={
        :foreach i in=[/ip address find] do={
            :if ($first = false) do={ :set json ($json . ",") }
            :set first false
            :local addr [/ip address get $i address]
            :local iface [/ip address get $i interface]
            :local net [/ip address get $i network]
            :local d [/ip address get $i disabled]
            :local c ""
            :do { :set c [/ip address get $i comment] } on-error={}
            :set json ($json . "{\"address\":\"" . $addr . "\",\"interface\":\"" . $iface . "\",\"network\":\"" . $net . "\",\"disabled\":" . $d)
            :if ([:len $c] > 0) do={ :set json ($json . ",\"comment\":\"" . $c . "\"") }
            :set json ($json . "}")
        }
    }
    :if ($resource = "/ip/route") do={
        :local count 0
        :foreach i in=[/ip route find] do={
            :if ($count < 100) do={
                :if ($first = false) do={ :set json ($json . ",") }
                :set first false
                :local dst [/ip route get $i dst-address]
                :local gw ""
                :do { :set gw [/ip route get $i gateway] } on-error={}
                :local dist [/ip route get $i distance]
                :local act [/ip route get $i active]
                :local c ""
                :do { :set c [/ip route get $i comment] } on-error={}
                :set json ($json . "{\"dst_address\":\"" . $dst . "\",\"gateway\":\"" . $gw . "\",\"distance\":" . $dist . ",\"active\":" . $act)
                :if ([:len $c] > 0) do={ :set json ($json . ",\"comment\":\"" . $c . "\"") }
                :set json ($json . "}")
                :set count ($count + 1)
            }
        }
    }
    :if ($resource = "/ip/arp") do={
        :foreach i in=[/ip arp find] do={
            :if ($first = false) do={ :set json ($json . ",") }
            :set first false
            :local addr [/ip arp get $i address]
            :local mac [/ip arp get $i mac-address]
            :local iface [/ip arp get $i interface]
            :local dyn [/ip arp get $i dynamic]
            :set json ($json . "{\"address\":\"" . $addr . "\",\"mac_address\":\"" . $mac . "\",\"interface\":\"" . $iface . "\",\"dynamic\":" . $dyn . "}")
        }
    }
    :if ($resource = "/ip/dhcp-server/lease") do={
        :foreach i in=[/ip dhcp-server lease find] do={
            :if ($first = false) do={ :set json ($json . ",") }
            :set first false
            :local addr [/ip dhcp-server lease get $i address]
            :local mac [/ip dhcp-server lease get $i mac-address]
            :local host ""
            :do { :set host [/ip dhcp-server lease get $i host-name] } on-error={}
            :local srv [/ip dhcp-server lease get $i server]
            :local stat [/ip dhcp-server lease get $i status]
            :local dyn [/ip dhcp-server lease get $i dynamic]
            :set json ($json . "{\"address\":\"" . $addr . "\",\"mac_address\":\"" . $mac . "\",\"server\":\"" . $srv . "\",\"status\":\"" . $stat . "\",\"dynamic\":" . $dyn)
            :if ([:len $host] > 0) do={ :set json ($json . ",\"host_name\":\"" . $host . "\"") }
            :set json ($json . "}")
        }
    }
    :if ($resource = "/ip/firewall/filter") do={
        :local count 0
        :foreach i in=[/ip firewall filter find] do={
            :if ($count < 100) do={
                :if ($first = false) do={ :set json ($json . ",") }
                :set first false
                :local chain [/ip firewall filter get $i chain]
                :local action [/ip firewall filter get $i action]
                :local d [/ip firewall filter get $i disabled]
                :local c ""
                :do { :set c [/ip firewall filter get $i comment] } on-error={}
                :local src ""
                :do { :set src [/ip firewall filter get $i src-address] } on-error={}
                :local dst ""
                :do { :set dst [/ip firewall filter get $i dst-address] } on-error={}
                :local proto ""
                :do { :set proto [/ip firewall filter get $i protocol] } on-error={}
                :set json ($json . "{\"chain\":\"" . $chain . "\",\"action\":\"" . $action . "\",\"disabled\":" . $d)
                :if ([:len $src] > 0) do={ :set json ($json . ",\"src_address\":\"" . $src . "\"") }
                :if ([:len $dst] > 0) do={ :set json ($json . ",\"dst_address\":\"" . $dst . "\"") }
                :if ([:len $proto] > 0) do={ :set json ($json . ",\"protocol\":\"" . $proto . "\"") }
                :if ([:len $c] > 0) do={ :set json ($json . ",\"comment\":\"" . $c . "\"") }
                :set json ($json . "}")
                :set count ($count + 1)
            }
        }
    }
    :if ($resource = "/ip/firewall/nat") do={
        :foreach i in=[/ip firewall nat find] do={
            :if ($first = false) do={ :set json ($json . ",") }
            :set first false
            :local chain [/ip firewall nat get $i chain]
            :local action [/ip firewall nat get $i action]
            :local d [/ip firewall nat get $i disabled]
            :local c ""
            :do { :set c [/ip firewall nat get $i comment] } on-error={}
            :set json ($json . "{\"chain\":\"" . $chain . "\",\"action\":\"" . $action . "\",\"disabled\":" . $d)
            :if ([:len $c] > 0) do={ :set json ($json . ",\"comment\":\"" . $c . "\"") }
            :set json ($json . "}")
        }
    }
    :if ($resource = "/ip/neighbor") do={
        :foreach i in=[/ip neighbor find] do={
            :if ($first = false) do={ :set json ($json . ",") }
            :set first false
            :local addr ""
            :do { :set addr [/ip neighbor get $i address] } on-error={}
            :local mac [/ip neighbor get $i mac-address]
            :local iface [/ip neighbor get $i interface]
            :local ident ""
            :do { :set ident [/ip neighbor get $i identity] } on-error={}
            :local plat ""
            :do { :set plat [/ip neighbor get $i platform] } on-error={}
            :set json ($json . "{\"mac_address\":\"" . $mac . "\",\"interface\":\"" . $iface . "\"")
            :if ([:len $addr] > 0) do={ :set json ($json . ",\"address\":\"" . $addr . "\"") }
            :if ([:len $ident] > 0) do={ :set json ($json . ",\"identity\":\"" . $ident . "\"") }
            :if ([:len $plat] > 0) do={ :set json ($json . ",\"platform\":\"" . $plat . "\"") }
            :set json ($json . "}")
        }
    }
    :if ($resource = "/system/resource") do={
        :set json "["
        :local board [/system resource get board-name]
        :local version [/system resource get version]
        :local uptime [/system resource get uptime]
        :local cpuLoad [/system resource get cpu-load]
        :local freeMem [/system resource get free-memory]
        :local totalMem [/system resource get total-memory]
        :local freeHdd [/system resource get free-hdd-space]
        :local totalHdd [/system resource get total-hdd-space]
        :local arch [/system resource get architecture-name]
        :set json ($json . "{\"board_name\":\"" . $board . "\",\"version\":\"" . $version . "\",\"uptime\":\"" . $uptime . "\",\"cpu_load\":" . $cpuLoad . ",\"free_memory\":" . $freeMem . ",\"total_memory\":" . $totalMem . ",\"free_hdd_space\":" . $freeHdd . ",\"total_hdd_space\":" . $totalHdd . ",\"architecture_name\":\"" . $arch . "\"}")
    }
    :if ($resource = "/queue/simple") do={
        :foreach i in=[/queue simple find] do={
            :if ($first = false) do={ :set json ($json . ",") }
            :set first false
            :local n [/queue simple get $i name]
            :local tgt [/queue simple get $i target]
            :local d [/queue simple get $i disabled]
            :set json ($json . "{\"name\":\"" . $n . "\",\"target\":\"" . $tgt . "\",\"disabled\":" . $d . "}")
        }
    }
    :set json ($json . "]")
    :return $json
}

# Execute command and send response via MQTT
:global rosctlExecuteCommand do={
    :global rosctlOrgId
    :global rosctlDeviceId
    :global rosctlGetSerial
    :global rosctlFetchData

    :local cmdId $1
    :local cmdType $2
    :local command $3

    :local deviceId $rosctlDeviceId
    :if ([:len $deviceId] = 0) do={
        :set deviceId [$rosctlGetSerial]
    }

    :local responseTopic ("rosctl/" . $rosctlOrgId . "/devices/" . $deviceId . "/responses")
    :local result ""
    :local success "true"
    :local errorMsg ""

    :log info "rosctl: Executing command $cmdId type=$cmdType - $command"

    # Execute based on command type
    :if ($cmdType = "fetch") do={
        # Fetch data as JSON for the resource path
        :do {
            :set result [$rosctlFetchData $command]
        } on-error={
            :set success "false"
            :set errorMsg "Fetch failed"
        }
    } else={
        :if ($cmdType = "cli") do={
            :do {
                :set result [:execute script=$command as-string]
            } on-error={
                :set success "false"
                :set errorMsg "Command execution failed"
            }
        } else={
            :if ($cmdType = "script") do={
                :do {
                    :set result [:execute script=$command as-string]
                } on-error={
                    :set success "false"
                    :set errorMsg "Script execution failed"
                }
            } else={
                :set success "false"
                :set errorMsg ("Unknown command type: " . $cmdType)
            }
        }
    }

    # Build response JSON
    :local response "{"
    :set response ($response . "\"id\":\"" . $cmdId . "\",")
    :set response ($response . "\"success\":" . $success . ",")
    :if ($success = "true") do={
        # For fetch commands, output is already JSON - embed directly
        :if ($cmdType = "fetch") do={
            :set response ($response . "\"output\":" . $result)
        } else={
            # For CLI commands, escape and truncate output as string
            :local escapedResult $result
            :if ([:len $escapedResult] > 4000) do={
                :set escapedResult [:pick $escapedResult 0 4000]
            }
            :local cleanResult ""
            :for i from=0 to=([:len $escapedResult] - 1) do={
                :local char [:pick $escapedResult $i ($i + 1)]
                :if ($char = "\"") do={
                    :set cleanResult ($cleanResult . "\\\"")
                } else={
                    :if ($char = "\n") do={
                        :set cleanResult ($cleanResult . "\\n")
                    } else={
                        :if ($char = "\r") do={
                            :set cleanResult ($cleanResult . "")
                        } else={
                            :set cleanResult ($cleanResult . $char)
                        }
                    }
                }
            }
            :set response ($response . "\"output\":\"" . $cleanResult . "\"")
        }
    } else={
        :set response ($response . "\"error\":\"" . $errorMsg . "\"")
    }
    :set response ($response . "}")

    /iot mqtt publish broker="rosctl" topic=$responseTopic message=$response qos=1

    :log info "rosctl: Command $cmdId completed - success: $success"
}

# ===================== MQTT MESSAGE HANDLER =====================
# This script is triggered by MQTT subscription (for adoption)

:global rosctlOnMessage do={
    :global rosctlOrgId
    :global rosctlDeviceId
    :global rosctlDeviceToken
    :global rosctlAdopted
    :global rosctlGetSerial

    :local topic $1
    :local payload $2

    :log debug "rosctl: Received message on $topic"

    # Check for adoption confirmation
    :if ([:find $topic "/adoption"] > 0) do={
        # Parse device_id from payload
        :if ([:find $payload "device_id"] > 0) do={
            :local startPos ([:find $payload "device_id"] + 12)
            :local endPos [:find $payload "\"" $startPos]
            :set rosctlDeviceId [:pick $payload $startPos $endPos]
        }

        # Parse device_token from payload
        :if ([:find $payload "device_token"] > 0) do={
            :local startPos ([:find $payload "device_token"] + 15)
            :local endPos [:find $payload "\"" $startPos]
            :set rosctlDeviceToken [:pick $payload $startPos $endPos]
        }

        :set rosctlAdopted true
        :log info "rosctl: Device adopted - ID: $rosctlDeviceId"
    }
}

# ===================== SETUP SCRIPT =====================

# Main setup - run this to initialize the agent
:global rosctlSetup do={
    :global rosctlBroker
    :global rosctlApiUrl
    :global rosctlEnrollmentKey
    :global rosctlOrgId
    :global rosctlHeartbeatInterval
    :global rosctlPollInterval
    :global rosctlSetupMqtt
    :global rosctlRegister
    :global rosctlGetSerial

    :log info "rosctl: Starting agent setup..."

    # Validate configuration
    :if ([:len $rosctlBroker] = 0 || $rosctlBroker = "your-controller-ip") do={
        :log error "rosctl: Please set rosctlBroker variable"
        :return false
    }
    :if ([:len $rosctlApiUrl] = 0 || $rosctlApiUrl = "http://your-controller-ip:8000") do={
        :log error "rosctl: Please set rosctlApiUrl variable"
        :return false
    }
    :if ([:len $rosctlEnrollmentKey] = 0 || $rosctlEnrollmentKey = "enroll_your_key_here") do={
        :log error "rosctl: Please set rosctlEnrollmentKey variable"
        :return false
    }

    :local serial [$rosctlGetSerial]
    :log info "rosctl: Device serial: $serial"

    # Setup MQTT broker
    [$rosctlSetupMqtt]

    # Wait for MQTT connection
    :delay 3s

    # Subscribe to adoption topic only (commands via HTTP polling)
    :local deviceId $serial

    # Remove existing subscriptions
    :do {
        /iot mqtt subscriptions remove [find broker="rosctl"]
    } on-error={}

    # Subscribe to adoption topic (inline topic to avoid :local variable issue)
    /iot mqtt subscriptions add broker="rosctl" topic=("rosctl/" . $rosctlOrgId . "/devices/" . $deviceId . "/adoption") qos=1 on-message=":global rosctlOnMessage; \$rosctlOnMessage topic=\$topic payload=\$payload"

    :log info ("rosctl: Subscribed to adoption topic for " . $deviceId)

    # Send registration
    [$rosctlRegister]

    # Setup heartbeat scheduler (MQTT telemetry)
    :do {
        /system scheduler remove [find name="rosctl-heartbeat"]
    } on-error={}

    /system scheduler add \
        name="rosctl-heartbeat" \
        interval=$rosctlHeartbeatInterval \
        on-event=":global rosctlHeartbeat; \$rosctlHeartbeat"

    :log info "rosctl: Heartbeat scheduler configured - interval: $rosctlHeartbeatInterval"

    # Setup command polling scheduler (HTTP)
    :do {
        /system scheduler remove [find name="rosctl-poll"]
    } on-error={}

    /system scheduler add \
        name="rosctl-poll" \
        interval=$rosctlPollInterval \
        on-event=":global rosctlPollCommands; \$rosctlPollCommands"

    :log info "rosctl: Command poll scheduler configured - interval: $rosctlPollInterval"
    :log info "rosctl: Agent setup complete. Waiting for adoption..."

    :return true
}

# ===================== QUICK START =====================
# To initialize the agent, set the variables and run:
# :global rosctlBroker "192.168.1.100"
# :global rosctlApiUrl "http://192.168.1.100:8000"
# :global rosctlEnrollmentKey "enroll_abc123..."
# :global rosctlSetup; $rosctlSetup
