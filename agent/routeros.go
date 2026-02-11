package main

import (
	"fmt"
	"log"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/go-routeros/routeros/v3"
)

// RouterOSClient manages the connection to the local RouterOS API
type RouterOSClient struct {
	config   *Config
	client   *routeros.Client
	mu       sync.Mutex
	fetchPool chan *routeros.Client // Pool of connections for FetchData
}

// SystemInfo contains RouterOS system information
type SystemInfo struct {
	Identity     string `json:"identity"`
	Serial       string `json:"serial"`
	Board        string `json:"board"`
	Version      string `json:"version"`
	Architecture string `json:"architecture"`
}

// SystemResources contains resource usage information
type SystemResources struct {
	Uptime      string  `json:"uptime"`
	CPULoad     int     `json:"cpu_load"`
	MemoryFree  int64   `json:"memory_free"`
	MemoryTotal int64   `json:"memory_total"`
	MemoryUsed  float64 `json:"memory_used_percent"`
	DiskFree    int64   `json:"disk_free,omitempty"`
	DiskTotal   int64   `json:"disk_total,omitempty"`
}

const fetchPoolSize = 3

// NewRouterOSClient creates a new RouterOS API client
func NewRouterOSClient(config *Config) *RouterOSClient {
	return &RouterOSClient{
		config:    config,
		fetchPool: make(chan *routeros.Client, fetchPoolSize),
	}
}

// Connect establishes connection to RouterOS API
func (r *RouterOSClient) Connect() error {
	r.mu.Lock()
	defer r.mu.Unlock()

	addr := r.config.RouterOSAddr()
	log.Printf("Connecting to RouterOS API at %s", addr)

	client, err := routeros.Dial(addr, r.config.RouterOSUser, r.config.RouterOSPass)
	if err != nil {
		return fmt.Errorf("failed to connect to RouterOS: %w", err)
	}

	r.client = client
	log.Println("Connected to RouterOS API")
	return nil
}

// ConnectWithRetry attempts to connect with retries
func (r *RouterOSClient) ConnectWithRetry(maxAttempts int, delay time.Duration) error {
	var lastErr error
	for i := 0; i < maxAttempts; i++ {
		if err := r.Connect(); err != nil {
			lastErr = err
			log.Printf("RouterOS connection attempt %d/%d failed: %v", i+1, maxAttempts, err)
			time.Sleep(delay)
			continue
		}
		return nil
	}
	return fmt.Errorf("failed to connect after %d attempts: %w", maxAttempts, lastErr)
}

// Close closes the RouterOS connection and drains the fetch pool
func (r *RouterOSClient) Close() {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.client != nil {
		r.client.Close()
		r.client = nil
	}
	// Drain and close pooled connections
	for {
		select {
		case c := <-r.fetchPool:
			c.Close()
		default:
			return
		}
	}
}

// GetSystemInfo retrieves system identity and hardware info
func (r *RouterOSClient) GetSystemInfo() (*SystemInfo, error) {
	r.mu.Lock()
	defer r.mu.Unlock()

	if r.client == nil {
		return nil, fmt.Errorf("not connected")
	}

	info := &SystemInfo{}

	// Get identity
	reply, err := r.client.Run("/system/identity/print")
	if err == nil && len(reply.Re) > 0 {
		info.Identity = reply.Re[0].Map["name"]
	}

	// Get resource info (includes board, version, architecture)
	reply, err = r.client.Run("/system/resource/print")
	if err == nil && len(reply.Re) > 0 {
		m := reply.Re[0].Map
		info.Board = m["board-name"]
		info.Version = m["version"]
		info.Architecture = m["architecture-name"]
	}

	// Get serial number from routerboard
	reply, err = r.client.Run("/system/routerboard/print")
	if err == nil && len(reply.Re) > 0 {
		info.Serial = reply.Re[0].Map["serial-number"]
	}

	// Fallback serial to identity if not available
	if info.Serial == "" {
		info.Serial = info.Identity
	}

	return info, nil
}

// GetSystemResources retrieves current resource usage
func (r *RouterOSClient) GetSystemResources() (*SystemResources, error) {
	r.mu.Lock()
	defer r.mu.Unlock()

	if r.client == nil {
		return nil, fmt.Errorf("not connected")
	}

	reply, err := r.client.Run("/system/resource/print")
	if err != nil {
		// Handle !empty response (no data) - not a real error
		if strings.Contains(err.Error(), "!empty") || strings.Contains(err.Error(), "unknown RouterOS reply word") {
			return &SystemResources{}, nil
		}
		return nil, err
	}

	if len(reply.Re) == 0 {
		// Return empty resources instead of error
		return &SystemResources{}, nil
	}

	m := reply.Re[0].Map
	res := &SystemResources{
		Uptime:  m["uptime"],
		CPULoad: parseInt(m["cpu-load"]),
	}

	res.MemoryFree = parseInt64(m["free-memory"])
	res.MemoryTotal = parseInt64(m["total-memory"])
	if res.MemoryTotal > 0 {
		res.MemoryUsed = float64(res.MemoryTotal-res.MemoryFree) / float64(res.MemoryTotal) * 100
	}

	res.DiskFree = parseInt64(m["free-hdd-space"])
	res.DiskTotal = parseInt64(m["total-hdd-space"])

	return res, nil
}

