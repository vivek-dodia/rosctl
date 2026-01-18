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

    # Device operations - moderate limits
    "device_command": "30/minute",
    "device_create": "10/minute",
    "device_test": "10/minute",

    # General API - relaxed limits
    "default": "100/minute",
}
