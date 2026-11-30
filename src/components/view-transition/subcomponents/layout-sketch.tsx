'use client';

import type * as React from 'react';
import { useId, useRef } from 'react';
import { useSketchMotion } from '../hooks/use-sketch-motion';
import { SKETCH_STRONG, SKETCH_MUTED } from '../constants';
import type { ViewTransitionTarget } from '../types';
import { AgentScene } from './agent-scene';
import { DashboardScene } from './dashboard-scene';
import { SketchSurface } from './sketch-surface';

// Props of the animated blueprint of the dashboard view being assembled.
export interface LayoutSketchProps {
  target: ViewTransitionTarget;
  durationMs: number;
  reducedMotion: boolean;
}

/**
 * Animated blueprint of the dashboard view being assembled, drawn with the
 * app's own surface tokens so it reads as the real layout in light and dark.
 */
export function LayoutSketch({
  target,
  durationMs,
  reducedMotion,
}: LayoutSketchProps): React.JSX.Element {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const gradientId = useId();
  useSketchMotion({ svgRef, durationMs, reducedMotion });

  return (
    <svg ref={svgRef} viewBox="0 0 320 200" aria-hidden="true" className="block h-auto w-full">
      <defs>
        <linearGradient id={gradientId} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="var(--data-violet)" stopOpacity={0} />
          <stop offset="0.5" stopColor="var(--data-violet)" stopOpacity={0.22} />
          <stop offset="1" stopColor="var(--data-violet)" stopOpacity={0} />
        </linearGradient>
      </defs>

      <rect x={0} y={0} width={320} height={200} rx={12} fill="var(--frame)" />
      <rect
        data-sketch="outline"
        x={0.5}
        y={0.5}
        width={319}
        height={199}
        rx={12}
        fill="none"
        stroke="var(--data-violet)"
        strokeWidth={1}
        pathLength={1}
        strokeDasharray={1}
        strokeDashoffset={0}
        opacity={0}
      />

      <SketchSurface x={8} y={8} width={62} height={184} fill="var(--sidebar)" />
      <rect
        data-sketch="detail"
        x={16}
        y={18}
        width={30}
        height={5}
        rx={2.5}
        fill={SKETCH_STRONG}
        opacity={0.75}
      />
      <rect data-sketch="detail" x={14} y={36} width={50} height={11} rx={5} fill="var(--piece)" />
      <rect
        data-sketch="detail"
        x={18}
        y={56}
        width={36}
        height={4}
        rx={2}
        fill={SKETCH_MUTED}
        opacity={0.45}
      />
      <rect
        data-sketch="detail"
        x={18}
        y={69}
        width={30}
        height={4}
        rx={2}
        fill={SKETCH_MUTED}
        opacity={0.45}
      />
      <rect
        data-sketch="detail"
        x={18}
        y={82}
        width={34}
        height={4}
        rx={2}
        fill={SKETCH_MUTED}
        opacity={0.45}
      />
      <rect
        data-sketch="detail"
        x={14}
        y={174}
        width={50}
        height={11}
        rx={5.5}
        fill="var(--segmented)"
      />

      <rect
        data-sketch="detail"
        x={78}
        y={12}
        width={48}
        height={4}
        rx={2}
        fill={SKETCH_MUTED}
        opacity={0.5}
      />
      <rect data-sketch="detail" x={236} y={9} width={56} height={10} rx={5} fill="var(--piece)" />
      <circle data-sketch="detail" cx={304} cy={14} r={5} fill="var(--piece)" />
      <rect
        data-sketch="detail"
        x={78}
        y={26}
        width={66}
        height={7}
        rx={3.5}
        fill={SKETCH_STRONG}
        opacity={0.8}
      />

      {target === 'agent' ? <AgentScene /> : <DashboardScene />}

      <rect
        data-sketch="scan"
        x={-40}
        y={0}
        width={40}
        height={200}
        fill={`url(#${gradientId})`}
        opacity={0}
      />
    </svg>
  );
}
