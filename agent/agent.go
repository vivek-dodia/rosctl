package main

import (
	"encoding/json"
	"fmt"
	"log"
)

const AgentVersion = "1.0.0"

// Agent is the main rosctl agent that coordinates all components
type Agent struct {
	config   *Config
	ws       *WSClient
	ros      *RouterOSClient
	sysInfo  *SystemInfo
}

// NewAgent creates a new agent instance
func NewAgent(config *Config) *Agent {
	a := &Agent{
		config: config,
		ros:    NewRouterOSClient(config),
	}
	a.ws = NewWSClient(config, a)
	return a
}

// Run starts the agent
func (a *Agent) Run() error {
	log.Println("Starting rosctl agent...")

	// Connect to RouterOS API first
	if err := a.ros.ConnectWithRetry(10, 5); err != nil {
		return fmt.Errorf("RouterOS connection failed: %w", err)
	}

	// Get initial system info
	info, err := a.ros.GetSystemInfo()
	if err != nil {
		return fmt.Errorf("failed to get system info: %w", err)
	}
	a.sysInfo = info

	log.Printf("Device: %s (%s)", info.Identity, info.Board)
	log.Printf("RouterOS: %s (%s)", info.Version, info.Architecture)
	log.Printf("Serial: %s", info.Serial)

	// Start WebSocket connection (blocking with auto-reconnect)
	a.ws.Run()

	return nil
}

// Stop gracefully stops the agent
func (a *Agent) Stop() {
	log.Println("Stopping agent...")
	a.ws.Close()
	a.ros.Close()
}

// GetSystemInfo implements MessageHandler - returns registration info
func (a *Agent) GetSystemInfo() (*RegisterPayload, error) {
	return &RegisterPayload{
		DeviceIdentity: a.sysInfo.Identity,
		Serial:         a.sysInfo.Serial,
		Board:          a.sysInfo.Board,
		Version:        a.sysInfo.Version,
		Architecture:   a.sysInfo.Architecture,
		AgentVersion:   AgentVersion,
	}, nil
}

// GetHeartbeat implements MessageHandler - returns heartbeat payload
func (a *Agent) GetHeartbeat() (json.RawMessage, error) {
	resources, err := a.ros.GetSystemResources()
	if err != nil {
		return nil, err
	}

	interfaces, _ := a.ros.GetInterfaces()

	// Count interface stats
	runningCount := 0
	for _, iface := range interfaces {
		if running, ok := iface["running"].(bool); ok && running {
			runningCount++
		}
	}

	payload := map[string]interface{}{
		"serial":   a.sysInfo.Serial,
		"identity": a.sysInfo.Identity,
		"system": map[string]interface{}{
			"uptime":         resources.Uptime,
			"cpu_load":       resources.CPULoad,
			"memory_free":    resources.MemoryFree,
			"memory_total":   resources.MemoryTotal,
			"memory_percent": resources.MemoryUsed,
			"disk_free":      resources.DiskFree,
			"disk_total":     resources.DiskTotal,
		},
		"interfaces": map[string]interface{}{
			"total":   len(interfaces),
			"running": runningCount,
		},
	}

	return json.Marshal(payload)
}

// HandleMessage implements MessageHandler - processes incoming commands
func (a *Agent) HandleMessage(msg *Message) error {
	switch msg.Type {
	case MsgTypeCommand:
		return a.handleCommand(msg)
	case MsgTypeFetch:
		return a.handleFetch(msg)
	case MsgTypeTermIn:
		return a.handleTerminalInput(msg)
	case MsgTypeTermSize:
		return a.handleTerminalResize(msg)
	default:
		log.Printf("Unknown message type: %s", msg.Type)
	}
	return nil
}

// CommandPayload represents an exec command request
type CommandPayload struct {
	ID      string `json:"id"`
	Command string `json:"command"`
	Timeout int    `json:"timeout,omitempty"`
}

// FetchPayload represents a data fetch request
type FetchPayload struct {
	ID       string `json:"id"`
	Resource string `json:"resource"`
}

func (a *Agent) handleCommand(msg *Message) error {
	var cmd CommandPayload
	if err := json.Unmarshal(msg.Payload, &cmd); err != nil {
		return err
	}

	log.Printf("Executing command: %s", cmd.Command)

	result, err := a.ros.RunCommand(cmd.Command)
	if err != nil {
		return a.ws.SendResponse(cmd.ID, false, err.Error())
	}

	return a.ws.SendResponse(cmd.ID, true, result)
}

func (a *Agent) handleFetch(msg *Message) error {
	var fetch FetchPayload
	if err := json.Unmarshal(msg.Payload, &fetch); err != nil {
		return err
	}

	log.Printf("Fetching data: %s", fetch.Resource)

	result, err := a.ros.FetchData(fetch.Resource)
	if err != nil {
		return a.ws.SendResponse(fetch.ID, false, err.Error())
	}

	return a.ws.SendResponse(fetch.ID, true, result)
}

// Terminal handling (placeholder for now)
func (a *Agent) handleTerminalInput(msg *Message) error {
	log.Println("Terminal input received (not implemented yet)")
	return nil
}

func (a *Agent) handleTerminalResize(msg *Message) error {
	log.Println("Terminal resize received (not implemented yet)")
	return nil
}
