"use client";

import React, { createContext, useContext, useId } from "react";
import { cn } from "@/components/ui/cn";
import { COMPANION_COLORS, type CompanionColor, type CompanionMood, type CompanionSkin, type CompanionWear } from "@/lib/companion/model";
import s from "./companion.module.css";

/**
 * The four characters of the AYRA assistant, drawn on a 100 × 112 canvas (own drawings, the same characters as in the
 * owner's AYRA Monitor). One component for every place: the dock, the profile, the pickers.
 */
const Uid = createContext("c");
/**
 * Another colour of the same character: only its own violet and pink pieces turn, so the gold, the lights, the cheeks and
 * the wearables keep their colours.
 */
export function turnHue(hex: string, degrees: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (!degrees || !d) return hex;
  const hue = 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
  if (hue < 235 || hue > 335) return hex;
  const l = (max + min) / 2, sat = d / (1 - Math.abs(2 * l - 1)), a = sat * Math.min(l, 1 - l), next = (hue + degrees + 360) % 360;
  const channel = (n: number) => { const k = (n + next / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}
const Turn = createContext(0);
/** Feet move while the figure walks; with `Points` its right arm gives way to the pointing one. */
const Gait = createContext(false);
const Points = createContext(false);
const useTint = () => { const turn = useContext(Turn); return (hex: string) => turnHue(hex, turn); };

type BlobProps = { d: string; a: string; c?: string; x1?: number; y1?: number; x2?: number; y2?: number; o?: number; className?: string };
/** A filled piece with a soft gradient. */
function Blob({ d, a: rawA, c: rawC, x1 = 0, y1 = 0, x2 = 0, y2 = 100, o, className }: BlobProps) {
  const uid = useContext(Uid), tint = useTint();
  const a = tint(rawA), c = rawC && tint(rawC);
  if (!c) return <path d={d} fill={a} opacity={o} className={className} />;
  const id = `${uid}${a.slice(1)}${c.slice(1)}${x1}_${y1}_${x2}_${y2}`.replace(/[^\w-]/g, "m");
  return (
    <>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={x1} y1={y1} x2={x2} y2={y2}>
        <stop offset="0" stopColor={a} />
        <stop offset="1" stopColor={c} />
      </linearGradient>
      <path d={d} fill={`url(#${id})`} opacity={o} className={className} />
    </>
  );
}
const Line = ({ d, c, w, o }: { d: string; c: string; w: number; o?: number }) => <path d={d} fill="none" stroke={useTint()(c)} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" opacity={o} />;
/** Moves its children to a point, turned by `r`; animated parts sit inside with the origin at that point. */
const At = ({ x, y, r = 0, k = 1, className, children }: { x: number; y: number; r?: number; k?: number; className?: string; children: React.ReactNode }) => (
  <g transform={`translate(${x} ${y})`}>
    <g className={className}>
      <g transform={`rotate(${r}) scale(${k})`}>{children}</g>
    </g>
  </g>
);
/** An arm: the angle follows the mood softly, `wave` keeps moving. */
const Arm = ({ x, y, aim, wave, k = 1, children }: { x: number; y: number; aim: number; wave?: boolean; k?: number; children: React.ReactNode }) => {
  if (useContext(Points) && x > 50) return null;
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={s.arm} style={{ transform: `rotate(${aim}deg) scale(${k})` }}>
        <g className={wave ? s.wave : undefined}>{children}</g>
      </g>
    </g>
  );
};
/** A foot: steps in turn with the other one. */
const Foot = ({ x, y, children }: { x: number; y: number; children: React.ReactNode }) => <At x={x} y={y} className={useContext(Gait) ? (x < 50 ? s.stepL : s.stepR) : undefined}>{children}</At>;
/** The arm that shows a place: a sleeve of the character's colour and a white glove with a straight finger. */
const SHOULDER: Record<CompanionSkin, [number, number, string, string]> = { fox: [65, 77, "#9A78EC", "#5B3BB4"], bot: [71, 71, "#D8CDF3", "#9484C4"], octo: [74, 80, "#F08CC4", "#B45CC0"], owl: [73, 67, "#9B7DEB", "#5636A6"] };
function PointArm({ skin, angle }: { skin: CompanionSkin; angle: number }) {
  const [x, y, a, c] = SHOULDER[skin];
  return (
    <g transform={`translate(${x} ${y})`} data-testid="companion-pointing">
      <g className={s.arm} style={{ transform: `rotate(${angle}deg)` }}>
        <g className={s.poke}>
          <Blob d="M -3 -5 C 8 -7 18 -6 25 -4.4 L 25 4.4 C 18 6 8 7 -3 5 C -8 3 -8 -3 -3 -5 Z" a={a} c={c} y1={-6} y2={6} />
          <rect x={23} y={-5.8} width={5.4} height={11.6} rx={2.4} fill="#FFC861" />
          <path d="M 28 -5.4 C 33 -8 39 -7.4 41.5 -4.6 L 54 -4.4 C 57.6 -4.3 57.6 0.8 54 0.9 L 43 1.2 C 43.6 3 42.6 4.6 41 4.9 C 40.6 7 37 8.2 33 7.4 C 28 6.6 26.6 -4.4 28 -5.4 Z" fill="#FFFFFF" stroke="#3A2160" strokeWidth={1.3} strokeLinejoin="round" />
          <path d="M 36 1.4 L 43 1.2 M 36.4 4.8 L 41 4.9" fill="none" stroke="#3A2160" strokeWidth={1.1} strokeLinecap="round" />
        </g>
      </g>
    </g>
  );
}

const eyeOf = (mood: CompanionMood) => (mood === "done" ? "happy" : mood === "sleep" ? "closed" : mood === "wait" || mood === "alert" ? "wide" : "open");

function Eye({ x, y, r, side, mood, iris, ink = "#170B2E", brow }: { x: number; y: number; r: number; side: -1 | 1; mood: CompanionMood; iris: string; ink?: string; brow: string }) {
  const tint = useTint();
  const kind = eyeOf(mood);
  if (kind === "happy" || kind === "closed") {
    const up = kind === "happy";
    return (
      <g transform={`translate(${x} ${y})`}>
        <Line d={`M ${-r * 0.8} ${up ? r * 0.3 : 0} Q 0 ${up ? -r * 0.95 : r * 0.75} ${r * 0.8} ${up ? r * 0.3 : 0}`} c={ink} w={r * 0.36} />
        {up && <rect x={-r * 0.6} y={-r * 1.6} width={r * 1.2} height={r * 0.3} rx={r * 0.15} fill={tint(brow)} transform={`rotate(${side * 4})`} />}
      </g>
    );
  }
  const w = r * 1.56 * (kind === "wide" ? 1.06 : 1), h = r * 2 * (kind === "wide" ? 1.12 : 1), look = mood === "think" ? -r * 0.16 : 0;
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={s.blink}>
        <g transform={`translate(0 ${look})`}>
          <Blob d={`M 0 ${-h / 2} C ${w * 0.55} ${-h / 2} ${w / 2} ${h * 0.5} 0 ${h / 2} C ${-w / 2} ${h * 0.5} ${-w * 0.55} ${-h / 2} 0 ${-h / 2} Z`} a={ink} c={iris} y1={0} y2={h / 2} />
          <ellipse cx={w * 0.17} cy={-h * 0.22} rx={r * 0.31} ry={r * 0.36} fill="#fff" />
          <circle cx={-w * 0.2} cy={h * 0.2} r={r * 0.17} fill="#fff" opacity={0.75} />
        </g>
      </g>
      <rect x={-r * 0.6} y={-r * (kind === "wide" ? 1.95 : 1.55)} width={r * 1.2} height={r * 0.3} rx={r * 0.15} fill={tint(brow)} transform={`rotate(${side * (mood === "alert" ? 14 : 4)})`} />
    </g>
  );
}

