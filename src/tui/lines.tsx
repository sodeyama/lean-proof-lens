/** 行単位で描く小さな道具。各ペインは「行の配列」を作り、高さと幅を自分で管理する */
import { Box, Text } from "ink";
import stringWidth from "string-width";

export interface Seg {
  text: string;
  color?: string;
  bg?: string;
  bold?: boolean;
  dim?: boolean;
  inverse?: boolean;
  strike?: boolean;
  /** 途中で折り返さない・切り詰めない（数式の画像のプレースホルダ） */
  atomic?: boolean;
  /** クリックしたときの動作（例 "step:5"、"deep:2"、"lib:lesson:de-morgan"）。行の中の最初のものを使う */
  action?: string;
}

/** 行に付いたクリックの動作 */
export function lineAction(line: Line | undefined): string | undefined {
  return line?.find((s) => s.action)?.action;
}

export type Line = Seg[];

export const plain = (text: string, style: Omit<Seg, "text"> = {}): Line => [{ text, ...style }];

/** 表示幅で切る（全角は 2） */
export function truncate(text: string, width: number): string {
  if (stringWidth(text) <= width) return text;
  let out = "";
  let w = 0;
  for (const ch of text) {
    const cw = stringWidth(ch);
    if (w + cw > width - 1) break;
    out += ch;
    w += cw;
  }
  return out + "…";
}

/** 表示幅で折り返す（文字単位。日本語向け） */
export function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let cur = "";
    let w = 0;
    for (const ch of para) {
      const cw = stringWidth(ch);
      if (w + cw > width && cur !== "") {
        out.push(cur);
        cur = "";
        w = 0;
      }
      cur += ch;
      w += cw;
    }
    out.push(cur);
  }
  return out;
}

/** スタイル付きの断片列を折り返す */
export function wrapSegs(segs: Seg[], width: number, indent = ""): Line[] {
  const lines: Line[] = [];
  let cur: Line = [];
  let w = 0;
  const flush = () => { lines.push(cur); cur = indent ? [{ text: indent }] : []; w = stringWidth(indent); };
  for (const seg of segs) {
    if (seg.atomic) {
      const sw = stringWidth(seg.text);
      if (w + sw > width && w > stringWidth(indent)) flush();
      cur.push(seg);
      w += sw;
      continue;
    }
    const parts = seg.text.split("\n");
    parts.forEach((part, pi) => {
      if (pi > 0) flush();
      let buf = "";
      for (const ch of part) {
        const cw = stringWidth(ch);
        if (w + cw > width && w > stringWidth(indent)) {
          if (buf) cur.push({ ...seg, text: buf });
          buf = "";
          flush();
        }
        buf += ch;
        w += cw;
      }
      if (buf) cur.push({ ...seg, text: buf });
    });
  }
  lines.push(cur);
  return lines;
}

export function lineWidth(line: Line): number {
  return line.reduce((a, s) => a + stringWidth(s.text), 0);
}

export function clipLine(line: Line, width: number): Line {
  const out: Line = [];
  let w = 0;
  for (const s of line) {
    const sw = stringWidth(s.text);
    if (w + sw <= width) {
      out.push(s);
      w += sw;
    } else if (s.atomic) {
      if (w < width) out.push({ text: "…" });
      break;
    } else {
      if (width - w <= 0) break; // 残りが無ければ「…」も足さない（足すと 1 桁はみ出し、端末で折り返して画面がずれる）
      const t = truncate(s.text, width - w);
      if (t) out.push({ ...s, text: t });
      break;
    }
  }
  return out;
}

/** 二つの行の列を左右に並べる（左は leftWidth に切りそろえて空白で埋める） */
export function sideBySide(left: Line[], right: Line[], leftWidth: number, gap = 2): Line[] {
  const n = Math.max(left.length, right.length);
  const out: Line[] = [];
  for (let i = 0; i < n; i++) {
    const l = clipLine(left[i] ?? [], leftWidth);
    const pad = Math.max(0, leftWidth - lineWidth(l)) + gap;
    out.push([...l, { text: " ".repeat(pad) }, ...(right[i] ?? [])]);
  }
  return out;
}

export function Lines({ lines, width, height }: { lines: Line[]; width: number; height: number }) {
  const shown = lines.slice(0, height);
  while (shown.length < height) shown.push([]);
  return (
    <Box flexDirection="column" width={width} height={height}>
      {shown.map((line, i) => (
        <Text key={i} wrap="truncate">
          {clipLine(line, width).map((s, j) => (
            <Text key={j} color={s.color} backgroundColor={s.bg} bold={s.bold} dimColor={s.dim} inverse={s.inverse} strikethrough={s.strike}>
              {s.text}
            </Text>
          ))}
          {line.length === 0 ? " " : ""}
        </Text>
      ))}
    </Box>
  );
}
