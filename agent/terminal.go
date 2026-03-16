package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"regexp"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/ssh"
)

// Terminal message payloads

// TerminalStartPayload is received to start a new terminal session
type TerminalStartPayload struct {
	SessionID string `json:"session_id"`
	Cols      int    `json:"cols"`
	Rows      int    `json:"rows"`
}

// TerminalInputPayload is received for terminal input
type TerminalInputPayload struct {
	SessionID string `json:"session_id"`
	Data      string `json:"data"` // Base64 encoded
}

// TerminalResizePayload is received for terminal resize
type TerminalResizePayload struct {
	SessionID string `json:"session_id"`
	Cols      int    `json:"cols"`
	Rows      int    `json:"rows"`
}

// TerminalClosePayload is received to close a terminal session
type TerminalClosePayload struct {
	SessionID string `json:"session_id"`
}

// TerminalOutputPayload is sent for terminal output
type TerminalOutputPayload struct {
	SessionID string `json:"session_id"`
	Data      string `json:"data"` // Base64 encoded
}

// TerminalStatusPayload is sent for terminal status updates
type TerminalStatusPayload struct {
	SessionID string `json:"session_id"`
	Connected bool   `json:"connected"`
	Error     string `json:"error,omitempty"`
}

// TerminalSession represents an active SSH terminal session
type TerminalSession struct {
	id       string
	client   *ssh.Client
	session  *ssh.Session
	stdin    io.WriteCloser
	cols     int
	rows     int
	mu       sync.Mutex
	closed   bool
	cancel   context.CancelFunc
	onOutput func(sessionID string, data []byte)
	onClose  func(sessionID string)
}

// TerminalManager manages multiple terminal sessions
type TerminalManager struct {
	sessions map[string]*TerminalSession
	mu       sync.RWMutex
	config   *Config
	sendMsg  func(*Message) error
}

// NewTerminalManager creates a new terminal manager
func NewTerminalManager(config *Config, sendMsg func(*Message) error) *TerminalManager {
	return &TerminalManager{
		sessions: make(map[string]*TerminalSession),
		config:   config,
		sendMsg:  sendMsg,
	}
}

const maxTerminalSessions = 5

// StartSession creates a new SSH terminal session
func (tm *TerminalManager) StartSession(sessionID string, cols, rows int) error {
	tm.mu.Lock()
	defer tm.mu.Unlock()

	// Enforce session limit
	if len(tm.sessions) >= maxTerminalSessions {
		return fmt.Errorf("maximum terminal sessions (%d) reached", maxTerminalSessions)
	}

	// Check if session already exists
	if _, exists := tm.sessions[sessionID]; exists {
		return fmt.Errorf("session %s already exists", sessionID)
	}

	log.Printf("Starting terminal session %s (%dx%d)", sessionID, cols, rows)

	// SSH connection config
	sshConfig := &ssh.ClientConfig{
		User: tm.config.RouterOSUser,
		Auth: []ssh.AuthMethod{
			ssh.Password(tm.config.RouterOSPass),
		},
		HostKeyCallback: ssh.InsecureIgnoreHostKey(), // RouterOS in container, trusted
		Timeout:         10 * time.Second,
	}

	// Connect to RouterOS SSH (same host as API, port 22)
	sshHost := fmt.Sprintf("%s:22", tm.config.RouterOSHost)
	client, err := ssh.Dial("tcp", sshHost, sshConfig)
	if err != nil {
		tm.sendTerminalStatus(sessionID, false, fmt.Sprintf("SSH connection failed: %v", err))
		return fmt.Errorf("SSH dial failed: %w", err)
	}

	// Create session
	session, err := client.NewSession()
	if err != nil {
		client.Close()
		tm.sendTerminalStatus(sessionID, false, fmt.Sprintf("Session creation failed: %v", err))
		return fmt.Errorf("session creation failed: %w", err)
	}

	// Request PTY
	modes := ssh.TerminalModes{
		ssh.ECHO:          1,
		ssh.TTY_OP_ISPEED: 14400,
		ssh.TTY_OP_OSPEED: 14400,
	}

	if err := session.RequestPty("xterm-256color", rows, cols, modes); err != nil {
		session.Close()
		client.Close()
		tm.sendTerminalStatus(sessionID, false, fmt.Sprintf("PTY request failed: %v", err))
		return fmt.Errorf("PTY request failed: %w", err)
	}

	// Get stdin pipe
	stdin, err := session.StdinPipe()
	if err != nil {
		session.Close()
		client.Close()
		tm.sendTerminalStatus(sessionID, false, fmt.Sprintf("Stdin pipe failed: %v", err))
		return fmt.Errorf("stdin pipe failed: %w", err)
	}

	// Get stdout pipe
	stdout, err := session.StdoutPipe()
	if err != nil {
		session.Close()
		client.Close()
		tm.sendTerminalStatus(sessionID, false, fmt.Sprintf("Stdout pipe failed: %v", err))
		return fmt.Errorf("stdout pipe failed: %w", err)
	}

	// Create context for goroutine lifecycle management
	ctx, cancel := context.WithCancel(context.Background())

	// Create terminal session
	ts := &TerminalSession{
		id:      sessionID,
		client:  client,
		session: session,
		stdin:   stdin,
		cols:    cols,
		rows:    rows,
		cancel:  cancel,
		onOutput: func(sid string, data []byte) {
			tm.sendTerminalOutput(sid, data)
		},
		onClose: func(sid string) {
			tm.CloseSession(sid)
		},
	}

	tm.sessions[sessionID] = ts

	// Start shell
	if err := session.Shell(); err != nil {
		ts.Close()
		delete(tm.sessions, sessionID)
		tm.sendTerminalStatus(sessionID, false, fmt.Sprintf("Shell start failed: %v", err))
		return fmt.Errorf("shell start failed: %w", err)
	}

	// Start reading stdout in goroutine with context
	go ts.readOutput(ctx, stdout)

	// Send success status
	tm.sendTerminalStatus(sessionID, true, "")

	log.Printf("Terminal session %s started successfully", sessionID)
	return nil
}

