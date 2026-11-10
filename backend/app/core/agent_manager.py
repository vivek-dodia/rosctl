"""
Agent Manager - tracks connected WebSocket agents and routes messages.
"""
import asyncio
import json
import logging
import secrets
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Dict, Optional, Callable, Any
from fastapi import WebSocket

logger = logging.getLogger(__name__)


@dataclass
class TerminalSession:
    """Represents a terminal session bridging frontend to agent."""
    session_id: str
    serial: str
    frontend_ws: WebSocket
    cols: int = 120
    rows: int = 40
    created_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


@dataclass
class AgentConnection:
    """Represents a connected agent."""
    websocket: WebSocket
    serial: str
    device_id: Optional[int] = None
    device_token: Optional[str] = None
    enrollment_key: Optional[str] = None
    identity: Optional[str] = None
    connected_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    last_heartbeat: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    adopted: bool = False

    # System info from registration
    board: Optional[str] = None
    version: Optional[str] = None
    architecture: Optional[str] = None
    agent_version: Optional[str] = None

    # Pending command responses
    pending_commands: Dict[str, asyncio.Future] = field(default_factory=dict)

    # Active terminal sessions for this agent
    terminal_sessions: Dict[str, "TerminalSession"] = field(default_factory=dict)


class AgentManager:
    """Manages WebSocket connections from container agents."""

    def __init__(self):
        # Map serial -> AgentConnection
        self._agents: Dict[str, AgentConnection] = {}
        # Map device_token -> serial (for quick lookup)
        self._token_to_serial: Dict[str, str] = {}
        # Lock for thread safety
        self._lock = asyncio.Lock()

    async def register_agent(
        self,
        websocket: WebSocket,
        serial: str,
        enrollment_key: Optional[str] = None,
        device_token: Optional[str] = None,
        **kwargs
    ) -> AgentConnection:
        """Register a new agent connection."""
        async with self._lock:
            # Close existing connection if any
            if serial in self._agents:
                old_agent = self._agents[serial]
                # Cancel pending command futures from old connection
                for cmd_id, future in old_agent.pending_commands.items():
                    if not future.done():
                        future.cancel()
                old_agent.pending_commands.clear()
                try:
                    await old_agent.websocket.close(code=1000, reason="Replaced by new connection")
                except Exception:
                    pass
                logger.info(f"Replaced existing connection for {serial}")

            agent = AgentConnection(
                websocket=websocket,
                serial=serial,
                enrollment_key=enrollment_key,
                device_token=device_token,
                identity=kwargs.get("identity"),
                board=kwargs.get("board"),
                version=kwargs.get("version"),
                architecture=kwargs.get("architecture"),
                agent_version=kwargs.get("agent_version"),
            )

            self._agents[serial] = agent
            if device_token:
                self._token_to_serial[device_token] = serial
                agent.adopted = True

            logger.info(f"Agent registered: {serial} (adopted={agent.adopted})")
            return agent

    async def unregister_agent(self, serial: str, connection: Optional[AgentConnection] = None) -> bool:
        """
        Remove an agent connection and clean up pending commands.

        Pass the handler's own ``connection`` so a reconnect race cannot drop the wrong socket:
        when an agent reconnects, ``register_agent`` replaces the old entry and closes the old
        socket, whose handler then reaches its cleanup — without the identity check it would
        pop the *new* connection and the device would look offline while it is live.
        Returns True when an entry was actually removed.
        """
        async with self._lock:
            current = self._agents.get(serial)
            if current is None:
                return False
            if connection is not None and current is not connection:
                logger.debug(f"Agent {serial}: stale connection cleanup skipped (already replaced)")
                return False
            agent = self._agents.pop(serial)
            if agent.device_token and self._token_to_serial.get(agent.device_token) == serial:
                del self._token_to_serial[agent.device_token]
            # Cancel any pending command futures to prevent leaks
            for cmd_id, future in agent.pending_commands.items():
                if not future.done():
                    future.cancel()
            agent.pending_commands.clear()
            logger.info(f"Agent unregistered: {serial}")
            return True

    async def disconnect_all(self, code: int, reason: str) -> int:
        """Close every agent socket. Each socket's handler then runs its normal cleanup
        (unregister, mark the device offline). Returns how many sockets were closed."""
        async with self._lock:
            agents = list(self._agents.values())
        closed = 0
        for agent in agents:
            try:
                await agent.websocket.close(code=code, reason=reason)
                closed += 1
            except Exception as e:  # noqa: BLE001 - already closing or gone
                logger.debug(f"Agent {agent.serial}: close failed: {e}")
        if closed:
            logger.info(f"Disconnected {closed} agent(s): {reason}")
        return closed

    async def get_agent(self, serial: str) -> Optional[AgentConnection]:
        """Get agent by serial."""
        return self._agents.get(serial)

    async def get_agent_by_token(self, token: str) -> Optional[AgentConnection]:
        """Get agent by device token."""
        serial = self._token_to_serial.get(token)
        if serial:
            return self._agents.get(serial)
        return None

    async def update_heartbeat(self, serial: str, metrics: dict):
        """Update agent's last heartbeat time and metrics."""
        agent = self._agents.get(serial)
        if agent:
            agent.last_heartbeat = datetime.now(timezone.utc)

    async def mark_adopted(self, serial: str, device_id: int, device_token: str):
        """Mark an agent as adopted and send adoption message."""
        agent = self._agents.get(serial)
        if agent:
            agent.adopted = True
            agent.device_id = device_id
            agent.device_token = device_token
            self._token_to_serial[device_token] = serial

            # Send adoption message to agent
            await self.send_to_agent(serial, {
                "type": "adopted",
                "payload": {
                    "device_id": device_id,
                    "device_token": device_token,
                }
            })
            logger.info(f"Agent {serial} marked as adopted")

    async def send_to_agent(self, serial: str, message: dict) -> bool:
        """Send a message to a specific agent."""
        agent = self._agents.get(serial)
        if not agent:
            logger.warning(f"Agent not found: {serial}")
            return False

        try:
            await agent.websocket.send_json(message)
            return True
        except Exception as e:
            logger.error(f"Failed to send to agent {serial}: {e}")
            return False

    async def send_command(
        self,
        serial: str,
        command_id: str,
        command_type: str,
        command: str,
        timeout: int = 30
    ) -> Optional[dict]:
        """Send a command to an agent and wait for response."""
        agent = self._agents.get(serial)
        if not agent:
            return None

        # Create future for response
        future = asyncio.get_event_loop().create_future()
        agent.pending_commands[command_id] = future

        # Map command_type to message type
        if command_type == "exec":
            msg_type = "command"
        elif command_type == "backup":
            msg_type = "backup"
        else:
            msg_type = "fetch"

        # Send command
        await self.send_to_agent(serial, {
            "type": msg_type,
            "payload": {
                "id": command_id,
                "command": command,
                "resource": command,  # For fetch type
                "timeout": timeout,
            }
        })

        try:
            # Wait for response with timeout
            result = await asyncio.wait_for(future, timeout=timeout)
            return result
        except asyncio.TimeoutError:
            logger.warning(f"Command {command_id} timed out")
            return {"success": False, "error": "Command timed out"}
        finally:
            agent.pending_commands.pop(command_id, None)

    async def handle_response(self, serial: str, command_id: str, response: dict):
        """Handle a command response from an agent."""
        agent = self._agents.get(serial)
        if agent and command_id in agent.pending_commands:
            future = agent.pending_commands[command_id]
            if not future.done():
                future.set_result(response)

    def is_connected(self, serial: str) -> bool:
        """Check if an agent is connected."""
        return serial in self._agents

    def get_connected_serials(self) -> list[str]:
        """Get list of connected agent serials."""
        return list(self._agents.keys())

    def get_connection_count(self) -> int:
        """Get number of connected agents."""
        return len(self._agents)

    # ============== Terminal Session Management ==============

    async def start_terminal_session(
        self,
        serial: str,
        session_id: str,
        frontend_ws: WebSocket,
        cols: int = 120,
        rows: int = 40,
    ) -> bool:
        """Start a terminal session for an agent device."""
        agent = self._agents.get(serial)
        if not agent:
            logger.warning(f"Cannot start terminal: agent {serial} not connected")
            return False

        # Create terminal session
        session = TerminalSession(
            session_id=session_id,
            serial=serial,
            frontend_ws=frontend_ws,
            cols=cols,
            rows=rows,
        )
        agent.terminal_sessions[session_id] = session

        # Send terminal_start to agent
        success = await self.send_to_agent(serial, {
            "type": "terminal_start",
            "payload": {
                "session_id": session_id,
                "cols": cols,
                "rows": rows,
            }
        })

        if not success:
            del agent.terminal_sessions[session_id]
            return False

        logger.info(f"Terminal session {session_id} started for agent {serial}")
        return True

    async def send_terminal_input(self, serial: str, session_id: str, data: str) -> bool:
        """Send terminal input to agent (data is base64 encoded)."""
        return await self.send_to_agent(serial, {
            "type": "terminal_input",
            "payload": {
                "session_id": session_id,
                "data": data,
            }
        })

    async def resize_terminal(self, serial: str, session_id: str, cols: int, rows: int) -> bool:
        """Resize terminal session."""
        agent = self._agents.get(serial)
        if agent and session_id in agent.terminal_sessions:
            agent.terminal_sessions[session_id].cols = cols
            agent.terminal_sessions[session_id].rows = rows

        return await self.send_to_agent(serial, {
            "type": "terminal_resize",
            "payload": {
                "session_id": session_id,
                "cols": cols,
                "rows": rows,
            }
        })

    async def close_terminal_session(self, serial: str, session_id: str):
        """Close a terminal session."""
        agent = self._agents.get(serial)
        if agent and session_id in agent.terminal_sessions:
            del agent.terminal_sessions[session_id]

            # Send close to agent
            await self.send_to_agent(serial, {
                "type": "terminal_close",
                "payload": {
                    "session_id": session_id,
                }
            })
            logger.info(f"Terminal session {session_id} closed for agent {serial}")

    async def handle_terminal_output(self, serial: str, session_id: str, data: str):
        """Route terminal output from agent to frontend WebSocket."""
        agent = self._agents.get(serial)
        if not agent:
            return

        session = agent.terminal_sessions.get(session_id)
        if not session:
            logger.warning(f"Terminal output for unknown session {session_id}")
            return

        try:
            await session.frontend_ws.send_json({
                "type": "output",
                "data": data,
            })
        except Exception as e:
            logger.error(f"Failed to send terminal output to frontend: {e}")
            # Clean up dead session
            await self.close_terminal_session(serial, session_id)

    async def handle_terminal_status(self, serial: str, session_id: str, connected: bool, error: str = None):
        """Route terminal status from agent to frontend WebSocket."""
        agent = self._agents.get(serial)
        if not agent:
            return

        session = agent.terminal_sessions.get(session_id)
        if not session:
            logger.warning(f"Terminal status for unknown session {session_id}")
            return

        try:
            msg = {"type": "status", "connected": connected}
            if error:
                msg = {"type": "error", "message": error}
            await session.frontend_ws.send_json(msg)
        except Exception as e:
            logger.error(f"Failed to send terminal status to frontend: {e}")

    def get_terminal_session(self, serial: str, session_id: str) -> Optional[TerminalSession]:
        """Get a terminal session by ID."""
        agent = self._agents.get(serial)
        if agent:
            return agent.terminal_sessions.get(session_id)
        return None


# Global instance
agent_manager = AgentManager()
