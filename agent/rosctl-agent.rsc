# rosctl Agent for RouterOS
# Connects to rosctl controller via MQTT for remote management
#
# Requirements:
# - RouterOS 7.x with /iot package installed
# - Network connectivity to MQTT broker
#
# Installation:
# 1. Copy this script to the router
# 2. Set the global variables below
# 3. Run: /system script run rosctl-agent-setup

# ===================== CONFIGURATION =====================
# Set these before running setup
:global rosctlBroker "your-controller-ip"
:global rosctlBrokerPort 1883
:global rosctlEnrollmentKey "enroll_your_key_here"
:global rosctlOrgId "default"
:global rosctlHeartbeatInterval "00:00:02"

# ===================== INTERNAL STATE =====================
:global rosctlDeviceId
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
    :set json ($json . "\"hdd_total\":" . $totalHdd)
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

    :local topic ("rosctl/" . $rosctlOrgId . "/pending/" . $serial)
    :local payload "{"
    :set payload ($payload . "\"enrollment_key\":\"" . $rosctlEnrollmentKey . "\",")
    :set payload ($payload . "\"system\":" . $sysInfo)
    :set payload ($payload . "}")

    :log info "rosctl: Registering device - serial: $serial"

    /iot mqtt publish broker="rosctl" topic=$topic message=$payload qos=1

    :return true
}

# ===================== HEARTBEAT =====================

# Send heartbeat to controller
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

# ===================== COMMAND HANDLING =====================

# Process incoming command and send response
:global rosctlHandleCommand do={
    :global rosctlOrgId
    :global rosctlDeviceId
    :global rosctlGetSerial

    :local cmdId $1
    :local cmdType $2
    :local command $3

    :local deviceId $rosctlDeviceId
    :if ([:len $deviceId] = 0) do={
        :set deviceId [$rosctlGetSerial]
    }

    :local responseTopic ("rosctl/" . $rosctlOrgId . "/devices/" . $deviceId . "/responses")
    :local result ""
    :local success true
    :local errorMsg ""

    :log info "rosctl: Executing command $cmdId - $command"

    # Execute based on command type
    :if ($cmdType = "cli") do={
        :do {
            :set result [:execute script=$command as-string]
        } on-error={
            :set success false
            :set errorMsg "Command execution failed"
        }
    } else={
        :if ($cmdType = "script") do={
            :do {
                :set result [:execute script=$command as-string]
            } on-error={
                :set success false
                :set errorMsg "Script execution failed"
            }
        } else={
            :set success false
            :set errorMsg "Unknown command type: $cmdType"
        }
    }

    # Build response (escape special characters in result)
    :local escapedResult $result
    :set escapedResult [:pick $escapedResult 0 1000]

    :local response "{"
    :set response ($response . "\"id\":\"" . $cmdId . "\",")
    :set response ($response . "\"success\":" . [:tostr $success] . ",")
    :if ($success) do={
        :set response ($response . "\"output\":\"" . $escapedResult . "\"")
    } else={
        :set response ($response . "\"error\":\"" . $errorMsg . "\"")
    }
    :set response ($response . "}")

    /iot mqtt publish broker="rosctl" topic=$responseTopic message=$response qos=1

    :log info "rosctl: Command $cmdId completed - success: $success"
}

# ===================== MQTT MESSAGE HANDLER =====================
# This script is triggered by MQTT subscription

