import type { LayoutNode, LayoutResult, LineStyle } from '@kinfolk/shared/layout/layoutTypes';
import { memo, useId, useMemo } from 'react';

const BORDER = '#2b3240';

const DASH: Record<LineStyle, string | undefined> = {
  solid: undefined,
  dashed: '7 5',
  dotted: '2 4',
};

interface CoupleBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface EdgeLayerProps {
  layout: LayoutResult;
  /** Consecutive people on a Compare path, as "a|b" in both orders; their connectors are emphasised and the rest fade with the cards. */
  highlightPairs?: ReadonlySet<string>;
}

/** Finds adjacent partner node pairs so an outer rectangular couple frame wraps married/partnered pairs just like the export sheet. */
function findCoupleBoxes(layout: LayoutResult): Map<string, CoupleBox> {
  const boxes = new Map<string, CoupleBox>();
  const nodesByPerson = new Map<string, LayoutNode>(layout.nodes.map((node) => [node.personId, node]));
  const pad = 10;

  for (const union of layout.unions) {
    const [idA, idB] = union.partnerIds;
    if (!idA || !idB) continue;
    const nodeA = nodesByPerson.get(idA);
    const nodeB = nodesByPerson.get(idB);
    if (!nodeA || !nodeB) continue;
    if (Math.abs(nodeA.y - nodeB.y) > 20) continue;

    const left = Math.min(nodeA.x, nodeB.x);
    const right = Math.max(nodeA.x + nodeA.width, nodeB.x + nodeB.width);
    if (right - left > (nodeA.width + nodeB.width) * 1.65) continue;

    const top = Math.min(nodeA.y, nodeB.y);
    const bottom = Math.max(nodeA.y + nodeA.height, nodeB.y + nodeB.height);
    boxes.set(union.unionId, {
      x: left - pad,
      y: top - pad,
      width: right - left + pad * 2,
      height: bottom - top + pad * 2,
    });
  }

  return boxes;
}

/** All connectors in one SVG under the cards, styled to match the exported print sheet. */
export const EdgeLayer = memo(function EdgeLayer({ layout, highlightPairs }: EdgeLayerProps) {
  const { width, height } = layout.bounds;
  const markerId = useId().replace(/[^a-zA-Z0-9_-]/g, '_');
  const activeMarkerId = `${markerId}_active`;

  const coupleBoxes = useMemo(() => findCoupleBoxes(layout), [layout]);

  const stroke = (active: boolean, base: number) => ({
    stroke: active ? 'var(--kf-accent)' : BORDER,
    strokeWidth: active ? 3.5 : base,
    opacity: highlightPairs && !active ? 0.35 : undefined,
  });

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={Math.max(width, 1)}
      height={Math.max(height, 1)}
      className="pointer-events-none absolute left-0 top-0 overflow-visible"
      fill="none"
    >
      <defs>
        <marker
          id={markerId}
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={BORDER} />
        </marker>
        <marker
          id={activeMarkerId}
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--kf-accent)" />
        </marker>
      </defs>

      {/* Outer rectangular frames around married/partnered couples */}
      {[...coupleBoxes.entries()].map(([unionId, box]) => {
        const union = layout.unions.find((candidate) => candidate.unionId === unionId);
        const [a, b] = union?.partnerIds ?? [];
        const active = Boolean(a && b && highlightPairs?.has(`${a}|${b}`));
        return (
          <rect
            key={`box-${unionId}`}
            x={Math.round(box.x)}
            y={Math.round(box.y)}
            width={Math.round(box.width)}
            height={Math.round(box.height)}
            fill="none"
            {...stroke(active, 1.4)}
          />
        );
      })}

      {/* Union lines (drawn when not already enclosed by a solid couple box, or when dashed/divorced) */}
      {layout.unions.map((union) => {
        if (coupleBoxes.has(union.unionId) && union.style === 'solid') return null;
        if (union.path.length <= 1) return null;
        const [a, b] = union.partnerIds;
        const active = Boolean(a && b && highlightPairs?.has(`${a}|${b}`));
        const points = union.path.map((point) => `${Math.round(point.x)},${Math.round(point.y)}`).join(' ');
        return (
          <polyline
            key={union.unionId}
            points={points}
            fill="none"
            {...stroke(active, 1.6)}
            strokeDasharray={DASH[union.style]}
          />
        );
      })}

      {/* Orthogonal parent-to-child edges with downward arrowheads */}
      {layout.edges.map((edge) => {
        const active = Boolean(
          highlightPairs &&
            (layout.unions.find((union) => union.unionId === edge.unionId)?.partnerIds ?? []).some((parentId) =>
              highlightPairs.has(`${parentId}|${edge.childId}`),
            ),
        );
        const adjusted = edge.path.map((pt, idx) => {
          if (idx === 0) {
            for (const box of coupleBoxes.values()) {
              if (pt.x >= box.x && pt.x <= box.x + box.width && pt.y >= box.y && pt.y <= box.y + box.height) {
                return { x: pt.x, y: box.y + box.height };
              }
            }
          }
          return pt;
        });
        const points = adjusted.map((point) => `${Math.round(point.x)},${Math.round(point.y)}`).join(' ');
        return (
          <polyline
            key={edge.parentChildId}
            points={points}
            fill="none"
            {...stroke(active, 1.6)}
            strokeDasharray={DASH[edge.style]}
            markerEnd={`url(#${active ? activeMarkerId : markerId})`}
          />
        );
      })}
    </svg>
  );
});