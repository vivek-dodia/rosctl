package main

import (
	"log"
	"os"
	"os/signal"
	"syscall"
)

func main() {
	log.SetFlags(log.LstdFlags | log.Lshortfile)
	log.Println("rosctl-agent starting...")

	// Load configuration
	config, err := LoadConfig()
	if err != nil {
		log.Fatalf("Configuration error: %v", err)
	}

	// Create and start agent
	agent := NewAgent(config)

	// Handle graceful shutdown
	sigChan := make(chan os.Signal, 1)
	signal.Notify(sigChan, syscall.SIGINT, syscall.SIGTERM)

	go func() {
		<-sigChan
		log.Println("Shutdown signal received")
		agent.Stop()
		os.Exit(0)
	}()

	// Run agent (blocks)
	if err := agent.Run(); err != nil {
		log.Fatalf("Agent error: %v", err)
	}
}
