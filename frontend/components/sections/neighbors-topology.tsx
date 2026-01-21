"use client"

import { useCallback, useMemo } from "react"
import {
  ReactFlow,
  Node,
  Edge,
  Background,
  Controls,
  useNodesState,
  useEdgesState,
  Handle,
  Position,
} from "@xyflow/react"
import "@xyflow/react/dist/style.css"

interface NeighborData {
  _index?: string
  address?: string
  address4?: string
  address6?: string
  mac_address?: string
  interface?: string
  board?: string
  identity?: string
  platform?: string
  version?: string
  uptime?: string
  software_id?: string
  age?: string
  discovered_by?: string
}

interface DeviceInfo {
  identity?: string
  board?: string
  version?: string
}

interface NeighborsTopologyProps {
  neighbors: NeighborData[]
  deviceInfo?: DeviceInfo
}

interface RootNodeData {
  identity?: string
  board?: string
  version?: string
}

interface NeighborNodeData {
  identity?: string
  address?: string
  address4?: string
  interface?: string
}

// Root device node
function RootDeviceNode({ data }: { data: RootNodeData }) {
  return (
    <div className="relative">
      <Handle type="source" position={Position.Right} className="!w-2 !h-2 !bg-foreground/40 !border-0" />

      <div className="bg-card border border-border rounded-xl px-4 py-3 shadow-lg">
        <div className="text-center">
          <h3 className="text-sm font-semibold text-foreground">
            {data.identity || "This Device"}
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">{data.board || "RouterOS"}</p>
          {data.version && (
            <p className="text-[10px] text-muted-foreground/60">{data.version}</p>
          )}
        </div>
      </div>
    </div>
  )
}

// Neighbor device node - compact horizontal layout
function NeighborNode({ data }: { data: NeighborNodeData }) {
  return (
    <div className="relative">
      <Handle
        type="target"
        position={Position.Left}
        className="!w-2 !h-2 !border-0 !bg-foreground/30"
      />

      <div className="bg-card border border-border rounded-md px-2.5 py-1.5 shadow-sm hover:shadow-md transition-shadow flex items-center gap-2 whitespace-nowrap">
        <span className="text-xs font-medium text-foreground">
          {data.identity || "Unknown"}
        </span>
        {(data.address || data.address4) && (
          <span className="text-[10px] text-muted-foreground font-mono">
            {data.address || data.address4}
          </span>
        )}
        <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-secondary text-muted-foreground">
          {data.interface || "-"}
        </span>
      </div>
    </div>
  )
}

const nodeTypes = {
  rootDevice: RootDeviceNode,
  neighbor: NeighborNode,
}

export function NeighborsTopology({ neighbors, deviceInfo }: NeighborsTopologyProps) {
  const { initialNodes, initialEdges } = useMemo(() => {
    const nodes: Node[] = []
    const edges: Edge[] = []

    const nodeSpacing = 45
    const totalHeight = neighbors.length * nodeSpacing
    const startY = 50

    // Root node - vertically centered, on far left
    const rootY = startY + totalHeight / 2 - nodeSpacing / 2
    nodes.push({
      id: "root",
      type: "rootDevice",
      position: { x: 20, y: rootY },
      data: {
        identity: deviceInfo?.identity,
        board: deviceInfo?.board,
        version: deviceInfo?.version,
      },
    })

    // Neighbor nodes - evenly spaced vertically
    neighbors.forEach((neighbor, idx) => {
      const nodeId = `neighbor-${idx}`

      nodes.push({
        id: nodeId,
        type: "neighbor",
        position: { x: 450, y: startY + idx * nodeSpacing },
        data: {
          ...neighbor,
        },
      })

      // Bezier curve edge (smooth, no 90° angles)
      edges.push({
        id: `edge-${nodeId}`,
        source: "root",
        target: nodeId,
        type: "default", // default = bezier curve
        style: {
          stroke: "var(--border)",
          strokeWidth: 1.5,
        },
      })
    })

    return { initialNodes: nodes, initialEdges: edges }
  }, [neighbors, deviceInfo])

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges)

  const onInit = useCallback((reactFlowInstance: any) => {
    setTimeout(() => {
      reactFlowInstance.fitView({ padding: 0.1, maxZoom: 1 })
    }, 50)
  }, [])

  if (neighbors.length === 0) {
    return (
      <div className="bg-card rounded-lg p-8 text-center text-muted-foreground h-full min-h-[500px] flex items-center justify-center border border-border">
        No neighbors discovered
      </div>
    )
  }

  return (
    <div className="bg-background rounded-lg border border-border overflow-hidden h-full min-h-[calc(100vh-280px)]">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onInit={onInit}
        nodeTypes={nodeTypes}
        fitView
        minZoom={0.2}
        maxZoom={1.5}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          color="var(--border)"
          gap={30}
          size={1}
        />
        <Controls
          className="!bg-card !border-border !rounded-lg !shadow-md [&>button]:!bg-card [&>button]:!border-border [&>button]:!text-foreground [&>button:hover]:!bg-secondary"
          showInteractive={false}
        />
      </ReactFlow>
    </div>
  )
}
