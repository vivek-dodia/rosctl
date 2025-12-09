"use client"

import type React from "react"

import { useState, useRef, useEffect } from "react"

const initialOutput = [
  "[admin@RB4011-HQ] > ",
  "",
  "  MMM      MMM       KKK                          TTTTTTTTTTT      KKK",
  "  MMMM    MMMM       KKK                          TTTTTTTTTTT      KKK",
  "  MMM MMMM MMM  III  KKK  KKK  RRRRRR     OOOOOO      TTT     III  KKK  KKK",
  "  MMM  MM  MMM  III  KKKKK     RRR  RRR  OOO  OOO     TTT     III  KKKKK",
  "  MMM      MMM  III  KKK KKK   RRRRRR    OOO  OOO     TTT     III  KKK KKK",
  "  MMM      MMM  III  KKK  KKK  RRR  RRR   OOOOOO      TTT     III  KKK  KKK",
  "",
  "  MikroTik RouterOS 7.14.2 (c) 1999-2024       https://www.mikrotik.com/",
  "",
  "[admin@RB4011-HQ] > ",
]

export function TerminalSection() {
  const [history, setHistory] = useState<string[]>(initialOutput)
  const [input, setInput] = useState("")
  const [commandHistory, setCommandHistory] = useState<string[]>([])
  const [historyIndex, setHistoryIndex] = useState(-1)
  const terminalRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight
    }
  }, [history])

  const handleCommand = (cmd: string) => {
    const trimmedCmd = cmd.trim()
    if (!trimmedCmd) return

    setCommandHistory((prev) => [...prev, trimmedCmd])
    setHistoryIndex(-1)

    let response: string[] = []

    if (trimmedCmd === "interface print") {
      response = [
        "Flags: D - dynamic; R - running",
        " #    NAME                 TYPE       MTU L2MTU",
        " 0  R ether1               ether     1500  1580",
        " 1  R ether2               ether     1500  1580",
        " 2    ether3               ether     1500  1580",
        " 3  R bridge1              bridge    1500",
        " 4  R wlan1                wlan      1500",
      ]
    } else if (trimmedCmd === "system resource print") {
      response = [
        "                   uptime: 47d12h34m56s",
        "                  version: 7.14.2 (stable)",
        "               build-time: Mar/14/2024 13:37:45",
        "         factory-software: 7.1",
        "              free-memory: 456.2MiB",
        "             total-memory: 1024.0MiB",
        "                      cpu: ARM",
        "                cpu-count: 4",
        "            cpu-frequency: 1400MHz",
        "                 cpu-load: 23%",
      ]
    } else if (trimmedCmd === "ip address print") {
      response = [
        "Flags: D - dynamic",
        " #   ADDRESS            NETWORK         INTERFACE",
        " 0   192.168.88.1/24    192.168.88.0    bridge1",
        " 1   10.0.0.1/24        10.0.0.0        ether1",
        " 2 D 192.168.1.100/24   192.168.1.0     ether2",
      ]
    } else if (trimmedCmd === "quit" || trimmedCmd === "exit") {
      response = ["Connection closed."]
    } else if (trimmedCmd === "?") {
      response = [
        "Available commands:",
        "  interface    - interface configuration",
        "  ip           - IP configuration",
        "  system       - system settings",
        "  routing      - routing configuration",
        "  quit/exit    - close terminal",
      ]
    } else {
      response = [`bad command name ${trimmedCmd.split(" ")[0]} (line 1 column 1)`]
    }

    setHistory((prev) => [...prev, `[admin@RB4011-HQ] > ${trimmedCmd}`, ...response, ""])
    setInput("")
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleCommand(input)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      if (commandHistory.length > 0) {
        const newIndex = historyIndex < commandHistory.length - 1 ? historyIndex + 1 : historyIndex
        setHistoryIndex(newIndex)
        setInput(commandHistory[commandHistory.length - 1 - newIndex] || "")
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault()
      if (historyIndex > 0) {
        const newIndex = historyIndex - 1
        setHistoryIndex(newIndex)
        setInput(commandHistory[commandHistory.length - 1 - newIndex] || "")
      } else {
        setHistoryIndex(-1)
        setInput("")
      }
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold text-foreground">Terminal</h2>

      {/* Terminal always stays dark for readability */}
      <div
        ref={terminalRef}
        onClick={() => inputRef.current?.focus()}
        className="bg-[#0a0a0a] rounded-lg p-4 h-[500px] overflow-y-auto font-mono text-sm cursor-text"
      >
        {history.map((line, i) => (
          <div key={i} className="text-[#4ADE80] whitespace-pre leading-relaxed">
            {line}
          </div>
        ))}

        <div className="flex items-center text-[#4ADE80]">
          <span>[admin@RB4011-HQ] &gt; </span>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            className="flex-1 bg-transparent outline-none text-[#4ADE80] font-mono"
            autoFocus
          />
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Type <code className="text-foreground">?</code> for help. Use arrow keys for command history.
      </p>
    </div>
  )
}
