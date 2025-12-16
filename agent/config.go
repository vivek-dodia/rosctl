package main

import (
	"fmt"
	"os"
	"strings"
)

// Config holds the agent configuration loaded from environment variables
type Config struct {
	// rosctl controller WebSocket URL
	RosctlURL string

	// Enrollment key for initial registration
	EnrollmentKey string

	// Device token (set after adoption)
	DeviceToken string

	// Device identity (hostname)
	DeviceIdentity string

	// RouterOS API connection
	RouterOSHost string
	RouterOSPort string
	RouterOSUser string
	RouterOSPass string

	// Data directory for persistent storage
	DataDir string
}

// LoadConfig loads configuration from environment variables
func LoadConfig() (*Config, error) {
	cfg := &Config{
		RosctlURL:      getEnv("ROSCTL_URL", ""),
		EnrollmentKey:  getEnv("ENROLLMENT_KEY", ""),
		DeviceIdentity: getEnv("DEVICE_IDENTITY", ""),
		RouterOSHost:   getEnv("ROUTEROS_HOST", "172.17.0.1"),
		RouterOSPort:   getEnv("ROUTEROS_PORT", "8728"),
		RouterOSUser:   getEnv("ROUTEROS_USER", "admin"),
		RouterOSPass:   getEnv("ROUTEROS_PASS", ""),
		DataDir:        getEnv("DATA_DIR", "/data"),
	}

	// Validate required fields
	if cfg.RosctlURL == "" {
		return nil, fmt.Errorf("ROSCTL_URL is required")
	}
	if cfg.EnrollmentKey == "" {
		return nil, fmt.Errorf("ENROLLMENT_KEY is required")
	}

	// Ensure URL has proper WebSocket scheme
	if !strings.HasPrefix(cfg.RosctlURL, "ws://") && !strings.HasPrefix(cfg.RosctlURL, "wss://") {
		// Convert http(s) to ws(s)
		cfg.RosctlURL = strings.Replace(cfg.RosctlURL, "https://", "wss://", 1)
		cfg.RosctlURL = strings.Replace(cfg.RosctlURL, "http://", "ws://", 1)
	}

	// Load device token from file if exists
	tokenPath := cfg.DataDir + "/device_token"
	if data, err := os.ReadFile(tokenPath); err == nil {
		cfg.DeviceToken = strings.TrimSpace(string(data))
	}

	return cfg, nil
}

// SaveDeviceToken persists the device token to disk
func (c *Config) SaveDeviceToken(token string) error {
	c.DeviceToken = token
	tokenPath := c.DataDir + "/device_token"

	// Ensure data directory exists
	if err := os.MkdirAll(c.DataDir, 0755); err != nil {
		return fmt.Errorf("failed to create data dir: %w", err)
	}

	if err := os.WriteFile(tokenPath, []byte(token), 0600); err != nil {
		return fmt.Errorf("failed to save token: %w", err)
	}

	return nil
}

// RouterOSAddr returns the full address for RouterOS API connection
func (c *Config) RouterOSAddr() string {
	return fmt.Sprintf("%s:%s", c.RouterOSHost, c.RouterOSPort)
}

func getEnv(key, fallback string) string {
	if value, ok := os.LookupEnv(key); ok {
		return value
	}
	return fallback
}
