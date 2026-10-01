// ─────────────────────────────────────────────────────────────
// AngledCard — reproduces the source's clip-path parallelograms
// (the subtly-notched card silhouettes) using an SVG polygon for
// fill + border + hard offset shadow, with normal children on top.
// RN has no clip-path, so we measure via onLayout and draw the shape.
// ─────────────────────────────────────────────────────────────
import React, { useState } from 'react';
import { LayoutChangeEvent, StyleProp, View, ViewStyle } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';

type Pt = [number, number];

/** Named silhouettes matching every clip-path used in the design. */
export const SHAPES = {
  /** left corners pushed down by r (task/link/calendar cards). */
  leftLow: (w: number, h: number, r: number): Pt[] => [
    [0, r],
    [w, 0],
    [w, h - r],
    [0, h],
  ],
  /** right corners pushed down by r (momentum tiles). */
  rightLow: (w: number, h: number, r: number): Pt[] => [
    [0, 0],
    [w, r],
    [w, h],
    [0, h - r],
  ],
  /** top-left down / bottom-left up, right edge straight (balance, forecast). */
  leftBias: (w: number, h: number, r: number): Pt[] => [
    [0, r],
    [w, 0],
    [w, h],
    [0, h - r],
  ],
  /** top-right down / bottom-left up (selected-day / weakest-link cards). */
  rightBias: (w: number, h: number, r: number): Pt[] => [
    [0, 0],
    [w, r],
    [w, h],
    [0, h - r],
  ],
} as const;

export type ShapeKey = keyof typeof SHAPES;

export function AngledCard({
  shape = 'leftLow',
  r = 5,
  fill = 'transparent',
  stroke,
  strokeWidth = 2,
  shadow,
  style,
  children,
}: {
  shape?: ShapeKey;
  r?: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  shadow?: { dx: number; dy: number; color: string };
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (!size || Math.abs(size.w - width) > 0.5 || Math.abs(size.h - height) > 0.5) {
      setSize({ w: width, h: height });
    }
  };

  const pad = 10;
  const sdx = shadow?.dx ?? 0;
  const sdy = shadow?.dy ?? 0;

  let svg = null;
  if (size) {
    const pts = SHAPES[shape](size.w, size.h, r);
    const toStr = (arr: Pt[]) => arr.map(([x, y]) => `${x + pad},${y + pad}`).join(' ');
    const main = toStr(pts);
    const shadowPts = shadow ? toStr(pts.map(([x, y]) => [x + sdx, y + sdy] as Pt)) : null;
    svg = (
      <Svg
        pointerEvents="none"
        width={size.w + pad * 2 + sdx}
        height={size.h + pad * 2 + sdy}
        style={{ position: 'absolute', left: -pad, top: -pad }}
      >
        {shadowPts ? <Polygon points={shadowPts} fill={shadow!.color} /> : null}
        <Polygon
          points={main}
          fill={fill}
          stroke={stroke}
          strokeWidth={stroke ? strokeWidth : 0}
          strokeLinejoin="miter"
        />
      </Svg>
    );
  }

  return (
    <View onLayout={onLayout} style={[{ overflow: 'visible' }, style]}>
      {svg}
      {children}
    </View>
  );
}
