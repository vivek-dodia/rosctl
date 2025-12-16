package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/url"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

const (
	// Time allowed to write a message
	writeWait = 10 * time.Second

	// Time allowed to read the next pong message
	pongWait = 60 * time.Second

	// Send pings to peer with this period (must be less than pongWait)
	pingPeriod = 30 * time.Second

	// Reconnect delays
	initialReconnectDelay = 1 * time.Second
	maxReconnectDelay     = 60 * time.Second
)

// MessageType represents the type of WebSocket message
type MessageType string

const (
	// Outbound message types (agent -> controller)
	MsgTypeRegister  MessageType = "register"
	MsgTypeHeartbeat MessageType = "heartbeat"
	MsgTypeResponse  MessageType = "response"
	MsgTypeTerminal  MessageType = "terminal_output"

	// Inbound message types (controller -> agent)
	MsgTypeAdopted  MessageType = "adopted"
	MsgTypeCommand  MessageType = "command"
	MsgTypeFetch    MessageType = "fetch"
	MsgTypeTermIn   MessageType = "terminal_input"
	MsgTypeTermSize MessageType = "terminal_resize"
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
		send:    make(chan []byte, 256),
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
			c.reconnect()
			continue
		}

		// Start read/write goroutines
		done := make(chan struct{})
		go c.readPump(done)
		go c.writePump(done)

		// Wait for disconnect
		<-done

		c.mu.Lock()
		c.connected = false
		c.mu.Unlock()

		log.Println("Disconnected, will reconnect...")
		c.reconnect()
	}
}

func (c *WSClient) reconnect() {
	delay := initialReconnectDelay
	for {
		select {
		case <-c.ctx.Done():
			return
		case <-time.After(delay):
			if err := c.Connect(); err == nil {
				return
			}
			// Exponential backoff
			delay *= 2
			if delay > maxReconnectDelay {
				delay = maxReconnectDelay
			}
			log.Printf("Reconnecting in %v...", delay)
		}
	}
}

func (c *WSClient) readPump(done chan struct{}) {
	defer close(done)
	defer c.conn.Close()

	c.conn.SetReadDeadline(time.Now().Add(pongWait))
	c.conn.SetPongHandler(func(string) error {
		c.conn.SetReadDeadline(time.Now().Add(pongWait))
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

func (c *WSClient) writePump(done chan struct{}) {
	ticker := time.NewTicker(pingPeriod)
	heartbeatTicker := time.NewTicker(10 * time.Second)
	defer ticker.Stop()
	defer heartbeatTicker.Stop()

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
			// Send heartbeat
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

		case <-ticker.C:
			c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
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

	select {
	case c.send <- data:
		return nil
	default:
		return fmt.Errorf("send buffer full")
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
