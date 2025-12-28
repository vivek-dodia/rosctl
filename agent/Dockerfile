# Build stage
FROM --platform=$BUILDPLATFORM golang:1.22-alpine AS builder

ARG TARGETPLATFORM
ARG TARGETOS
ARG TARGETARCH

WORKDIR /app

# Install build dependencies
RUN apk add --no-cache git ca-certificates

# Copy go mod files
COPY go.mod go.sum* ./

# Copy source code
COPY *.go ./

# Download dependencies and tidy
RUN go mod tidy && go mod download

# Build with optimizations for small binary
RUN CGO_ENABLED=0 GOOS=${TARGETOS} GOARCH=${TARGETARCH} \
    go build -ldflags="-s -w" -o rosctl-agent .

# Final stage - minimal alpine image for broader compatibility
FROM alpine:3.21

# Install CA certificates
RUN apk add --no-cache ca-certificates

# Copy binary
COPY --from=builder /app/rosctl-agent /rosctl-agent

# Create data directory
RUN mkdir -p /data
VOLUME ["/data"]

ENTRYPOINT ["/rosctl-agent"]