function Mouth({ x, y, w, mood, ink = "#2A1450" }: { x: number; y: number; w: number; mood: CompanionMood; ink?: string }) {
  if (mood === "talk" || mood === "done")
    return (
      <g transform={`translate(${x} ${y})`}>
        <g className={mood === "talk" ? s.talk : undefined}>
          <path d={`M ${-w} 0 Q 0 2 ${w} 0 Q ${w * 0.7} 10 0 10 Q ${-w * 0.7} 10 ${-w} 0 Z`} fill={ink} stroke={ink} strokeWidth={1.6} strokeLinejoin="round" />
          <path d={`M ${-w * 0.5} 7.4 Q 0 4.6 ${w * 0.5} 7.4 Q 0 11 ${-w * 0.5} 7.4 Z`} fill="#F07AA0" />
        </g>
      </g>
    );
  const curve = mood === "alert" ? 1 : mood === "sleep" ? 2 : 6;
  return <g transform={`translate(${x} ${y})`}><Line d={`M ${-w} 0 Q 0 ${curve} ${w} 0`} c={ink} w={1.7} /></g>;
}

const Gem = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`} className={s.spark}>
    <path d="M 0 -6 L -4 0 L 0 6 Z" fill="#FFF6DC" />
    <path d="M 0 -6 L 4 0 L 0 6 Z" fill="#FFC861" />
  </g>
);

type PetProps = { mood: CompanionMood; wear: React.ReactNode };

function Fox({ mood, wear }: PetProps) {
  const sad = mood === "sleep";
  return (
    <>
      <At x={62} y={92} className={mood === "done" ? s.wagFast : s.wag}>
        <Blob d="M -4 4 C 14 10 34 0 35 -20 C 36 -36 26 -44 18 -47 C 20 -34 14 -26 4 -20 C -6 -14 -10 -2 -4 4 Z" a="#A584F2" c="#4C2E9E" x1={20} y1={-46} x2={4} y2={6} />
        <Blob d="M 18 -47 C 26 -44 36 -36 35 -21 C 31 -27 27 -24 24 -29 C 22 -25 17 -27 15 -29 C 19 -34 20 -40 18 -47 Z" a="#FFF3CF" c="#FFC861" x1={18} y1={-47} x2={30} y2={-22} />
        {[[14, -55], [27, -58], [35, -50]].map(([x, y], i) => <rect key={i} x={x} y={y} width={3} height={3} fill="#FFE9AE" transform={`rotate(45 ${x} ${y})`} className={s.spark} style={{ animationDelay: `${i * -0.6}s` }} />)}
      </At>
      <Foot x={39} y={104}><Blob d="M -9 3 C -10 -4 -4 -7 1 -7 C 7 -7 9 -2 8 2 C 7 5 -8 6 -9 3 Z" a="#4B2D97" c="#301A6B" y1={-7} y2={5} /></Foot>
      <Foot x={61} y={104}><Blob d="M 9 3 C 10 -4 4 -7 -1 -7 C -7 -7 -9 -2 -8 2 C -7 5 8 6 9 3 Z" a="#4B2D97" c="#301A6B" y1={-7} y2={5} /></Foot>
      <Blob d="M 50 62 C 63 62 71 78 71 91 C 71 102 62 106 50 106 C 38 106 29 102 29 91 C 29 78 37 62 50 62 Z" a="#8D6AE6" c="#54349F" y1={62} y2={106} />
      <Blob d="M 50 70 C 59 70 63 82 63 91 C 63 100 57 104 50 104 C 43 104 37 100 37 91 C 37 82 41 70 50 70 Z" a="#FBF5FF" c="#D9C8F8" y1={70} y2={104} />
      <Arm x={33} y={76} aim={mood === "done" ? 118 : 14} wave={mood === "done"}><Blob d="M -4 -2 C -8 6 -7 14 -3 17 C 1 18 4 14 4 8 C 4 2 1 -4 -4 -2 Z" a="#7D5AD8" c="#3C2283" y1={-2} y2={17} /></Arm>
      <g className={cn(s.head, mood === "think" && s.tilt)}>
        <At x={32} y={25} className={s.earL}>
          <g transform={`rotate(${sad ? -44 : mood === "wait" ? -7 : -12})`}>
            <Blob d="M -11 8 C -15 -8 -13 -20 -8 -27 C 2 -22 11 -10 12 4 Z" a="#A584F2" c="#6A48C4" y1={-27} y2={8} />
            <Blob d="M -6 4 C -9 -7 -8 -14 -6 -19 C 1 -14 6 -6 7 3 Z" a="#FFC4DC" c="#C77BB8" y1={-19} y2={4} />
            <Blob d="M -8 -27 C -4 -25 -1 -22 2 -19 C -3 -20 -7 -17 -11.4 -17 C -10.6 -21 -9.6 -24 -8 -27 Z" a="#FFD27A" />
          </g>
        </At>
        <At x={68} y={25} className={s.earR}>
          <g transform={`rotate(${sad ? 44 : mood === "wait" ? 7 : 12})`}>
            <Blob d="M 11 8 C 15 -8 13 -20 8 -27 C -2 -22 -11 -10 -12 4 Z" a="#9A78EC" c="#5B3BB4" y1={-27} y2={8} />
            <Blob d="M 6 4 C 9 -7 8 -14 6 -19 C -1 -14 -6 -6 -7 3 Z" a="#FFC4DC" c="#B56DAA" y1={-19} y2={4} />
            <Blob d="M 8 -27 C 4 -25 1 -22 -2 -19 C 3 -20 7 -17 11.4 -17 C 10.6 -21 9.6 -24 8 -27 Z" a="#FFD27A" />
          </g>
        </At>
        <Blob d="M 50 15 C 70 15 83 28 84 44 C 85 58 72 69 50 69 C 28 69 15 58 16 44 C 17 28 30 15 50 15 Z" a="#AF90F7" c="#6B48C6" y1={15} y2={69} />
        <Blob d="M 18 45 C 24 41 33 43 39 50 C 43 54 57 54 61 50 C 67 43 76 41 82 45 C 82 58 70 68 50 68 C 30 68 18 58 18 45 Z" a="#FFFFFF" c="#E3D4FB" y1={42} y2={68} />
        <Blob d="M 15 47 L 7 51 L 17 53 L 11 59 L 23 59 Z M 85 47 L 93 51 L 83 53 L 89 59 L 77 59 Z" a="#F0E6FF" />
        <Blob d="M 43 18 C 40 10 45 5 50 3 C 48 8 52 9 57 6 C 58 11 56 16 55 19 Z" a="#C9B0FF" c="#8D6AE6" y1={3} y2={19} />
        <Gem x={50} y={27} />
        <rect x={23} y={50} width={10} height={6} rx={3} fill="#FF9FC4" opacity={0.55} />
        <rect x={67} y={50} width={10} height={6} rx={3} fill="#FF9FC4" opacity={0.55} />
        <Eye x={35} y={43} r={8.2} side={-1} mood={mood} iris="#9A6BFF" brow="#4B2D97" />
        <Eye x={65} y={43} r={8.2} side={1} mood={mood} iris="#9A6BFF" brow="#4B2D97" />
        <Mouth x={50} y={57} w={6} mood={mood} />
        <At x={50} y={52}><Blob d="M -4.4 -1.6 C -3 -3.6 3 -3.6 4.4 -1.6 C 4.4 1 1.6 3.4 0 3.4 C -1.6 3.4 -4.4 1 -4.4 -1.6 Z" a="#3A2160" c="#1A0C33" y1={-3} y2={3} /></At>
        {wear}
      </g>
      <Blob d="M 31 67 C 38 74 62 74 69 67 C 72 71 71 76 67 78 C 58 82 42 82 33 78 C 29 76 28 71 31 67 Z" a="#FFDA8E" c="#E39A2E" y1={67} y2={81} />
      <At x={62} y={77} r={-10} className={s.sway}><Blob d="M -4 -2 L 5 -2 C 8 7 9 13 7 19 L 2 15 L -2 20 C -5 13 -5 5 -4 -2 Z" a="#FFD27A" c="#C97F1E" y1={-2} y2={20} /></At>
      <Arm x={67} y={76} aim={mood === "done" ? -118 : mood === "wait" || mood === "alert" ? -138 : mood === "think" ? 128 : mood === "talk" ? -52 : -14} wave={mood === "done" || mood === "wait" || mood === "talk"} k={mood === "done" || mood === "wait" || mood === "alert" ? 1.3 : 1}>
        <Blob d="M 4 -2 C 8 6 7 14 3 17 C -1 18 -4 14 -4 8 C -4 2 -1 -4 4 -2 Z" a="#8D6AE6" c="#3C2283" y1={-2} y2={17} />
      </Arm>
    </>
  );
}

function Bot({ mood, wear }: PetProps) {
  const tint = useTint();
  const led = mood === "alert" ? "#FF7B83" : mood === "wait" ? "#FFC861" : mood === "done" ? "#7DF0A8" : "#B9F3FF";
  const kind = eyeOf(mood);
  return (
    <>
      {[39, 61].map((x) => (
        <g key={x}>
          {[0, 1, 2].map((i) => <rect key={i} x={x - 5} y={88 + i * 3.6} width={10} height={2.6} rx={1.3} fill={tint(i % 2 ? "#8C7BB8" : "#C3B6E4")} transform={`rotate(${i % 2 ? 8 : -8} ${x} ${89 + i * 3.6})`} />)}
          <Foot x={x} y={104}>
            <Blob d="M -10 4 C -11 -4 -7 -8 0 -8 C 7 -8 11 -4 10 4 C 9 6 -9 6 -10 4 Z" a="#6A4DB8" c="#33206E" y1={-8} y2={5} />
            <rect x={-10} y={2.6} width={20} height={3.4} rx={1.7} fill="#FFC861" />
          </Foot>
        </g>
      ))}
      <Blob d="M 34 64 L 66 64 C 70 64 73 68 73 72 L 71 88 C 70 93 66 95 62 95 L 38 95 C 34 95 30 93 29 88 L 27 72 C 27 68 30 64 34 64 Z" a="#CFC3EE" c="#7E68BC" y1={64} y2={95} />
      <rect x={37} y={71} width={26} height={16} rx={5} fill={tint("#22163F")} stroke={tint("#5B469A")} strokeWidth={1.2} />
      {[5, 9, 4, 8, 6].map((h, i) => <rect key={i} x={41 + i * 4} y={84 - h} width={2.6} height={h} rx={1} fill={tint(i % 2 ? "#6FCF97" : "#F07A80")} className={s.spark} style={{ animationDelay: `${i * -0.35}s` }} />)}
      <circle cx={32.8} cy={75.8} r={1.8} fill={led} className={s.spark} />
      <circle cx={32.8} cy={82.8} r={1.8} fill="#FFC861" />
      {[-1, 1].map((side) => (
        <Arm key={side} x={side > 0 ? 72 : 28} y={70} aim={side * (mood === "done" ? -150 : (mood === "wait" || mood === "alert") && side > 0 ? -140 : mood === "think" && side > 0 ? -128 : mood === "talk" ? -52 : -20)} wave={mood === "done" || mood === "talk" || (mood === "wait" && side > 0)}>
          {[0, 1, 2, 3].map((i) => <rect key={i} x={-3.4} y={1 + i * 4.2} width={6.8} height={4.6} rx={2.3} fill={tint(i % 2 ? "#9484C4" : "#D8CDF3")} />)}
          <At x={0} y={18}><Blob d="M -6 0 C -7 6 -4 10 -2 10 C -2 7 -1.4 5 0 5 C 1.4 5 2 7 2 10 C 4 10 7 6 6 0 C 4 -3 -4 -3 -6 0 Z" a="#8568D8" c="#43298B" y1={-2} y2={10} /></At>
        </Arm>
      ))}
      <rect x={45} y={60} width={10} height={7} rx={3} fill={tint("#8C7BB8")} />
      <g className={cn(s.head, mood === "think" && s.tilt)}>
        <At x={50} y={12} className={s.antenna}>
          <rect x={-1.1} y={-13} width={2.2} height={14} rx={1} fill={tint("#A99BD3")} />
          <circle cx={0} cy={-15.6} r={8.5} fill={led} opacity={0.22} className={s.spark} />
          <circle cx={0} cy={-15.6} r={4.4} fill={led} stroke="#fff" strokeWidth={0.8} />
        </At>
        {[8, 82].map((x) => <g key={x}><rect x={x} y={27} width={10} height={20} rx={4} fill={tint("#6A4DB8")} /><circle cx={x + 5} cy={37} r={2.5} fill="#FFC861" /></g>)}
        <Blob d="M 26 12 L 74 12 C 82 12 87 17 87 25 L 87 49 C 87 57 82 62 74 62 L 26 62 C 18 62 13 57 13 49 L 13 25 C 13 17 18 12 26 12 Z" a="#EFE8FF" c="#9079CF" x1={20} y1={10} x2={70} y2={64} />
        <Blob d="M 24 15 L 60 15 C 54 19 30 18 19 27 C 18 20 20 15 24 15 Z" a="#FFFFFF" o={0.55} />
        <Blob d="M 30 19 L 70 19 Q 81 19 81 30 L 81 44 Q 81 55 70 55 L 30 55 Q 19 55 19 44 L 19 30 Q 19 19 30 19 Z" a="#1C1138" c="#0C0620" y1={19} y2={55} />
        <path d="M 30 19 L 70 19 Q 81 19 81 30 L 81 44 Q 81 55 70 55 L 30 55 Q 19 55 19 44 L 19 30 Q 19 19 30 19 Z" fill="none" stroke={tint("#4B3492")} strokeWidth={1.6} />
        {[38, 62].map((x) =>
          kind === "happy" || kind === "closed" ? (
            <g key={x} transform={`translate(${x} 34)`}><Line d={kind === "happy" ? "M -6 3 Q 0 -8 6 3" : "M -6 -1 Q 0 5 6 -1"} c={led} w={3} /></g>
          ) : (
            <g key={x} transform={`translate(${x} ${mood === "think" ? 31 : 34})`}>
              <g className={s.blink}>
                <rect x={kind === "wide" ? -6 : -5.2} y={kind === "wide" ? -9 : -7.5} width={kind === "wide" ? 12 : 10.5} height={kind === "wide" ? 18 : 15} rx={4.5} fill={led} />
                <rect x={-3.4} y={-5.4} width={3} height={4} rx={1.5} fill="#fff" opacity={0.8} />
              </g>
            </g>
          )
        )}
        {[-3, -2, -1, 0, 1, 2, 3].map((i) => <rect key={i} x={49 + i * 3.8} y={47 - (mood === "alert" ? 0 : (i * i) / 9 * 2.4)} width={2.2} height={mood === "talk" ? 6 : 2.2} rx={1.1} fill={led} className={mood === "talk" ? s.talk : undefined} style={{ animationDelay: `${i * -0.09}s` }} />)}
        <Blob d="M 31 21 L 46 21 L 32 53 L 25 53 C 22 52 21 50 21 46 Z" a="#FFFFFF" o={0.07} />
        <g transform="translate(73 15) rotate(28)"><rect x={-7} y={-2.6} width={14} height={5.2} rx={2.6} fill="#F6C9A4" /><rect x={-2.4} y={-2.6} width={4.8} height={5.2} fill="#E9A978" /></g>
        {wear}
      </g>
    </>
  );
}

/** A tentacle: links that start where the last one ends, each turned a little more. */
function Tentacle({ x, y, n, thick, bend, aim, front = true, delay = 0, fast }: { x: number; y: number; n: number; thick: number; bend: number; aim: number; front?: boolean; delay?: number; fast?: boolean }) {
  const tint = useTint();
  const links: { x: number; y: number; w: number }[] = [];
  let px = 0, py = 0, turn = 0;
  for (let i = 0; i < n; i++) {
    turn += bend;
    const w = thick * (1 - i * 0.095), r = (turn * Math.PI) / 180;
    links.push({ x: px, y: py, w });
    px -= Math.sin(r) * w * 0.62;
    py += Math.cos(r) * w * 0.62;
  }
  if (useContext(Points) && x > 70) return null;
  const f = (v: number) => Number(v.toFixed(2)); // the same digits on the server and in the browser
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={s.arm} style={{ transform: `rotate(${aim}deg)` }}>
        <g className={fast ? s.wave : s.sway} style={{ animationDelay: `${delay}s` }}>
          {links.map((q, i) => (
            <g key={i}>
              <circle cx={f(q.x)} cy={f(q.y)} r={f(q.w / 2)} fill={tint(front ? "#D77BCB" : "#83489F")} />
              {front && i > 0 && <circle cx={f(q.x - q.w * 0.18)} cy={f(q.y)} r={f(q.w * 0.17)} fill={tint("#FFD9EE")} />}
            </g>
          ))}
        </g>
      </g>
    </g>
  );
}

function Octo({ mood, wear }: PetProps) {
  const tint = useTint();
  const lively = mood === "done", raised = mood === "wait" || mood === "done" || mood === "alert";
  return (
    <>
      <Tentacle x={40} y={78} n={6} thick={11} bend={5} aim={0} front={false} />
      <Tentacle x={60} y={78} n={6} thick={11} bend={-5} aim={0} front={false} delay={-1.2} />
      <g className={s.float}>
        <g className={cn(s.head, mood === "think" && s.tilt)}>
          <Blob d="M 50 3 A 39 39 0 1 0 50.01 3 Z" a="#3B2C7A" c="#1A1140" y1={3} y2={81} />
          {[[22, 26], [74, 22], [30, 64], [68, 66], [50, 10]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={0.9} fill="#fff" className={s.spark} style={{ animationDelay: `${i * -0.5}s` }} />)}
          <Blob d="M 50 12 C 69 12 79 27 78 43 C 77 54 73 60 75 74 C 66 81 34 81 25 74 C 27 60 23 54 22 43 C 21 27 31 12 50 12 Z" a="#F08CC4" c="#8C4FC0" x1={34} y1={12} x2={62} y2={80} />
          <Blob d="M 34 22 C 39 16 48 15 53 17 C 45 19 38 24 35 31 C 32 30 32 25 34 22 Z" a="#FFFFFF" o={0.5} />
          {[[66, 24, 3.5], [72, 34, 2.3], [60, 18, 2], [28, 40, 2]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={tint("#B45CC0")} opacity={0.55} />)}
          <rect x={27} y={56} width={10} height={5.6} rx={2.8} fill="#FF6FA9" opacity={0.6} />
          <rect x={63} y={56} width={10} height={5.6} rx={2.8} fill="#FF6FA9" opacity={0.6} />
          <Eye x={38} y={47} r={9.4} side={-1} mood={mood} iris="#FF7CC2" ink="#2A0F38" brow="#8C3F8C" />
          <Eye x={62} y={47} r={9.4} side={1} mood={mood} iris="#FF7CC2" ink="#2A0F38" brow="#8C3F8C" />
          <Mouth x={50} y={61} w={5} mood={mood} ink="#5B1C54" />
          <circle cx={50} cy={42} r={39} fill="#8FA8FF" opacity={0.1} />
          <circle cx={50} cy={42} r={38} fill="none" stroke="#C9D4FF" strokeWidth={2.2} opacity={0.75} />
          <Blob d="M 20 40 C 19 26 27 14 40 9 C 31 17 26 27 26 41 C 26 46 21 46 20 40 Z" a="#FFFFFF" o={0.6} />
          <Blob d="M 17 73 C 30 83 70 83 83 73 C 88 76 87 83 82 86 C 66 94 34 94 18 86 C 13 83 12 76 17 73 Z" a="#EDE6FF" c="#8A74C8" y1={73} y2={92} />
          {["#F07A80", "#FFC861", "#6FCF97"].map((c, i) => <circle key={c} cx={36 + i * 14} cy={85 + (i === 1 ? 1.5 : 0)} r={2.2} fill={c} className={s.spark} style={{ animationDelay: `${i * -0.6}s` }} />)}
          {wear}
        </g>
        <Tentacle x={33} y={88} n={5} thick={10} bend={11} aim={0} delay={-0.6} />
        <Tentacle x={50} y={90} n={4} thick={10} bend={0} aim={0} delay={-1.8} />
        <Tentacle x={21} y={80} n={7} thick={9} bend={lively ? 25 : mood === "talk" ? 20 : 15} aim={lively ? 68 : mood === "talk" ? 62 : 42} fast={lively || mood === "talk"} />
        <Tentacle x={78} y={82} n={6} thick={9} bend={raised ? -25 : -17} aim={raised ? -68 : -46} fast={raised} />
        {!raised && (
          <g transform="translate(92 66) scale(.92)">
            <Line d="M 6 -3 C 13 -4 13 7 5 6" c="#E39A2E" w={2.4} />
            <Blob d="M -8 -6 L 8 -6 L 6.4 8 C 5 10 -5 10 -6.4 8 Z" a="#FFDF9A" c="#D9892A" y1={-6} y2={9} />
            <rect x={-7.4} y={-7.4} width={14.8} height={3.4} rx={1.7} fill="#6B3A1E" />
            {[-2, 3].map((x, i) => <rect key={x} x={x} y={-15} width={2.2} height={5} rx={1.1} fill="#fff" className={s.steam} style={{ animationDelay: `${i * -1.1}s` }} opacity={0.4} />)}
          </g>
        )}
      </g>
    </>
  );
}

function Owl({ mood, wear }: PetProps) {
  const tint = useTint();
  const kind = eyeOf(mood);
  const wing = (
    <>
      <Blob d="M 0 -3 C 11 1 16 16 12 32 C 10 36 7 35 6 32 C 5 36 1 36 0 32 C -2 35 -6 33 -5 29 C -8 16 -7 2 0 -3 Z" a="#8568D8" c="#35206F" y1={-3} y2={35} />
      <Line d="M 1 10 Q 5 13 8 10 M 0 17 Q 5 20 9 17 M 0 24 Q 4 27 8 24" c="#B79EF2" w={1.3} o={0.7} />
    </>
  );
  return (
    <>
      <Blob d="M 40 96 L 60 96 L 64 108 L 57 105 L 50 110 L 43 105 L 36 108 Z" a="#4B2F94" c="#2C1960" y1={96} y2={110} />
      {[40, 60].map((x) => <Foot key={x} x={x} y={104}><Blob d="M -8 3 C -8 -1 -4 -1 -4 1 C -3 -3 3 -3 4 1 C 4 -1 8 -1 8 3 C 7 6 3 5 2.6 4 C 1 7 -1 7 -2.6 4 C -3 5 -7 6 -8 3 Z" a="#FFC861" c="#D07A1E" y1={-3} y2={6} /></Foot>)}
      <Blob d="M 50 46 C 70 46 80 62 80 80 C 80 97 67 105 50 105 C 33 105 20 97 20 80 C 20 62 30 46 50 46 Z" a="#7C5CCB" c="#3A2480" y1={46} y2={105} />
      <Blob d="M 50 58 C 63 58 69 70 69 82 C 69 95 60 102 50 102 C 40 102 31 95 31 82 C 31 70 37 58 50 58 Z" a="#F6EBD8" c="#D5B8E8" y1={58} y2={102} />
      <Line d="M 38 80 Q 42 84 46 80 Q 50 84 54 80 Q 58 84 62 80 M 36 87 Q 40 91 45 87 Q 50 91 55 87 Q 60 91 64 87 M 40 94 Q 45 98 50 94 Q 55 98 60 94" c="#A883CF" w={1.7} />
      <Arm x={24} y={64} aim={mood === "done" ? 112 : 8} wave={mood === "done"}><g transform="scale(-1 1)">{wing}</g></Arm>
      <g className={cn(s.head, mood === "think" && s.tilt)}>
        <At x={24} y={20} className={s.earL}><g transform={`rotate(${mood === "sleep" ? -34 : 0})`}><Blob d="M -6 10 C -11 -2 -11 -12 -9 -18 C -1 -14 7 -6 11 2 Z" a="#5E40AE" c="#8568D8" y1={-18} y2={10} /></g></At>
        <At x={76} y={20} className={s.earR}><g transform={`rotate(${mood === "sleep" ? 34 : 0})`}><Blob d="M 6 10 C 11 -2 11 -12 9 -18 C 1 -14 -7 -6 -11 2 Z" a="#5E40AE" c="#8568D8" y1={-18} y2={10} /></g></At>
        <Blob d="M 50 11 C 72 11 86 24 86 42 C 86 58 71 66 50 66 C 29 66 14 58 14 42 C 14 24 28 11 50 11 Z" a="#9B7DEB" c="#5636A6" y1={11} y2={66} />
        <Blob d="M 50 16 L 55 25 L 50 32 L 45 25 Z M 40 15 L 44 21 L 39 25 Z M 60 15 L 56 21 L 61 25 Z" a="#C9B0FF" o={0.8} />
        <Blob d="M 50 34 C 54 24 70 21 78 30 C 86 41 77 58 63 58 C 56 58 52 53 50 48 C 48 53 44 58 37 58 C 23 58 14 41 22 30 C 30 21 46 24 50 34 Z" a="#FFF4DE" c="#E2C8EE" y1={24} y2={58} />
        {[35, 65].map((x, i) => (
          <g key={x} transform={`translate(${x} 41)`}>
            {kind === "happy" || kind === "closed" ? (
              <Line d={kind === "happy" ? "M -8 3 Q 0 -9 8 3" : "M -8 -1 Q 0 6 8 -1"} c="#3A2068" w={2.8} />
            ) : (
              <g className={s.blink}>
                <Blob d="M 0 -11.5 A 11.5 11.5 0 1 0 0.01 -11.5 Z" a="#FFE9A8" c="#F0A53A" y1={-11.5} y2={11.5} />
                <circle cx={0} cy={mood === "think" ? -2 : 0} r={kind === "wide" ? 4.8 : 6.5} fill={tint("#1C0D33")} />
                <circle cx={2} cy={-3} r={2} fill="#fff" />
                <circle cx={-2.6} cy={2.6} r={1.1} fill="#fff" opacity={0.7} />
              </g>
            )}
            {kind !== "closed" && <g transform={`translate(0 ${kind === "wide" ? -19 : -15}) rotate(${(i ? 1 : -1) * 5})`}><Line d="M -11 0 Q 0 -5 11 -1" c="#4B2F94" w={3.4} /></g>}
            <circle cx={0} cy={0} r={13} fill="#fff" fillOpacity={0.08} stroke={tint("#2A174F")} strokeWidth={2.4} />
          </g>
        ))}
        <rect x={47} y={39.4} width={6} height={2.6} fill={tint("#2A174F")} />
        <g transform="translate(50 50)">
          {(mood === "talk" || mood === "done") && <g className={mood === "talk" ? s.talk : undefined}><path d="M -4 5 C -3 13 3 13 4 5 Z" fill="#5B1C2E" /></g>}
          <Blob d="M -6 -2 C -4 -6 4 -6 6 -2 C 6 3 2 9 0 11 C -2 9 -6 3 -6 -2 Z" a="#FFD27A" c="#E08A24" y1={-5} y2={10} />
        </g>
        {mood === "sleep" ? (
          <g transform="translate(52 15) rotate(8)">
            <Blob d="M -27 5 C -20 -12 6 -20 24 -8 C 34 0 38 12 37 20 C 32 10 24 6 18 7 Z" a="#8FB8FF" c="#4A63C8" x1={-20} y1={-14} x2={34} y2={16} />
            <rect x={-30} y={2} width={52} height={8} rx={4} fill="#F4ECFF" transform="rotate(2)" />
            <circle cx={36.5} cy={21.5} r={4.5} fill="#fff" />
          </g>
        ) : (
          wear
        )}
      </g>
      <g transform="translate(50 68)" >
        <Blob d="M 0 0 C -4 -7 -12 -8 -14 -6 C -15 -2 -15 3 -14 6 C -12 8 -4 6 0 0 Z M 0 0 C 4 -7 12 -8 14 -6 C 15 -2 15 3 14 6 C 12 8 4 6 0 0 Z" a="#FFDA8E" c="#D9892A" y1={-7} y2={7} />
        <rect x={-3.4} y={-3.8} width={6.8} height={7.6} rx={2.6} fill="#B96C18" />
      </g>
      <Arm x={76} y={64} aim={mood === "done" ? -112 : mood === "wait" || mood === "alert" ? -128 : mood === "think" ? -156 : mood === "talk" ? -48 : -8} wave={mood === "done" || mood === "wait" || mood === "talk"}>{wing}</Arm>
    </>
  );
}

const PETS: Record<CompanionSkin, (p: PetProps) => React.ReactElement> = { fox: Fox, bot: Bot, octo: Octo, owl: Owl };
/** Where the top of the head is and how wide it is, for the wearables. */
const HEAD: Record<CompanionSkin, { y: number; k: number; side: number; ear: number }> = {
  fox: { y: 17, k: 0.92, side: 35, ear: 44 }, bot: { y: 13, k: 1, side: 39, ear: 38 }, octo: { y: 5, k: 0.95, side: 40, ear: 44 }, owl: { y: 13, k: 0.95, side: 37, ear: 42 },
};

function Wear({ skin, wear }: { skin: CompanionSkin; wear: CompanionWear }) {
  const h = HEAD[skin];
  if (wear === "cap")
    return (
      <g transform={`translate(50 ${h.y}) scale(${h.k})`}>
        <Blob d="M -27 7 C -27 -13 -12 -19 1 -19 C 16 -19 27 -11 28 6 C 12 1 -12 1 -27 7 Z" a="#50348F" c="#2C1A58" y1={-19} y2={7} />
        <Blob d="M 10 1 C 24 1 39 5 45 12 C 34 13 20 10 8 7 Z" a="#A38AD1" c="#6B4FB0" y1={1} y2={13} />
        <circle cx={1} cy={-19} r={2.6} fill="#A38AD1" />
        <path d="M -7 -3 L -2 -14 L 3 -3 L 0 -3 L -2 -8 L -4 -3 Z" fill="#EBE9F3" />
      </g>
    );
  if (wear === "headphones")
    return (
      <g>
        <path d={`M ${50 - h.side} ${h.ear} C ${50 - h.side} ${h.y - 14} ${50 + h.side} ${h.y - 14} ${50 + h.side} ${h.ear}`} fill="none" stroke="#2A2340" strokeWidth={5} strokeLinecap="round" />
        <path d={`M ${50 - h.side} ${h.ear} C ${50 - h.side} ${h.y - 14} ${50 + h.side} ${h.y - 14} ${50 + h.side} ${h.ear}`} fill="none" stroke="#6EC1FF" strokeWidth={1.4} strokeLinecap="round" />
        {[-1, 1].map((d) => <g key={d}><rect x={50 + d * h.side - 6} y={h.ear - 9} width={12} height={20} rx={5.5} fill="#2A2340" stroke="#6EC1FF" strokeWidth={1.4} /><rect x={50 + d * h.side - 1.4} y={h.ear - 4} width={2.8} height={10} rx={1.4} fill="#6EC1FF" /></g>)}
      </g>
    );
  if (wear === "crown")
    return (
      <g transform={`translate(50 ${h.y + 1}) scale(${h.k})`}>
        <Blob d="M -20 4 L -23 -15 L -11 -6 L 0 -21 L 11 -6 L 23 -15 L 20 4 C 8 1 -8 1 -20 4 Z" a="#FFE3A0" c="#C98A22" y1={-20} y2={4} />
        {[[-23, -15], [0, -21], [23, -15]].map(([x, y]) => <circle key={x} cx={x} cy={y} r={2.4} fill="#FFF3CF" />)}
        <path d="M 0 -10 L -3.4 -5 L 0 0 L 3.4 -5 Z" fill="#A38AD1" />
      </g>
    );
  return null;
}

type Props = {
  skin: CompanionSkin;
  color?: CompanionColor;
  wear?: CompanionWear;
  mood?: CompanionMood;
  /** Width in px; the height is 112 % of it. Omit to fill the parent. */
  size?: number;
  /** On the way: the feet step, in the air they hang. */
  pose?: "walk" | "fly";
  /** Points with a finger, degrees from its right hand side (down is positive). */
  point?: number;
  /** No movement: small copies in lists. */
  still?: boolean;
  /** Keeps the current pose for a while. */
  rest?: boolean;
  className?: string;
  /** Accessible name; without it the drawing is decorative. */
  label?: string;
};

export function Companion({ skin, color = "violet", wear = "none", mood = "idle", size, pose, point, still, rest, className, label }: Props) {
  const uid = useId();
  const Pet = PETS[skin];
  const points = point !== undefined;
  const shown: CompanionMood = points && skin === "octo" ? "wait" : mood; // the octopus puts its cup away
  return (
    <svg
      viewBox="-6 -22 112 134"
      width={size}
      height={size ? Math.round(size * (134 / 112)) : undefined}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      data-testid="companion-figure"
      data-skin={skin}
      data-mood={mood}
      className={cn(s.root, still && s.still, rest && s.rest, className)}
    >
      <Uid.Provider value={uid.replace(/:/g, "")}>
        <Gait.Provider value={pose === "walk"}>
        <Points.Provider value={points}>
        {pose !== "fly" && <ellipse cx={50} cy={108} rx={28} ry={3.4} fill="#000" opacity={0.28} />}
        <Turn.Provider value={COMPANION_COLORS[color]}>
          <g className={pose === "walk" ? s.waddle : pose === "fly" ? s.float : mood === "done" ? s.hop : s.body}>
            <Pet mood={shown} wear={wear === "none" ? null : <Turn.Provider value={0}><Wear skin={skin} wear={wear} /></Turn.Provider>} />
            {points && <PointArm skin={skin} angle={point} />}
          </g>
        </Turn.Provider>
        {mood === "sleep" && <text x={82} y={6} fontSize={17} fontWeight={700} fill="#C9B6FF" className={s.z}>z</text>}
        </Points.Provider>
        </Gait.Provider>
      </Uid.Provider>
    </svg>
  );
}
