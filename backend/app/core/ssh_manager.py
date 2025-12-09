import asyncio
import base64
import logging
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
import asyncssh
from fastapi import WebSocket

logger = logging.getLogger(__name__)


@dataclass
class SSHSession:
    session_id: str
    device_id: int
    conn: asyncssh.SSHClientConnection
    process: asyncssh.SSHClientProcess
    websocket: WebSocket
    created_at: datetime
    _read_task: asyncio.Task | None = None


class SSHSessionManager:
    """
    Manages SSH connections to RouterOS devices.
    One SSH connection per active terminal session.
    """

    def __init__(self):
        self.sessions: dict[str, SSHSession] = {}

    async def create_session(
        self,
        device_id: int,
        host: str,
        port: int,
        username: str,
        password: str | None,
        websocket: WebSocket,
    ) -> str:
        """
        Opens SSH to device, returns session_id.
        Bridges SSH I/O <-> WebSocket.
        """
        # Build connection kwargs
        connect_kwargs = {
            "host": host,
            "port": port,
            "username": username,
            "password": password,
            "known_hosts": None,
        }

        try:
            logger.info(f"Connecting to SSH {host}:{port} as {username}")
            conn = await asyncssh.connect(**connect_kwargs)
            logger.info(f"SSH connected to {host}:{port}")

            # Request a PTY with xterm-256color
            # Use encoding=None to get raw bytes instead of decoded strings
            logger.info("Requesting PTY...")
            process = await conn.create_process(
                term_type="xterm-256color",
                term_size=(120, 40),
                encoding=None,  # Return raw bytes
            )
            logger.info("PTY created successfully")

            session_id = str(uuid.uuid4())

            session = SSHSession(
                session_id=session_id,
                device_id=device_id,
                conn=conn,
                process=process,
                websocket=websocket,
                created_at=datetime.now(timezone.utc),
            )

            self.sessions[session_id] = session
            logger.info(f"Session {session_id} stored, total sessions: {len(self.sessions)}")

            # Start reading from SSH stdout in background
            session._read_task = asyncio.create_task(
                self._read_ssh_output(session_id)
            )

            return session_id

        except asyncssh.Error as e:
            logger.error(f"asyncssh.Error: {e}")
            raise ConnectionError(f"SSH connection failed: {str(e)}")
        except Exception as e:
            logger.error(f"Connection error: {e}")
            raise ConnectionError(f"Connection error: {str(e)}")

    async def _read_ssh_output(self, session_id: str):
        """Read from SSH stdout and send to WebSocket."""
        session = self.sessions.get(session_id)
        if not session:
            logger.warning(f"Session {session_id} not found in _read_ssh_output")
            return

        logger.info(f"Starting SSH output reader for session {session_id}")

        try:
            while True:
                # Read available data from SSH
                data = await session.process.stdout.read(4096)
                if not data:
                    logger.info(f"SSH stdout closed for session {session_id}")
                    break

                # Convert to bytes for base64 encoding
                # Handle both string and bytes - use utf-8 with surrogateescape for safe round-tripping
                if isinstance(data, str):
                    data_bytes = data.encode('utf-8', errors='surrogateescape')
                else:
                    data_bytes = data

                # Send to WebSocket as base64
                await session.websocket.send_json({
                    "type": "output",
                    "data": base64.b64encode(data_bytes).decode('ascii'),
                })

        except asyncssh.BreakReceived:
            logger.info(f"Break received for session {session_id}")
        except asyncssh.TerminalSizeChanged:
            logger.info(f"Terminal size changed for session {session_id}")
        except Exception as e:
            logger.error(f"SSH read error for session {session_id}: {e}")
            try:
                await session.websocket.send_json({
                    "type": "error",
                    "message": f"SSH read error: {str(e)}",
                })
            except Exception:
                pass
        finally:
            logger.info(f"Closing session {session_id} from _read_ssh_output")
            await self.close_session(session_id)

    async def send_input(self, session_id: str, data: str):
        """Send input to SSH stdin."""
        session = self.sessions.get(session_id)
        if not session:
            raise ValueError("Session not found")

        # Decode base64 input to bytes
        try:
            decoded_bytes = base64.b64decode(data)
        except Exception:
            decoded_bytes = data.encode('utf-8')

        # Write raw bytes since we're using encoding=None
        session.process.stdin.write(decoded_bytes)

    async def resize_terminal(self, session_id: str, cols: int, rows: int):
        """Resize the terminal."""
        session = self.sessions.get(session_id)
        if not session:
            raise ValueError("Session not found")

        session.process.change_terminal_size(cols, rows)

    async def close_session(self, session_id: str):
        """Close an SSH session."""
        session = self.sessions.pop(session_id, None)
        if not session:
            return

        # Cancel read task
        if session._read_task and not session._read_task.done():
            session._read_task.cancel()
            try:
                await session._read_task
            except asyncio.CancelledError:
                pass

        # Close SSH process and connection
        try:
            session.process.close()
        except Exception:
            pass

        try:
            session.conn.close()
        except Exception:
            pass

        # Notify WebSocket that connection is closed
        try:
            await session.websocket.send_json({
                "type": "status",
                "connected": False,
            })
        except Exception:
            pass

    async def close_all(self):
        """Close all sessions (called on shutdown)."""
        session_ids = list(self.sessions.keys())
        for session_id in session_ids:
            await self.close_session(session_id)

    def get_session(self, session_id: str) -> SSHSession | None:
        """Get a session by ID."""
        return self.sessions.get(session_id)

    def get_sessions_for_device(self, device_id: int) -> list[SSHSession]:
        """Get all sessions for a device."""
        return [s for s in self.sessions.values() if s.device_id == device_id]


# Global instance
ssh_manager = SSHSessionManager()