// GetInterfaces retrieves interface list with status
func (r *RouterOSClient) GetInterfaces() ([]map[string]interface{}, error) {
	r.mu.Lock()
	defer r.mu.Unlock()

	if r.client == nil {
		return nil, fmt.Errorf("not connected")
	}

	reply, err := r.client.Run("/interface/print")
	if err != nil {
		// Handle !empty response (no data) - not a real error
		if strings.Contains(err.Error(), "!empty") || strings.Contains(err.Error(), "unknown RouterOS reply word") {
			return []map[string]interface{}{}, nil
		}
		return nil, err
	}

	result := make([]map[string]interface{}, 0, len(reply.Re))
	for _, re := range reply.Re {
		iface := map[string]interface{}{
			"name":     re.Map["name"],
			"type":     re.Map["type"],
			"running":  re.Map["running"] == "true",
			"disabled": re.Map["disabled"] == "true",
		}
		if mac, ok := re.Map["mac-address"]; ok {
			iface["mac_address"] = mac
		}
		if mtu, ok := re.Map["mtu"]; ok {
			iface["mtu"] = mtu
		}
		result = append(result, iface)
	}

	return result, nil
}

// RunCommand executes an arbitrary RouterOS command
func (r *RouterOSClient) RunCommand(command string) ([]map[string]string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()

	if r.client == nil {
		return nil, fmt.Errorf("not connected")
	}

	// Parse command into path and arguments
	parts := strings.Fields(command)
	if len(parts) == 0 {
		return nil, fmt.Errorf("empty command")
	}

	reply, err := r.client.Run(parts...)
	if err != nil {
		// Handle !empty response (no data) - not a real error
		// RouterOS returns !empty when a resource has no entries
		if strings.Contains(err.Error(), "!empty") || strings.Contains(err.Error(), "unknown RouterOS reply word") {
			return []map[string]string{}, nil
		}
		return nil, err
	}

	result := make([]map[string]string, 0, len(reply.Re))
	for _, re := range reply.Re {
		result = append(result, re.Map)
	}

	return result, nil
}

// getFetchClient returns a pooled connection or dials a new one
func (r *RouterOSClient) getFetchClient() (*routeros.Client, error) {
	select {
	case c := <-r.fetchPool:
		return c, nil
	default:
		return routeros.Dial(r.config.RouterOSAddr(), r.config.RouterOSUser, r.config.RouterOSPass)
	}
}

// returnFetchClient returns a connection to the pool, or closes it if pool is full
func (r *RouterOSClient) returnFetchClient(c *routeros.Client) {
	select {
	case r.fetchPool <- c:
		// Returned to pool
	default:
		// Pool full, close connection
		c.Close()
	}
}

// FetchData retrieves data for a specific resource path
// Uses pooled isolated connections to avoid response mixing with heartbeat goroutine
func (r *RouterOSClient) FetchData(resource string) ([]map[string]string, error) {
	// Map frontend resource names to RouterOS API paths
	pathMap := map[string]string{
		"/interface":            "/interface/print",
		"/ip/address":           "/ip/address/print",
		"/ip/route":             "/ip/route/print",
		"/ip/arp":               "/ip/arp/print",
		"/ip/firewall/filter":   "/ip/firewall/filter/print",
		"/ip/firewall/nat":      "/ip/firewall/nat/print",
		"/ip/dhcp-server/lease": "/ip/dhcp-server/lease/print",
		"/ip/neighbor":          "/ip/neighbor/print",
		"/system/resource":      "/system/resource/print",
	}

	path, ok := pathMap[resource]
	if !ok {
		// Try direct path with /print suffix
		path = resource + "/print"
	}

	// Get a connection from pool (or dial a new one)
	client, err := r.getFetchClient()
	if err != nil {
		return nil, fmt.Errorf("failed to connect: %w", err)
	}

	// Parse command into path and arguments
	parts := strings.Fields(path)
	if len(parts) == 0 {
		r.returnFetchClient(client)
		return nil, fmt.Errorf("empty command")
	}

	reply, err := client.Run(parts...)
	if err != nil {
		// Handle !empty response (no data) - not a real error
		if strings.Contains(err.Error(), "!empty") || strings.Contains(err.Error(), "unknown RouterOS reply word") {
			r.returnFetchClient(client)
			return []map[string]string{}, nil
		}
		// Connection error — don't return to pool
		client.Close()
		return nil, err
	}

	// Return healthy connection to pool
	r.returnFetchClient(client)

	result := make([]map[string]string, 0, len(reply.Re))
	for _, re := range reply.Re {
		result = append(result, re.Map)
	}

	return result, nil
}

// ExportConfig exports the full RouterOS configuration
func (r *RouterOSClient) ExportConfig() (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()

	if r.client == nil {
		return "", fmt.Errorf("not connected")
	}

	// Run /export command - returns configuration as lines
	reply, err := r.client.Run("/export")
	if err != nil {
		return "", fmt.Errorf("export failed: %w", err)
	}

	// Collect all output lines
	var lines []string
	for _, re := range reply.Re {
		// The export output comes as "ret" key in map
		if ret, ok := re.Map["ret"]; ok {
			lines = append(lines, ret)
		}
	}

	// Also check for any other output format
	if len(lines) == 0 {
		// Try alternative: run command and collect all map values
		for _, re := range reply.Re {
			for _, v := range re.Map {
				lines = append(lines, v)
			}
		}
	}

	return strings.Join(lines, "\n"), nil
}

// Helper functions
func parseInt(s string) int {
	v, _ := strconv.Atoi(s)
	return v
}

func parseInt64(s string) int64 {
	v, _ := strconv.ParseInt(s, 10, 64)
	return v
}
