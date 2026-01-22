import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const statusVariants = cva(
  "inline-flex items-center gap-2",
  {
    variants: {
      variant: {
        default: "",
        outline: "",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

const dotVariants = cva(
  "rounded-full",
  {
    variants: {
      status: {
        online: "bg-emerald-500",
        offline: "bg-red-500",
        busy: "bg-amber-500",
        away: "bg-yellow-500",
        unknown: "bg-neutral-500",
      },
      size: {
        sm: "h-1.5 w-1.5",
        default: "h-2 w-2",
        lg: "h-2.5 w-2.5",
      },
      pulse: {
        true: "animate-pulse",
        false: "",
      },
    },
    defaultVariants: {
      status: "unknown",
      size: "default",
      pulse: false,
    },
  }
)

const labelVariants = cva(
  "font-medium",
  {
    variants: {
      status: {
        online: "text-emerald-500",
        offline: "text-red-500",
        busy: "text-amber-500",
        away: "text-yellow-500",
        unknown: "text-neutral-400",
      },
      size: {
        sm: "text-xs",
        default: "text-sm",
        lg: "text-base",
      },
    },
    defaultVariants: {
      status: "unknown",
      size: "default",
    },
  }
)

const defaultLabels: Record<string, string> = {
  online: "Online",
  offline: "Offline",
  busy: "Busy",
  away: "Away",
  unknown: "Unknown",
}

export interface StatusProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof statusVariants> {
  status?: "online" | "offline" | "busy" | "away" | "unknown"
  size?: "sm" | "default" | "lg"
  pulse?: boolean
  label?: string | boolean
  showLabel?: boolean
}

const Status = React.forwardRef<HTMLDivElement, StatusProps>(
  ({
    className,
    variant,
    status = "unknown",
    size = "default",
    pulse = false,
    label,
    showLabel = false,
    ...props
  }, ref) => {
    const displayLabel = typeof label === "string"
      ? label
      : (showLabel || label === true)
        ? defaultLabels[status]
        : null

    return (
      <div
        ref={ref}
        className={cn(statusVariants({ variant }), className)}
        {...props}
      >
        <span className={cn(
          "relative flex items-center justify-center flex-shrink-0",
          size === "sm" ? "h-1.5 w-1.5" : size === "lg" ? "h-2.5 w-2.5" : "h-2 w-2"
        )}>
          <span
            className={cn(
              "relative inline-flex rounded-full",
              dotVariants({ status, size }),
              pulse && status === "online" && "animate-pulse"
            )}
          />
        </span>
        {displayLabel && (
          <span className={cn(labelVariants({ status, size }))}>
            {displayLabel}
          </span>
        )}
      </div>
    )
  }
)
Status.displayName = "Status"

export { Status, statusVariants, dotVariants, labelVariants }
