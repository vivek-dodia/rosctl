.PHONY: build build-all docker clean test

BINARY_NAME=rosctl-agent
VERSION?=1.0.0
IMAGE_NAME=ghcr.io/vivek-dodia/rosctl-agent

# Build for current platform
build:
	CGO_ENABLED=0 go build -ldflags="-s -w -X main.AgentVersion=$(VERSION)" -o $(BINARY_NAME) .

# Build for RouterOS targets (ARM64 and AMD64)
build-arm64:
	CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -ldflags="-s -w -X main.AgentVersion=$(VERSION)" -o $(BINARY_NAME)-linux-arm64 .

build-amd64:
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -ldflags="-s -w -X main.AgentVersion=$(VERSION)" -o $(BINARY_NAME)-linux-amd64 .

build-all: build-arm64 build-amd64

# Build multi-arch Docker image
docker:
	docker buildx build --platform linux/arm64,linux/amd64 \
		-t $(IMAGE_NAME):$(VERSION) \
		-t $(IMAGE_NAME):latest \
		--push .

# Build and load locally (single arch)
docker-local:
	docker build -t $(IMAGE_NAME):local .

# Clean build artifacts
clean:
	rm -f $(BINARY_NAME) $(BINARY_NAME)-linux-*
	go clean

# Run tests
test:
	go test -v ./...

# Download dependencies
deps:
	go mod download
	go mod tidy

# Show binary size
size: build
	ls -lh $(BINARY_NAME)
	@echo "---"
	@file $(BINARY_NAME)
