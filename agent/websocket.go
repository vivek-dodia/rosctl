package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/url"
	"os"
	"strconv"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

func getHeartbeatInterval() time.Duration {
	if s := os.Getenv("HEARTBEAT_INTERVAL"); s != "" {
		if v, err := strconv.Atoi(s); err == nil && v > 0 {
			return time.Duration(v) * time.Second
		}
	}
	return defaultHeartbeatInterval
}

const (
	// Time allowed to write a message
	writeWait = 10 * time.Second

	// Read timeout - we rely on application-level heartbeats (every 30s)
	// so give enough time for a few missed heartbeats before considering dead
	readTimeout = 120 * time.Second

	// Default heartbeat interval - application-level keepalive
	// Can be overridden via HEARTBEAT_INTERVAL env var (in seconds)
	defaultHeartbeatInterval = 30 * time.Second

	// Reconnect delays
	initialReconnectDelay = 1 * time.Second
	maxReconnectDelay     = 60 * time.Second
)

// MessageType represents the type of WebSocket message
type MessageType string

const (
	// Outbound message types (agent -> controller)
	MsgTypeRegister   MessageType = "register"
	MsgTypeHeartbeat  MessageType = "heartbeat"
	MsgTypeResponse   MessageType = "response"
	MsgTypeTerminal   MessageType = "terminal_output"
	MsgTypeTermStatus MessageType = "terminal_status"

	// Inbound message types (controller -> agent)
	MsgTypeAdopted    MessageType = "adopted"
	MsgTypeCommand    MessageType = "command"
	MsgTypeFetch      MessageType = "fetch"
	MsgTypeBackup     MessageType = "backup"
	MsgTypeTermStart  MessageType = "terminal_start"
	MsgTypeTermIn     MessageType = "terminal_input"
	MsgTypeTermSize   MessageType = "terminal_resize"
	MsgTypeTermClose  MessageType = "terminal_close"

	// RoMON terminal message types (controller -> agent)
	MsgTypeRomonTermStart  MessageType = "romon_terminal_start"
	MsgTypeRomonTermInput  MessageType = "romon_terminal_input"
	MsgTypeRomonTermResize MessageType = "romon_terminal_resize"
	MsgTypeRomonTermClose  MessageType = "romon_terminal_close"
)

// Message is the base WebSocket message structure
type Message struct {
	Type    MessageType     `json:"type"`
	ID      string          `json:"id,omitempty"`
	Payload json.RawMessage `json:"payload,omitempty"`
}

// RegisterPayload is sent on initial connection
type RegisterPayload struct {
	EnrollmentKey  string `json:"enrollment_key,omitempty"`
	DeviceToken    string `json:"device_token,omitempty"`
	DeviceIdentity string `json:"identity"`
	Serial         string `json:"serial"`
	Board          string `json:"board"`
	Version        string `json:"version"`
	Architecture   string `json:"architecture"`
	AgentVersion   string `json:"agent_version"`
}

// AdoptedPayload is received when device is adopted
type AdoptedPayload struct {
	DeviceToken string `json:"device_token"`
	DeviceID    int    `json:"device_id"`
}

// WSClient manages the WebSocket connection to rosctl
type WSClient struct {
	config  *Config
	conn    *websocket.Conn
	mu      sync.Mutex
	send    chan []byte
	handler MessageHandler

	// Connection state
	connected    bool
	reconnecting bool
	ctx          context.Context
	cancel       context.CancelFunc
}

// MessageHandler processes incoming messages
type MessageHandler interface {
	HandleMessage(msg *Message) error
	GetSystemInfo() (*RegisterPayload, error)
	GetHeartbeat() (json.RawMessage, error)
}

// NewWSClient creates a new WebSocket client
func NewWSClient(config *Config, handler MessageHandler) *WSClient {
	ctx, cancel := context.WithCancel(context.Background())
	return &WSClient{
		config:  config,
		send:    make(chan []byte, 1024),
		handler: handler,
		ctx:     ctx,
		cancel:  cancel,
	}
}

// Connect establishes the WebSocket connection
func (c *WSClient) Connect() error {
	u, err := url.Parse(c.config.RosctlURL)
	if err != nil {
		return fmt.Errorf("invalid URL: %w", err)
	}

	// Add auth query params
	q := u.Query()
	if c.config.DeviceToken != "" {
		q.Set("device_token", c.config.DeviceToken)
	} else {
		q.Set("enrollment_key", c.config.EnrollmentKey)
	}
	u.RawQuery = q.Encode()

	log.Printf("Connecting to %s", c.config.RosctlURL)

	dialer := websocket.Dialer{
		HandshakeTimeout: 10 * time.Second,
	}

	conn, _, err := dialer.Dial(u.String(), nil)
	if err != nil {
		return fmt.Errorf("dial failed: %w", err)
	}

	c.mu.Lock()
	c.conn = conn
	c.connected = true
	c.mu.Unlock()

	log.Println("Connected to rosctl")

	// Send registration message
	if err := c.sendRegister(); err != nil {
		return fmt.Errorf("registration failed: %w", err)
	}

	return nil
}

// sendRegister sends the initial registration message
func (c *WSClient) sendRegister() error {
	info, err := c.handler.GetSystemInfo()
	if err != nil {
		return err
	}

	// Add auth info
	if c.config.DeviceToken != "" {
		info.DeviceToken = c.config.DeviceToken
	} else {
		info.EnrollmentKey = c.config.EnrollmentKey
	}

	payload, err := json.Marshal(info)
	if err != nil {
		return err
	}

	msg := Message{
		Type:    MsgTypeRegister,
		Payload: payload,
	}

	return c.SendMessage(&msg)
}

