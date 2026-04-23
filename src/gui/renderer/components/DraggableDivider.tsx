// 4px wide grab-handle between panels. Drag to resize the adjacent column.
// The parent is responsible for clamping and persisting the resulting width.
import { useCallback, useEffect, useRef } from "react";
import { tokens } from "@fluentui/react-components";

interface Props {
  onDrag: (deltaX: number) => void;
  onDragEnd: () => void;
  onDragStart?: () => void;
  title?: string;
}

export function DraggableDivider({ onDrag, onDragEnd, onDragStart, title }: Props) {
  const draggingRef = useRef(false);

  const handleMouseDown = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    draggingRef.current = true;
    document.body.classList.add("aiterm-resizing");
    onDragStart?.();

    // Parents update width via prev ± delta, so emit the incremental delta
    // since the last event (not cumulative from drag start) — otherwise the
    // panel races past the cursor.
    let lastX = event.clientX;

    const onMove = (e: MouseEvent) => {
      if (!draggingRef.current) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      if (dx !== 0) onDrag(dx);
    };

    const onUp = () => {
      draggingRef.current = false;
      document.body.classList.remove("aiterm-resizing");
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      onDragEnd();
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [onDrag, onDragEnd, onDragStart]);

  useEffect(() => {
    return () => {
      draggingRef.current = false;
      document.body.classList.remove("aiterm-resizing");
    };
  }, []);

  return (
    <div
      className="panel-divider"
      title={title ?? "Drag to resize"}
      role="separator"
      aria-orientation="vertical"
      onMouseDown={handleMouseDown}
      style={{
        width: 8,
        height: "100%",
        cursor: "col-resize",
        background: `linear-gradient(90deg, transparent 0 3px, ${tokens.colorNeutralStroke2} 3px 5px, transparent 5px 8px)`,
        transition: "background 120ms ease, opacity 120ms ease",
        flexShrink: 0,
        userSelect: "none",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = `linear-gradient(90deg, transparent 0 2px, ${tokens.colorBrandStroke1} 2px 6px, transparent 6px 8px)`;
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = `linear-gradient(90deg, transparent 0 3px, ${tokens.colorNeutralStroke2} 3px 5px, transparent 5px 8px)`;
      }}
    />
  );
}