// readOutput reads from SSH stdout and forwards to WebSocket
func (ts *TerminalSession) readOutput(ctx context.Context, stdout io.Reader) {
	buf := make([]byte, 4096)
	for {
		select {
		case <-ctx.Done():
			log.Printf("Terminal %s context cancelled, stopping read", ts.id)
			return
		default:
		}

		n, err := stdout.Read(buf)
		if n > 0 {
			ts.onOutput(ts.id, buf[:n])
		}
		if err != nil {
			if err != io.EOF {
				log.Printf("Terminal %s read error: %v", ts.id, err)
			}
			ts.onClose(ts.id)
			return
		}
	}
}

// WriteInput writes data to the terminal stdin
func (ts *TerminalSession) WriteInput(data []byte) error {
	ts.mu.Lock()
	defer ts.mu.Unlock()

	if ts.closed {
		return fmt.Errorf("session closed")
	}

	_, err := ts.stdin.Write(data)
	return err
}

// Resize changes the terminal size
func (ts *TerminalSession) Resize(cols, rows int) error {
	ts.mu.Lock()
	defer ts.mu.Unlock()

	if ts.closed {
		return fmt.Errorf("session closed")
	}

	ts.cols = cols
	ts.rows = rows

	// RouterOS SSH supports window-change request
	return ts.session.WindowChange(rows, cols)
}

// Close terminates the terminal session
func (ts *TerminalSession) Close() {
	ts.mu.Lock()
	defer ts.mu.Unlock()

	if ts.closed {
		return
	}
	ts.closed = true

	// Cancel the context to stop the readOutput goroutine
	if ts.cancel != nil {
		ts.cancel()
	}

	if ts.stdin != nil {
		ts.stdin.Close()
	}
	if ts.session != nil {
		ts.session.Close()
	}
	if ts.client != nil {
		ts.client.Close()
	}

	log.Printf("Terminal session %s closed", ts.id)
}

// HandleInput processes terminal input for a session
func (tm *TerminalManager) HandleInput(sessionID string, data []byte) error {
	tm.mu.RLock()
	session, exists := tm.sessions[sessionID]
	tm.mu.RUnlock()

	if !exists {
		return fmt.Errorf("session %s not found", sessionID)
	}

	return session.WriteInput(data)
}

// HandleResize processes terminal resize for a session
func (tm *TerminalManager) HandleResize(sessionID string, cols, rows int) error {
	tm.mu.RLock()
	session, exists := tm.sessions[sessionID]
	tm.mu.RUnlock()

	if !exists {
		return fmt.Errorf("session %s not found", sessionID)
	}

	return session.Resize(cols, rows)
}

