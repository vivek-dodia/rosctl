"""Rate limiting configuration for API endpoints."""
from slowapi import Limiter
from slowapi.util import get_remote_address

# Create limiter instance using client IP as key
limiter = Limiter(key_func=get_remote_address)

# Rate limit configurations
RATE_LIMITS = {
    # Auth endpoints - stricter limits to prevent brute force
    "login": "5/minute",
    "register": "3/minute",

    # Device operations - higher limits for dashboard usage
    # Each section makes API calls, and auto-refresh runs every 5-15 seconds
    "device_command": "300/minute",
    "device_create": "10/minute",
    "device_test": "30/minute",

    # Destructive operations - strict limits to prevent accidental/malicious data loss
    "delete": "10/minute",

    # General API - relaxed limits
    "default": "100/minute",
}