:global rosctlOnMessage do={
    :global rosctlOrgId
    :global rosctlDeviceId
    :global rosctlAdopted
    :global rosctlHandleCommand
    :global rosctlGetSerial

    :local topic $1
    :local payload $2

    :log debug "rosctl: Received message on $topic"

    # Check for adoption confirmation
    :if ([:find $topic "/adoption"] > 0) do={
        # Parse device_id from payload (simplified - assumes JSON format)
        :if ([:find $payload "device_id"] > 0) do={
            :local startPos ([:find $payload "device_id"] + 12)
            :local endPos [:find $payload "\"" $startPos]
            :set rosctlDeviceId [:pick $payload $startPos $endPos]
            :set rosctlAdopted true
            :log info "rosctl: Device adopted - ID: $rosctlDeviceId"
        }
    }

    # Check for commands (only if adopted)
    :if ($rosctlAdopted = true) do={
        :if ([:find $topic "/commands"] > 0) do={
            # Parse command from JSON payload (simplified parsing)
            :local cmdId ""
            :local cmdType "cli"
            :local command ""

            # Extract id
            :if ([:find $payload "\"id\":"] > 0) do={
                :local startPos ([:find $payload "\"id\":\""] + 6)
                :local endPos [:find $payload "\"" $startPos]
                :set cmdId [:pick $payload $startPos $endPos]
            }

            # Extract type
            :if ([:find $payload "\"type\":"] > 0) do={
                :local startPos ([:find $payload "\"type\":\""] + 8)
                :local endPos [:find $payload "\"" $startPos]
                :set cmdType [:pick $payload $startPos $endPos]
            }

            # Extract command
            :if ([:find $payload "\"command\":"] > 0) do={
                :local startPos ([:find $payload "\"command\":\""] + 11)
                :local endPos [:find $payload "\"" $startPos]
                :set command [:pick $payload $startPos $endPos]
            }

            :if ([:len $cmdId] > 0 && [:len $command] > 0) do={
                [$rosctlHandleCommand $cmdId $cmdType $command]
            }
        }
    }
}

# ===================== SETUP SCRIPT =====================

# Main setup - run this to initialize the agent
:global rosctlSetup do={
    :global rosctlBroker
    :global rosctlEnrollmentKey
    :global rosctlOrgId
    :global rosctlHeartbeatInterval
    :global rosctlSetupMqtt
    :global rosctlRegister
    :global rosctlGetSerial

    :log info "rosctl: Starting agent setup..."

    # Validate configuration
    :if ([:len $rosctlBroker] = 0 || $rosctlBroker = "your-controller-ip") do={
        :log error "rosctl: Please set rosctlBroker variable"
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

    # Subscribe to adoption and command topics
    :local deviceId $serial
    :local adoptionTopic ("rosctl/" . $rosctlOrgId . "/devices/" . $deviceId . "/adoption")
    :local commandsTopic ("rosctl/" . $rosctlOrgId . "/devices/" . $deviceId . "/commands")

    # Remove existing subscriptions
    :do {
        /iot mqtt subscriptions remove [find broker="rosctl"]
    } on-error={}

    # Add subscriptions with handler script
    /iot mqtt subscriptions add \
        broker="rosctl" \
        topic=$adoptionTopic \
        qos=1 \
        on-message=":global rosctlOnMessage; \$rosctlOnMessage topic=\$topic payload=\$payload"

    /iot mqtt subscriptions add \
        broker="rosctl" \
        topic=$commandsTopic \
        qos=1 \
        on-message=":global rosctlOnMessage; \$rosctlOnMessage topic=\$topic payload=\$payload"

    :log info "rosctl: Subscribed to $adoptionTopic and $commandsTopic"

    # Send registration
    [$rosctlRegister]

    # Setup heartbeat scheduler
    :do {
        /system scheduler remove [find name="rosctl-heartbeat"]
    } on-error={}

    /system scheduler add \
        name="rosctl-heartbeat" \
        interval=$rosctlHeartbeatInterval \
        on-event=":global rosctlHeartbeat; \$rosctlHeartbeat"

    :log info "rosctl: Heartbeat scheduler configured - interval: $rosctlHeartbeatInterval"
    :log info "rosctl: Agent setup complete. Waiting for adoption..."

    :return true
}

# ===================== QUICK START =====================
# To initialize the agent, set the variables and run:
# :global rosctlBroker "192.168.1.100"
# :global rosctlEnrollmentKey "enroll_abc123..."
# :global rosctlSetup; $rosctlSetup