// CloseSession closes a specific terminal session
func (tm *TerminalManager) CloseSession(sessionID string) {
	tm.mu.Lock()
	session, exists := tm.sessions[sessionID]
	if exists {
		delete(tm.sessions, sessionID)
	}
	tm.mu.Unlock()

	if exists && session != nil {
		session.Close()
		tm.sendTerminalStatus(sessionID, false, "")
	}
}

// CloseAll closes all terminal sessions
func (tm *TerminalManager) CloseAll() {
	tm.mu.Lock()
	sessions := make([]*TerminalSession, 0, len(tm.sessions))
	for _, s := range tm.sessions {
		sessions = append(sessions, s)
	}
	tm.sessions = make(map[string]*TerminalSession)
	tm.mu.Unlock()

	for _, s := range sessions {
		s.Close()
	}
}

// sendTerminalOutput sends terminal output to the controller
func (tm *TerminalManager) sendTerminalOutput(sessionID string, data []byte) {
	payload := TerminalOutputPayload{
		SessionID: sessionID,
		Data:      base64.StdEncoding.EncodeToString(data),
	}

	payloadBytes, _ := json.Marshal(payload)
	msg := &Message{
		Type:    MsgTypeTerminal,
		Payload: payloadBytes,
	}

	if err := tm.sendMsg(msg); err != nil {
		log.Printf("Failed to send terminal output: %v", err)
	}
}

// sendTerminalStatus sends terminal status to the controller
func (tm *TerminalManager) sendTerminalStatus(sessionID string, connected bool, errMsg string) {
	payload := TerminalStatusPayload{
		SessionID: sessionID,
		Connected: connected,
		Error:     errMsg,
	}

	payloadBytes, _ := json.Marshal(payload)
	msg := &Message{
		Type:    MsgTypeTermStatus,
		Payload: payloadBytes,
	}

	if err := tm.sendMsg(msg); err != nil {
		log.Printf("Failed to send terminal status: %v", err)
	}
}

// SessionCount returns the number of active sessions
func (tm *TerminalManager) SessionCount() int {
	tm.mu.RLock()
	defer tm.mu.RUnlock()
	return len(tm.sessions)
}

// IsSSHAvailable checks if SSH is reachable on the RouterOS host
func (tm *TerminalManager) IsSSHAvailable() bool {
	addr := fmt.Sprintf("%s:22", tm.config.RouterOSHost)
	conn, err := net.DialTimeout("tcp", addr, 2*time.Second)
	if err != nil {
		return false
	}
	conn.Close()
	return true
}