// Run starts the read/write pumps and reconnection logic
func (c *WSClient) Run() {
	for {
		select {
		case <-c.ctx.Done():
			return
		default:
		}

		if err := c.Connect(); err != nil {
			log.Printf("Connection error: %v", err)
			c.waitBeforeReconnect()
			continue
		}

		// Start read/write goroutines
		// Use sync.Once so either goroutine can signal disconnect safely
		done := make(chan struct{})
		closeOnce := &sync.Once{}
		signalDone := func() { closeOnce.Do(func() { close(done) }) }

		var wg sync.WaitGroup
		wg.Add(2)
		go func() { defer wg.Done(); c.readPump(done, signalDone) }()
		go func() { defer wg.Done(); c.writePump(done, signalDone) }()

		// Wait for both goroutines to finish before reconnecting
		wg.Wait()

		c.mu.Lock()
		c.connected = false
		c.mu.Unlock()

		log.Println("Disconnected, will reconnect...")
		c.waitBeforeReconnect()
	}
}

func (c *WSClient) waitBeforeReconnect() {
	select {
	case <-c.ctx.Done():
		return
	case <-time.After(initialReconnectDelay):
		// Just wait before next connection attempt
	}
}

func (c *WSClient) readPump(done <-chan struct{}, signalDone func()) {
	defer signalDone()
	defer c.conn.Close()

	// Set read deadline for stale connection detection.
	// Reset on every received message or pong. If nothing arrives
	// within readTimeout (120s), the connection is considered dead.
	c.conn.SetReadDeadline(time.Now().Add(readTimeout))
	c.conn.SetPongHandler(func(string) error {
		c.conn.SetReadDeadline(time.Now().Add(readTimeout))
		return nil
	})

	for {
		_, data, err := c.conn.ReadMessage()
		if err != nil {
			if websocket.IsUnexpectedCloseError(err, websocket.CloseGoingAway, websocket.CloseAbnormalClosure) {
				log.Printf("Read error: %v", err)
			}
			return
		}

		// Reset deadline on every received message
		c.conn.SetReadDeadline(time.Now().Add(readTimeout))

		var msg Message
		if err := json.Unmarshal(data, &msg); err != nil {
			log.Printf("Failed to parse message: %v", err)
			continue
		}

		// Handle adoption message specially
		if msg.Type == MsgTypeAdopted {
			var adopted AdoptedPayload
			if err := json.Unmarshal(msg.Payload, &adopted); err == nil {
				log.Printf("Device adopted! Token: %s...", adopted.DeviceToken[:16])
				if err := c.config.SaveDeviceToken(adopted.DeviceToken); err != nil {
					log.Printf("Failed to save token: %v", err)
				}
			}
			continue
		}

		// Delegate to handler
		if err := c.handler.HandleMessage(&msg); err != nil {
			log.Printf("Handler error: %v", err)
		}
	}
}

func (c *WSClient) writePump(done <-chan struct{}, signalDone func()) {
	// Application-level heartbeat replaces WebSocket ping/pong
	heartbeatTicker := time.NewTicker(getHeartbeatInterval())
	defer heartbeatTicker.Stop()
	defer signalDone()
	defer c.conn.Close() // unblocks readPump's ReadMessage()

	for {
		select {
		case <-done:
			return

		case message, ok := <-c.send:
			c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if !ok {
				c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := c.conn.WriteMessage(websocket.TextMessage, message); err != nil {
				log.Printf("Write error: %v", err)
				return
			}

		case <-heartbeatTicker.C:
			// Send WebSocket ping for connection liveness detection
			c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				log.Printf("Ping write error: %v", err)
				return
			}

			// Send application-level heartbeat (serves as keepalive)
			payload, err := c.handler.GetHeartbeat()
			if err != nil {
				log.Printf("Heartbeat error: %v", err)
				continue
			}
			msg := Message{
				Type:    MsgTypeHeartbeat,
				Payload: payload,
			}
			if err := c.SendMessage(&msg); err != nil {
				log.Printf("Failed to send heartbeat: %v", err)
			}
		}
	}
}

// SendMessage sends a message to the controller
func (c *WSClient) SendMessage(msg *Message) error {
	data, err := json.Marshal(msg)
	if err != nil {
		return err
	}

	// Warn when buffer is >80% full
	if bufLen := len(c.send); bufLen > cap(c.send)*80/100 {
		log.Printf("WARNING: send buffer at %d/%d (%.0f%% full)", bufLen, cap(c.send), float64(bufLen)/float64(cap(c.send))*100)
	}

	select {
	case c.send <- data:
		return nil
	case <-time.After(5 * time.Second):
		return fmt.Errorf("send buffer full, message dropped after 5s timeout")
	}
}

// SendResponse sends a command response
func (c *WSClient) SendResponse(id string, success bool, output interface{}) error {
	payload := map[string]interface{}{
		"id":      id,
		"success": success,
		"output":  output,
	}
	data, _ := json.Marshal(payload)

	return c.SendMessage(&Message{
		Type:    MsgTypeResponse,
		ID:      id,
		Payload: data,
	})
}

// Close gracefully closes the connection
func (c *WSClient) Close() {
	c.cancel()
	c.mu.Lock()
	if c.conn != nil {
		c.conn.Close()
	}
	c.mu.Unlock()
}

// IsConnected returns the connection state
func (c *WSClient) IsConnected() bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.connected
}
