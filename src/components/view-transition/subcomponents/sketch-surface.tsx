'use client';

import type * as React from 'react';

// Geometry of one rounded surface of the sketch.
export interface SketchSurfaceProps {
  x: number;
  y: number;
  width: number;
  height: number;
  radius?: number;
  fill: string;
}

/**
 * Draws one surface twice: a filled block that fades in and a violet outline
 * that draws itself first, which is what makes the sketch read as a blueprint.
 */
export function SketchSurface({
  x,
  y,
  width,
  height,
  radius = 9,
  fill,
}: SketchSurfaceProps): React.JSX.Element {
  return (
    <>
      <rect data-sketch="block" x={x} y={y} width={width} height={height} rx={radius} fill={fill} />
      <rect
        data-sketch="outline"
        x={x + 0.5}
        y={y + 0.5}
        width={width - 1}
        height={height - 1}
        rx={radius}
        fill="none"
        stroke="var(--data-violet)"
        strokeWidth={1}
        pathLength={1}
        strokeDasharray={1}
        strokeDashoffset={0}
        opacity={0}
      />
    </>
  );
}
