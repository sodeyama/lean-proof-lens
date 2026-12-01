/**
 * 図の関数のグラフ用の、小さく安全な式の計算器（eval は使わない）。
 * 使えるもの：数・変数（x か n）・pi・e、+ - * / ^、単項の −、( )、sin cos tan exp log sqrt abs floor
 * 読めない式は Error を投げる。
 */
const FUNCS: Record<string, (v: number) => number> = { sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp, log: Math.log, sqrt: Math.sqrt, abs: Math.abs, floor: Math.floor };
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

type Node = { k: "num"; v: number } | { k: "var" } | { k: "neg"; a: Node } | { k: "bin"; op: string; a: Node; b: Node } | { k: "fn"; f: (v: number) => number; a: Node };

export function compileExpr(src: string, variable = "x"): (v: number) => number {
  const toks = src.match(/\d+(?:\.\d+)?|[A-Za-z_]\w*|\*\*|[-+*/^()]|\S/g) ?? [];
  let i = 0;
  const peek = () => toks[i];
  const take = (t?: string) => {
    const x = toks[i++];
    if (t !== undefined && x !== t) throw new Error(`式が読めない：${t} が要る（${src}）`);
    return x;
  };
  const expr = (): Node => {
    let a = term();
    while (peek() === "+" || peek() === "-") a = { k: "bin", op: take()!, a, b: term() };
    return a;
  };
  const term = (): Node => {
    let a = unary();
    while (peek() === "*" || peek() === "/") a = { k: "bin", op: take()!, a, b: unary() };
    return a;
  };
  const unary = (): Node => (peek() === "-" ? (take(), { k: "neg", a: unary() }) : power());
  const power = (): Node => {
    const a = atom();
    if (peek() === "^" || peek() === "**") {
      take();
      return { k: "bin", op: "^", a, b: unary() };
    }
    return a;
  };
  const atom = (): Node => {
    const t = take();
    if (t === undefined) throw new Error(`式が途中で終わっている（${src}）`);
    if (/^\d/.test(t)) return { k: "num", v: Number(t) };
    if (t === "(") {
      const a = expr();
      take(")");
      return a;
    }
    if (t === variable) return { k: "var" };
    if (t in CONSTS) return { k: "num", v: CONSTS[t]! };
    if (t in FUNCS) {
      take("(");
      const a = expr();
      take(")");
      return { k: "fn", f: FUNCS[t]!, a };
    }
    throw new Error(`式に使えない語：${t}（${src}）`);
  };
  const tree = expr();
  if (i < toks.length) throw new Error(`式の後ろに余り：${toks.slice(i).join(" ")}（${src}）`);
  const ev = (n: Node, v: number): number => {
    switch (n.k) {
      case "num":
        return n.v;
      case "var":
        return v;
      case "neg":
        return -ev(n.a, v);
      case "fn":
        return n.f(ev(n.a, v));
      case "bin": {
        const a = ev(n.a, v);
        const b = ev(n.b, v);
        return n.op === "+" ? a + b : n.op === "-" ? a - b : n.op === "*" ? a * b : n.op === "/" ? a / b : a ** b;
      }
    }
  };
  return (v) => ev(tree, v);
}
