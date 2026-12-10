FROM python:3.12-slim

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y \
    gcc \
    libpq-dev \
    iputils-ping \
    && rm -rf /var/lib/apt/lists/*

# Install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY . .
RUN chmod +x /app/docker-entrypoint.sh

# Build-time version info. Kept last: these change on every commit, and anything after them is
# rebuilt, so the system packages and Python dependencies above stay cached.
ARG GIT_COMMIT=unknown
ARG BUILD_VERSION=dev

ENV GIT_COMMIT=${GIT_COMMIT}
ENV BUILD_VERSION=${BUILD_VERSION}

# Expose port
EXPOSE 8000

# Migrate, then run the application (see docker-entrypoint.sh)
ENTRYPOINT ["/app/docker-entrypoint.sh"]
