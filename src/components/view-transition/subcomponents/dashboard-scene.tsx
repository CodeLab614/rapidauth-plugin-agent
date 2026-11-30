'use client';

import type * as React from 'react';
import { SKETCH_MUTED, SKETCH_STRONG } from '../constants';
import { SketchSurface } from './sketch-surface';

/**
 * Sketch of the classic dashboard: four metric cards with sparklines, the
 * activity chart with its tabs, and the users-by-status breakdown.
 */
export function DashboardScene(): React.JSX.Element {
  const cards = [0, 1, 2, 3];
  return (
    <g>
      {cards.map((index) => {
        const x = 78 + index * 59;
        return (
          <g key={index}>
            <SketchSurface x={x} y={42} width={55} height={34} radius={8} fill="var(--sidebar)" />
            <rect
              data-sketch="detail"
              x={x + 6}
              y={49}
              width={24}
              height={3.5}
              rx={1.75}
              fill={SKETCH_MUTED}
              opacity={0.55}
            />
            <rect
              data-sketch="detail"
              x={x + 6}
              y={58}
              width={12}
              height={9}
              rx={2}
              fill={SKETCH_STRONG}
              opacity={0.75}
            />
            <path
              data-sketch="line"
              d={`M${x + 26} ${68 - (index % 2) * 2} l6 -3 l6 2 l6 -7 l4 -3`}
              stroke="var(--data-violet)"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength={1}
              strokeDasharray={1}
              fill="none"
            />
          </g>
        );
      })}

      <SketchSurface x={78} y={82} width={150} height={110} fill="var(--sidebar)" />
      <rect
        data-sketch="detail"
        x={86}
        y={90}
        width={34}
        height={4.5}
        rx={2.25}
        fill={SKETCH_STRONG}
        opacity={0.75}
      />
      <rect
        data-sketch="detail"
        x={86}
        y={100}
        width={134}
        height={11}
        rx={5.5}
        fill="var(--segmented)"
      />
      <rect
        data-sketch="detail"
        x={88}
        y={102}
        width={44}
        height={7}
        rx={3.5}
        fill="var(--piece)"
      />
      <path
        data-sketch="detail"
        d="M88 135 H220 M88 155 H220 M88 175 H220"
        stroke={SKETCH_MUTED}
        strokeOpacity={0.18}
        strokeWidth={1}
        strokeDasharray="2 3"
        fill="none"
      />
      <path
        data-sketch="line"
        d="M88 180 L108 177 L128 179 L148 170 L168 172 L188 158 L204 140 L220 122"
        stroke="var(--data-violet)"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        strokeDasharray={1}
        fill="none"
      />
      <circle data-sketch="accent" cx={220} cy={122} r={3} fill="var(--data-violet)" />

      <SketchSurface x={234} y={82} width={78} height={110} fill="var(--sidebar)" />
      <rect
        data-sketch="detail"
        x={242}
        y={90}
        width={40}
        height={4.5}
        rx={2.25}
        fill={SKETCH_STRONG}
        opacity={0.75}
      />
      <rect
        data-sketch="detail"
        x={242}
        y={101}
        width={12}
        height={9}
        rx={2}
        fill={SKETCH_STRONG}
        opacity={0.75}
      />
      <rect
        data-sketch="accent"
        x={242}
        y={117}
        width={38}
        height={4}
        rx={2}
        fill="var(--data-teal)"
      />
      <rect
        data-sketch="accent"
        x={282}
        y={117}
        width={11}
        height={4}
        rx={2}
        fill="var(--data-orange)"
      />
      <rect
        data-sketch="accent"
        x={295}
        y={117}
        width={9}
        height={4}
        rx={2}
        fill={SKETCH_MUTED}
        opacity={0.5}
      />
      {[132, 147, 162].map((y, index) => (
        <g key={y}>
          <circle
            data-sketch="accent"
            cx={245}
            cy={y + 2}
            r={2}
            fill={['var(--data-teal)', 'var(--data-orange)', SKETCH_MUTED][index]}
          />
          <rect
            data-sketch="detail"
            x={251}
            y={y}
            width={30 - index * 4}
            height={3.5}
            rx={1.75}
            fill={SKETCH_MUTED}
            opacity={0.5}
          />
        </g>
      ))}
    </g>
  );
}