// StartRomonSession creates a new SSH terminal session that chains through RoMON
// to reach a peer device. It connects to the local RouterOS via SSH, then uses
// /tool/romon/ssh to reach the target peer by MAC address.
func (tm *TerminalManager) StartRomonSession(sessionID, mac, user, password string, cols, rows int) error {
	tm.mu.Lock()
	defer tm.mu.Unlock()

	// Enforce session limit
	if len(tm.sessions) >= maxTerminalSessions {
		return fmt.Errorf("maximum terminal sessions (%d) reached", maxTerminalSessions)
	}

	// Check if session already exists
	if _, exists := tm.sessions[sessionID]; exists {
		return fmt.Errorf("session %s already exists", sessionID)
	}

	log.Printf("Starting RoMON terminal session %s -> peer %s (%dx%d)", sessionID, mac, cols, rows)

	// SSH to local RouterOS (same as regular terminal)
	sshConfig := &ssh.ClientConfig{
		User: tm.config.RouterOSUser,
		Auth: []ssh.AuthMethod{
			ssh.Password(tm.config.RouterOSPass),
		},
		HostKeyCallback: ssh.InsecureIgnoreHostKey(),
		Timeout:         10 * time.Second,
	}

	sshHost := fmt.Sprintf("%s:22", tm.config.RouterOSHost)
	client, err := ssh.Dial("tcp", sshHost, sshConfig)
	if err != nil {
		tm.sendTerminalStatus(sessionID, false, fmt.Sprintf("SSH connection failed: %v", err))
		return fmt.Errorf("SSH dial failed: %w", err)
	}

	session, err := client.NewSession()
	if err != nil {
		client.Close()
		tm.sendTerminalStatus(sessionID, false, fmt.Sprintf("Session creation failed: %v", err))
		return fmt.Errorf("session creation failed: %w", err)
	}

	modes := ssh.TerminalModes{
		ssh.ECHO:          1,
		ssh.TTY_OP_ISPEED: 14400,
		ssh.TTY_OP_OSPEED: 14400,
	}

	if err := session.RequestPty("xterm-256color", rows, cols, modes); err != nil {
		session.Close()
		client.Close()
		tm.sendTerminalStatus(sessionID, false, fmt.Sprintf("PTY request failed: %v", err))
		return fmt.Errorf("PTY request failed: %w", err)
	}

	stdin, err := session.StdinPipe()
	if err != nil {
		session.Close()
		client.Close()
		tm.sendTerminalStatus(sessionID, false, fmt.Sprintf("Stdin pipe failed: %v", err))
		return fmt.Errorf("stdin pipe failed: %w", err)
	}

	stdout, err := session.StdoutPipe()
	if err != nil {
		session.Close()
		client.Close()
		tm.sendTerminalStatus(sessionID, false, fmt.Sprintf("Stdout pipe failed: %v", err))
		return fmt.Errorf("stdout pipe failed: %w", err)
	}

	if err := session.Shell(); err != nil {
		session.Close()
		client.Close()
		tm.sendTerminalStatus(sessionID, false, fmt.Sprintf("Shell start failed: %v", err))
		return fmt.Errorf("shell start failed: %w", err)
	}

	// RoMON chaining sequence
	// 1. Wait for initial RouterOS prompt
	if err := waitForPrompt(stdout, 10*time.Second); err != nil {
		session.Close()
		client.Close()
		tm.sendTerminalStatus(sessionID, false, "Timed out waiting for gateway prompt")
		return fmt.Errorf("gateway prompt timeout: %w", err)
	}

	// 2. Validate MAC and username to prevent command injection
	macRe := regexp.MustCompile(`^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$`)
	userRe := regexp.MustCompile(`^[A-Za-z0-9._@-]+$`)
	if !macRe.MatchString(mac) {
		session.Close()
		client.Close()
		tm.sendTerminalStatus(sessionID, false, "Invalid MAC address format")
		return fmt.Errorf("invalid MAC address: %s", mac)
	}
	if !userRe.MatchString(user) {
		session.Close()
		client.Close()
		tm.sendTerminalStatus(sessionID, false, "Invalid username format")
		return fmt.Errorf("invalid username: %s", user)
	}

	// 3. Send RoMON SSH command
	cmd := fmt.Sprintf("/tool/romon/ssh address=%s user=%s\n", mac, user)
	if _, err := stdin.Write([]byte(cmd)); err != nil {
		session.Close()
		client.Close()
		return fmt.Errorf("failed to send romon command: %w", err)
	}

	// 3. Wait for password prompt
	if err := waitForPattern(stdout, "password:", 10*time.Second); err != nil {
		session.Close()
		client.Close()
		tm.sendTerminalStatus(sessionID, false, "Timed out waiting for password prompt")
		return fmt.Errorf("password prompt timeout: %w", err)
	}

	// 4. Send password
	if _, err := stdin.Write([]byte(password + "\n")); err != nil {
		session.Close()
		client.Close()
		return fmt.Errorf("failed to send password: %w", err)
	}

	// 5. Wait for successful login
	if err := waitForLogin(stdout, 10*time.Second); err != nil {
		session.Close()
		client.Close()
		tm.sendTerminalStatus(sessionID, false, "RoMON peer authentication failed")
		return fmt.Errorf("login failed: %w", err)
	}

	// Create session and start normal read loop
	ctx, cancel := context.WithCancel(context.Background())

	ts := &TerminalSession{
		id:      sessionID,
		client:  client,
		session: session,
		stdin:   stdin,
		cols:    cols,
		rows:    rows,
		cancel:  cancel,
		onOutput: func(sid string, data []byte) {
			tm.sendTerminalOutput(sid, data)
		},
		onClose: func(sid string) {
			tm.CloseSession(sid)
		},
	}

	tm.sessions[sessionID] = ts

	// Start reading stdout in goroutine with context
	go ts.readOutput(ctx, stdout)

	// Send success status
	tm.sendTerminalStatus(sessionID, true, "")

	log.Printf("RoMON terminal session %s established -> peer %s", sessionID, mac)
	return nil
}

// readResult holds the result of an async read operation
type readResult struct {
	n   int
	err error
}

// waitForPrompt reads stdout until a RouterOS prompt is detected.
func waitForPrompt(r io.Reader, timeout time.Duration) error {
	return waitForPatterns(r, []string{"> ", "] "}, timeout)
}

