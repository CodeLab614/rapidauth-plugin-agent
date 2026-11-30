'use client';

import type * as React from 'react';
import { SKETCH_MUTED, SKETCH_STRONG } from '../constants';
import { SketchSurface } from './sketch-surface';

/**
 * Sketch of the AI Agent workspace: conversations panel, chat panel with its
 * selectors, messages, a tool badge and the composer with microphone and send.
 */
export function AgentScene(): React.JSX.Element {
  return (
    <g>
      <SketchSurface x={78} y={42} width={64} height={150} fill="var(--sidebar)" />
      <rect
        data-sketch="detail"
        x={85}
        y={50}
        width={36}
        height={4}
        rx={2}
        fill={SKETCH_STRONG}
        opacity={0.7}
      />
      <rect data-sketch="detail" x={85} y={60} width={50} height={10} rx={5} fill="var(--piece)" />
      <rect data-sketch="detail" x={85} y={76} width={50} height={9} rx={4.5} fill="var(--piece)" />
      <rect
        data-sketch="detail"
        x={89}
        y={93}
        width={38}
        height={3.5}
        rx={1.75}
        fill={SKETCH_MUTED}
        opacity={0.5}
      />
      <rect
        data-sketch="detail"
        x={89}
        y={104}
        width={30}
        height={3.5}
        rx={1.75}
        fill={SKETCH_MUTED}
        opacity={0.5}
      />
      <rect
        data-sketch="detail"
        x={89}
        y={115}
        width={40}
        height={3.5}
        rx={1.75}
        fill={SKETCH_MUTED}
        opacity={0.5}
      />

      <SketchSurface x={148} y={42} width={164} height={150} fill="var(--sidebar)" />
      <rect
        data-sketch="detail"
        x={156}
        y={50}
        width={58}
        height={4.5}
        rx={2.25}
        fill={SKETCH_STRONG}
        opacity={0.75}
      />
      <rect
        data-sketch="detail"
        x={156}
        y={60}
        width={30}
        height={9}
        rx={4.5}
        fill="var(--piece)"
      />
      <rect
        data-sketch="detail"
        x={190}
        y={60}
        width={42}
        height={9}
        rx={4.5}
        fill="var(--piece)"
      />
      <rect
        data-sketch="detail"
        x={236}
        y={60}
        width={28}
        height={9}
        rx={4.5}
        fill="var(--piece)"
      />

      <rect data-sketch="detail" x={242} y={80} width={60} height={12} rx={6} fill="var(--piece)" />
      <rect
        data-sketch="accent"
        x={158}
        y={98}
        width={36}
        height={6}
        rx={3}
        fill="var(--data-teal)"
        opacity={0.45}
      />
      <path
        data-sketch="line"
        d="M160 113 H272"
        stroke={SKETCH_MUTED}
        strokeOpacity={0.55}
        strokeWidth={3.5}
        strokeLinecap="round"
        pathLength={1}
        strokeDasharray={1}
        fill="none"
      />
      <path
        data-sketch="line"
        d="M160 122 H248"
        stroke={SKETCH_MUTED}
        strokeOpacity={0.55}
        strokeWidth={3.5}
        strokeLinecap="round"
        pathLength={1}
        strokeDasharray={1}
        fill="none"
      />
      <path
        data-sketch="line"
        d="M160 131 H260"
        stroke={SKETCH_MUTED}
        strokeOpacity={0.55}
        strokeWidth={3.5}
        strokeLinecap="round"
        pathLength={1}
        strokeDasharray={1}
        fill="none"
      />
      <rect
        data-sketch="detail"
        x={254}
        y={142}
        width={48}
        height={11}
        rx={5.5}
        fill="var(--piece)"
      />

      <rect
        data-sketch="detail"
        x={158}
        y={166}
        width={144}
        height={18}
        rx={7}
        fill="var(--piece)"
      />
      <rect
        data-sketch="detail"
        x={166}
        y={173.5}
        width={44}
        height={3}
        rx={1.5}
        fill={SKETCH_MUTED}
        opacity={0.45}
      />
      <circle
        data-sketch="accent"
        cx={276}
        cy={175}
        r={4.5}
        fill="var(--data-violet)"
        opacity={0.35}
      />
      <rect
        data-sketch="accent"
        x={284}
        y={169.5}
        width={14}
        height={11}
        rx={4}
        fill={SKETCH_STRONG}
        opacity={0.85}
      />
    </g>
  );
}
