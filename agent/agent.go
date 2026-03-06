package main

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log"
)

const AgentVersion = "1.2.1"

// Agent is the main rosctl agent that coordinates all components
type Agent struct {
	config   *Config
	ws       *WSClient
	ros      *RouterOSClient
	terminal *TerminalManager
	sysInfo  *SystemInfo
}

// NewAgent creates a new agent instance
func NewAgent(config *Config) *Agent {
	a := &Agent{
		config: config,
		ros:    NewRouterOSClient(config),
	}
	a.ws = NewWSClient(config, a)
	// Initialize terminal manager with WebSocket send function
	a.terminal = NewTerminalManager(config, a.ws.SendMessage)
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
	if a.terminal != nil {
		a.terminal.CloseAll()
	}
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
	case MsgTypeBackup:
		return a.handleBackup(msg)
	case MsgTypeTermStart:
		return a.handleTerminalStart(msg)
	case MsgTypeTermIn:
		return a.handleTerminalInput(msg)
	case MsgTypeTermSize:
		return a.handleTerminalResize(msg)
	case MsgTypeTermClose:
		return a.handleTerminalClose(msg)
	case MsgTypeRomonTermStart:
		return a.handleRomonTerminalStart(msg)
	case MsgTypeRomonTermInput:
		return a.handleTerminalInput(msg) // reuse existing
	case MsgTypeRomonTermResize:
		return a.handleTerminalResize(msg) // reuse existing
	case MsgTypeRomonTermClose:
		return a.handleTerminalClose(msg) // reuse existing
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

// BackupPayload represents a backup request
type BackupPayload struct {
	ID string `json:"id"`
}

func (a *Agent) handleBackup(msg *Message) error {
	var backup BackupPayload
	if err := json.Unmarshal(msg.Payload, &backup); err != nil {
		return err
	}

	log.Printf("Creating configuration backup via SSH")

	// Use SSH to run /export since it's not available via API
	config, err := a.terminal.RunCommand("/export")
	if err != nil {
		log.Printf("Backup failed: %v", err)
		return a.ws.SendResponse(backup.ID, false, err.Error())
	}

	log.Printf("Backup successful, config size: %d bytes", len(config))
	return a.ws.SendResponse(backup.ID, true, config)
}

// Terminal handling

func (a *Agent) handleTerminalStart(msg *Message) error {
	var payload TerminalStartPayload
	if err := json.Unmarshal(msg.Payload, &payload); err != nil {
		return fmt.Errorf("invalid terminal_start payload: %w", err)
	}

	log.Printf("Starting terminal session: %s", payload.SessionID)
	return a.terminal.StartSession(payload.SessionID, payload.Cols, payload.Rows)
}

func (a *Agent) handleTerminalInput(msg *Message) error {
	var payload TerminalInputPayload
	if err := json.Unmarshal(msg.Payload, &payload); err != nil {
		return fmt.Errorf("invalid terminal_input payload: %w", err)
	}

	// Decode base64 data
	data, err := base64.StdEncoding.DecodeString(payload.Data)
	if err != nil {
		return fmt.Errorf("invalid base64 data: %w", err)
	}

	return a.terminal.HandleInput(payload.SessionID, data)
}

func (a *Agent) handleTerminalResize(msg *Message) error {
	var payload TerminalResizePayload
	if err := json.Unmarshal(msg.Payload, &payload); err != nil {
		return fmt.Errorf("invalid terminal_resize payload: %w", err)
	}

	log.Printf("Resizing terminal %s to %dx%d", payload.SessionID, payload.Cols, payload.Rows)
	return a.terminal.HandleResize(payload.SessionID, payload.Cols, payload.Rows)
}

func (a *Agent) handleTerminalClose(msg *Message) error {
	var payload TerminalClosePayload
	if err := json.Unmarshal(msg.Payload, &payload); err != nil {
		return fmt.Errorf("invalid terminal_close payload: %w", err)
	}

	log.Printf("Closing terminal session: %s", payload.SessionID)
	a.terminal.CloseSession(payload.SessionID)
	return nil
}

// RoMON terminal handling

// RomonTerminalStartPayload is received to start a RoMON terminal session
type RomonTerminalStartPayload struct {
	SessionID string `json:"session_id"`
	MAC       string `json:"mac"`
	User      string `json:"user"`
	Password  string `json:"password"`
	Cols      int    `json:"cols"`
	Rows      int    `json:"rows"`
}

func (a *Agent) handleRomonTerminalStart(msg *Message) error {
	var payload RomonTerminalStartPayload
	if err := json.Unmarshal(msg.Payload, &payload); err != nil {
		return fmt.Errorf("invalid romon_terminal_start payload: %w", err)
	}

	log.Printf("Starting RoMON terminal session: %s -> peer %s", payload.SessionID, payload.MAC)
	return a.terminal.StartRomonSession(
		payload.SessionID, payload.MAC, payload.User, payload.Password,
		payload.Cols, payload.Rows,
	)
}