// waitForPattern reads stdout until the pattern appears (case-insensitive).
func waitForPattern(r io.Reader, pattern string, timeout time.Duration) error {
	return waitForPatterns(r, []string{pattern}, timeout)
}

// waitForLogin reads stdout until login success or failure is detected.
func waitForLogin(r io.Reader, timeout time.Duration) error {
	buf := make([]byte, 4096)
	deadline := time.Now().Add(timeout)
	var accumulated string

	for {
		remaining := time.Until(deadline)
		if remaining <= 0 {
			return fmt.Errorf("timeout waiting for login")
		}

		ch := make(chan readResult, 1)
		go func() {
			n, err := r.Read(buf)
			ch <- readResult{n: n, err: err}
		}()

		select {
		case result := <-ch:
			if result.err != nil {
				return fmt.Errorf("read error: %w", result.err)
			}
			accumulated += strings.ToLower(string(buf[:result.n]))

			// Check for success patterns (RouterOS banner or any user prompt)
			if strings.Contains(accumulated, "mikrotik routeros") ||
				strings.Contains(accumulated, "[@") ||
				strings.Contains(accumulated, "] >") ||
				strings.Contains(accumulated, "> ") {
				return nil
			}

			// Check for failure (password prompt after sending creds means auth failed)
			if strings.Count(accumulated, "password:") > 0 {
				return fmt.Errorf("authentication failed")
			}

		case <-time.After(remaining):
			return fmt.Errorf("timeout waiting for login")
		}
	}
}

// waitForPatterns reads stdout until one of the patterns is found (case-insensitive).
func waitForPatterns(r io.Reader, patterns []string, timeout time.Duration) error {
	buf := make([]byte, 4096)
	deadline := time.Now().Add(timeout)
	var accumulated string

	for {
		remaining := time.Until(deadline)
		if remaining <= 0 {
			return fmt.Errorf("timeout")
		}

		ch := make(chan readResult, 1)
		go func() {
			n, err := r.Read(buf)
			ch <- readResult{n: n, err: err}
		}()

		select {
		case result := <-ch:
			if result.err != nil {
				return fmt.Errorf("read error: %w", result.err)
			}
			accumulated += strings.ToLower(string(buf[:result.n]))

			for _, p := range patterns {
				if strings.Contains(accumulated, strings.ToLower(p)) {
					return nil
				}
			}

		case <-time.After(remaining):
			return fmt.Errorf("timeout")
		}
	}
}

// RunCommand executes a single command via SSH and returns the output
// This is used for one-shot commands like /export that need CLI access
func (tm *TerminalManager) RunCommand(command string) (string, error) {
	log.Printf("Running SSH command: %s", command)

	// SSH connection config
	sshConfig := &ssh.ClientConfig{
		User: tm.config.RouterOSUser,
		Auth: []ssh.AuthMethod{
			ssh.Password(tm.config.RouterOSPass),
		},
		HostKeyCallback: ssh.InsecureIgnoreHostKey(),
		Timeout:         30 * time.Second,
	}

	// Connect to RouterOS SSH
	sshHost := fmt.Sprintf("%s:22", tm.config.RouterOSHost)
	client, err := ssh.Dial("tcp", sshHost, sshConfig)
	if err != nil {
		return "", fmt.Errorf("SSH connection failed: %w", err)
	}
	defer client.Close()

	// Create session
	session, err := client.NewSession()
	if err != nil {
		return "", fmt.Errorf("SSH session failed: %w", err)
	}
	defer session.Close()

	// Run the command with a timeout to prevent indefinite blocking
	type cmdResult struct {
		output []byte
		err    error
	}
	ch := make(chan cmdResult, 1)
	go func() {
		out, err := session.CombinedOutput(command)
		ch <- cmdResult{out, err}
	}()

	select {
	case r := <-ch:
		if r.err != nil {
			// For /export, RouterOS may return exit status 1 even on success
			// Check if we got meaningful output
			if len(r.output) > 0 {
				log.Printf("Command returned error but has output (%d bytes), using output", len(r.output))
				return string(r.output), nil
			}
			return "", fmt.Errorf("command failed: %w", r.err)
		}
		log.Printf("Command completed, output size: %d bytes", len(r.output))
		return string(r.output), nil
	case <-time.After(120 * time.Second):
		return "", fmt.Errorf("command timed out after 120s")
	}
}
