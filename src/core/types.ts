/**
 * Lean Proof Lens の共通データ型。
 *
 * src/core は表示（TUI・Web）にも実行環境（Node・ブラウザ）にも依存しない。
 * Node の API（child_process、fs など）を使うものは src/node に置く。
 */

/** Lean のソース位置。line は 1 始まり、col は 0 始まり（コードポイント単位）。Lean の FileMap と同じ。 */
export interface Pos {
  line: number;
  col: number;
}

export interface SourceRange {
  start: Pos;
  end: Pos;
}

/** Lean の pretty printer が出した仮定の一つ */
export interface Hyp {
  name: string;
  /** 名前が衛生的に隠されている（x✝ と表示される） */
  inaccessible: boolean;
  type: string;
}

/** Lean が出したゴール一つ（ケース名・仮定・結論）。pp は Lean の ppGoal そのままの文字列。 */
export interface Goal {
  case: string | null;
  hyps: Hyp[];
  target: string;
  pp: string;
}

// ---------------------------------------------------------------------------
// Lean のビルドから作るデータ（形式検証の側）

export interface TacticSpan {
  kind: string;
  range: SourceRange;
}

/** 一手。1 行 = 1 手とは限らない。複数のタクティクにまたがり、後の状態が複数のゴールになりうる。 */
export interface ProofStep {
  stepId: string;
  /** この手が属する宣言（theorem の名前。example なら "example@<行>"） */
  decl: string;
  range: SourceRange;
  tactics: TacticSpan[];
  goalsBefore: Goal[];
  goalsAfter: Goal[];
}

export interface DeclInfo {
  name: string;
  kind: string;
  axioms: string[];
  range: SourceRange | null;
}

export interface LeanMessage {
  severity: "error" | "warning" | "information";
  pos: Pos;
  text: string;
}

export interface VerificationReport {
  /** すべての検査を通ったときだけ true。AI の返答でこれを true にする経路はない。 */
  verified: boolean;
  problems: string[];
  /** 標準の 3 公理以外を使っていない、独自の axiom を宣言していない */
  axiomsOk: boolean;
  /** 依存公理を宣言ごとに（教育用の表示に使う） */
  axiomsByDecl: Record<string, string[]>;
}

/** 教材 .lean を実際にビルドして抽出した証明データ（content/generated/<lessonId>.proof.json） */
export interface ProofData {
  format: "lean-proof-lens/proof-data";
  formatVersion: 1;
  lessonFile: string;
  /** 抽出に使った .lean の sha256。現在のファイルと違えば「データが古い」と表示する */
  sourceHash: string;
  leanVersion: string;
  mathlibRev: string | null;
  source: string;
  steps: ProofStep[];
  declarations: DeclInfo[];
  messages: LeanMessage[];
  report: VerificationReport;
  /** 抽出方式（将来 SubVerso などへ替えても UI は ProofData だけを読む） */
  extractor: string;
}

// ---------------------------------------------------------------------------
// 手で書く教材（数式・図・日本語。形式検証はされていない）

export interface TexFragment {
  id: string;
  tex: string;
}

export interface VennDiagram {
  kind: "venn";
  sets: [string, string];
  universe: string;
  /** 図の上の注意書き（例：図は直観のための例で、証明ではない） */
  note?: string;
}

export interface BarsDiagram {
  kind: "bars";
  unit: string;
  /** ゾーンの境界。ゾーン i は [edges[i], edges[i+1])（半開区間） */
  edges: number[];
  /** 人工データ（実データではない） */
  samples: number[];
  note?: string;
}

export interface NoDiagram {
  kind: "none";
}

export type Diagram = VennDiagram | BarsDiagram | NoDiagram;

/** venn の領域 ID：outside = 両方の外、a = A だけ、b = B だけ、ab = 両方 */
export type VennRegion = "outside" | "a" | "b" | "ab";

/**
 * 教材の図（紙の証明を補う直観の図。証明ではない）。図の中の文字は記号と英字だけにし、日本語版と英語版で同じ図を使う（説明 caption だけ訳す）。
 * 種類と数値を書けば描ける（src/core/figureKinds.ts）。座標は図の種類ごとの「データの値」で書く。色は fg・dim・blue・yellow・green・pink・red の名前。
 */
export type FigureColor = "fg" | "dim" | "blue" | "yellow" | "green" | "pink" | "red";

export type FigureSpec =
  // ---- 集合・位相
  /** 2 集合のベン図。regions：outside・a・b・ab */
  | { kind: "venn"; sets: [string, string]; universe: string; regions: string[]; point?: string }
  /** 3 集合のベン図。regions：a・b・c・ab・ac・bc・abc・outside（ab は「a と b だけ」、abc は三つの重なり） */
  | { kind: "venn3"; sets: [string, string, string]; universe?: string; regions: string[] }
  /** 数直線。closed は [左端を含む, 右端を含む] */
  | { kind: "numberline"; range: [number, number]; segments: { from: number; to: number; closed?: [boolean, boolean]; label?: string; color?: FigureColor }[]; points?: { x: number; label?: string; color?: FigureColor }[] }
  /** 写像の矢印図。arrows は [from の番号, to の番号] */
  | { kind: "map"; from: { label: string; items: string[] }; to: { label: string; items: string[] }; arrows: [number, number][]; highlightFrom?: number[]; highlightTo?: number[]; name?: string }
  /** ハッセ図。levels は下から上へ。edges は [下, 上] */
  | { kind: "hasse"; levels: string[][]; edges: [string, string][]; highlight?: string[] }
  /** 平面の球・近傍。座標は横 0〜200・縦 0〜100（縦横同じ倍率）。dashed は境界を含まない（既定）、false で境界を実線 */
  | { kind: "balls"; balls: { center: [number, number]; r: number; label?: string; color?: FigureColor; dashed?: boolean }[]; points?: { at: [number, number]; label?: string; color?: FigureColor }[]; segments?: { from: [number, number]; to: [number, number]; label?: string; color?: FigureColor }[] }
  /** 点と矢印の図（マルコフ連鎖・状態遷移など）。座標は 0〜100 */
  | { kind: "graph"; nodes: { id: string; label?: string; at: [number, number]; color?: FigureColor }[]; edges: { from: string; to: string; label?: string; bend?: number; color?: FigureColor }[] }
  // ---- グラフ
  /** 関数のグラフ。expr は x の式（+ - * / ^、sin cos tan exp log sqrt abs、pi・e）。shade は from〜to の下の面積 */
  | { kind: "function"; x: [number, number]; y?: [number, number]; curves: { expr: string; label?: string; color?: FigureColor }[]; shade?: { expr: string; from: number; to: number; color?: FigureColor }; points?: { x: number; y: number; label?: string; color?: FigureColor }[]; vlines?: { x: number; label?: string; color?: FigureColor }[] }
  /** 点列の収束。terms か expr（n の式）、極限 limit のまわりに ε の帯 */
  | { kind: "sequence"; terms?: number[]; expr?: string; n?: number; limit: number; eps?: number; label?: string }
  // ---- 統計
  /** 確率密度。family と params は DistFamily を見る。shade は dists の番号の from〜to */
  | { kind: "density"; x: [number, number]; dists: { family: DistFamily; params: number[]; label?: string; color?: FigureColor }[]; shade?: { dist: number; from: number; to: number; color?: FigureColor } }
  /**
   * 乱数で確かめる図：sample の分布から size 個を引いて統計量 stat を作ることを draws 回くり返し、ヒストグラムにする。
   * overlay に理論の密度を重ねる。種 seed が同じなら毎回同じ図。stat：sum・mean・sumsq（二乗和）・max・min・var（不偏分散）
   */
  | { kind: "simulation"; sample: { family: DistFamily; params: number[] }; size: number; stat: "sum" | "mean" | "sumsq" | "max" | "min" | "var"; draws?: number; seed?: number; range: [number, number]; bins?: number; overlay?: { family: DistFamily; params: number[]; label?: string }; xlabel?: string }
  /** ヒストグラム（counts か samples）。highlight はビンの番号 */
  | { kind: "histogram"; edges: number[]; counts?: number[]; samples?: number[]; highlight?: number[]; xlabel?: string }
  /** 散布図。group で色分け（0・1・2…）。line は y = slope x + intercept、arrow は向き。ellipses は共分散行列 cov の楕円（scale 倍の標準偏差、既定 2） */
  | { kind: "scatter"; points: { x: number; y: number; group?: number }[]; line?: { slope: number; intercept: number; label?: string }; arrow?: { from: [number, number]; to: [number, number]; label?: string }; means?: boolean; labels?: string[]; ellipses?: { center: [number, number]; cov: [[number, number], [number, number]]; scale?: number; label?: string; color?: FigureColor; dashed?: boolean }[] }
  /** 箱ひげ図 */
  /** 数表：変数 var に at の値を入れて、各行の式を計算した表（差分商が 2x に近づく、など。手で数を書かない） */
  | { kind: "values"; var: string; varLabel?: string; at: number[]; rows: { label: string; expr: string }[]; digits?: number }
  /** 2×2 行列の線形写像：格子の前後と、ベクトル（最初の 2 本で平行四辺形） */
  | { kind: "linmap"; matrix: [[number, number], [number, number]]; vectors?: { v: [number, number]; label?: string; color?: FigureColor }[] }
  /** メトロポリス法（正規の提案・幅 step）：target（x の式。正規化しなくてよい）から種で決まる連鎖を回し、ヒストグラムと目標の密度を重ねる */
  | { kind: "mcmc"; target: string; step: number; steps?: number; burn?: number; start?: number; seed?: number; range: [number, number]; bins?: number; label?: string }
  /** Bartlett 分解の確かめ：n×p の標準正規行列を種で作って QR 分解し、R の第 j 対角の二乗 r_jj² のヒストグラムに χ²_{n−j+1} の密度を重ねる */
  | { kind: "bartlett"; n: number; p: number; j: number; draws?: number; seed?: number; bins?: number }
  /** 変数変換のヤコビアンの確かめ：上三角 R → A = RᵀR の |∂A/∂R| を数値微分で求め、公式 2^p ∏ r_jj^{p+1−j} と並べた表 */
  | { kind: "jacobian"; samples: number[][] }
  | { kind: "boxplot"; groups: { label: string; values: number[] }[] }
  // ---- 自由に描く
  /** 本体（<svg> の中身）を書く。色は {fg} {dim} {line} {blue} {yellow} {green} {pink} {red} {bg}。外部の参照・script は使えない */
  | { kind: "svg"; w: number; h: number; svg: string };

export type FigureContent = FigureSpec & { id: string; caption: string };

/**
 * 分布の族と params：normal（平均・標準偏差）・uniform（下端・上端）・exponential（率）・
 * chisq（自由度）・gamma（形・率）
 */
export type DistFamily = "normal" | "uniform" | "exponential" | "chisq" | "gamma";

// ---------------------------------------------------------------------------
// 式の lens：証明が主役でない分野（統計・最適化など）は、式を部品に分けて開く

/** 部品の確かさ。proved：Lean で証明／sampled：数値で確認（乱数の実験や数表。図が要る）／definition：Mathlib の定義につながる／explained：説明のみ */
export type Evidence = "proved" | "sampled" | "definition" | "explained";

/** 導出の段の式の変形の一行：文（$...$ 可）か、別の行に出す式（TeX） */
export interface DerivLine {
  say?: string;
  eq?: string;
}

/** なぜこの式か：問いと一言の答え。開くと要点（一文ずつ）。refs は答えにつながる導出の段・部品の id */
export interface FormulaQuestion {
  id: string;
  q: string;
  a: string;
  points: string[];
  refs?: string[];
}

export interface FormulaFactor {
  id: string;
  /** 導出の段の名前（route の行。例「QR 分解で三角行列にする」） */
  title?: string;
  /** 部品の式（一覧に出す文字） */
  expr: string;
  /** 式の TeX（FormulaContent.statement.tex）の中の、この部品の部分。選ぶとそこに色が付く */
  tex?: string;
  /** 何を表すか（一行） */
  means: string;
  /** なぜこの形か・なぜこの変形か（一行。全容の行の下に出す） */
  why?: string;
  evidence: Evidence;
  /** 開いたときの言葉の説明（行間を省かない）。$...$ の中は TeX */
  explain?: string;
  /** 開いたときの左の「式」の列：途中の式変形を一行ずつ（Lean で証明した行でも、Lean の手より先に出す） */
  lines?: string[];
  /** Lean で証明した宣言（formula.decls のどれか）。開くとその手を左に並べる */
  decls?: string[];
  /** Mathlib の名前（#check・#print で引く） */
  names?: string[];
  /** 開いたときに紙の側に出す図 */
  figureIds?: string[];
  /** 導出の段：式の変形（一行に一歩。文か別行の式） */
  steps?: DerivLine[];
  /** 導出の段：ひとことで */
  summary?: string;
  /** 関係する導出の段・部品の id */
  refs?: string[];
  /** 全容での役目（formulaRows が付ける。教材の JSON には書かない） */
  role?: "step" | "question" | "part";
  /** さらに細かい部品 */
  children?: FormulaFactor[];
}

/** 1 ページの式。decls の定理の手は、このページにまとめる */
export interface FormulaContent {
  id: string;
  title: string;
  statement: { ja: string; tex: string };
  /** なぜこの式か：問いの目次（答えは導出の段へつなぐ） */
  why?: FormulaQuestion[];
  /** このページにまとめる Lean の宣言（parts の decl）。少なくとも 1 つ */
  decls: string[];
  factors: FormulaFactor[];
  /**
   * 導出（ページの主軸）：作り方・定義から、この式まで式変形で導く段。title が段の名前、expr がその段で得る式。
   * 段ごとに why（なぜこの段が要るか）・steps（式の変形）・summary（ひとことで）・確かさの印を持ち、Lean で証明した段は decls を持つ
   */
  route?: FormulaFactor[];
  /** 式の下に出す図 */
  figureIds?: string[];
}

export interface StepContent {
  stepId: string;
  title: string;
  /** 教科書風の一文。$...$ の中は TeX */
  text: string;
  texIds: string[];
  diagramRegions: string[];
  /** 図に点 x を置く領域（なければ置かない） */
  point?: string;
  changed: string;
  why: string;
  syntax: string;
  /** AI ではない固定ヒント（キーなしでも使える） */
  hints: string[];
  /** この手を開いたとき、紙の側に出す図（figures の id） */
  figureIds?: string[];
}

export interface LessonPart {
  id: string;
  /** Lean の宣言名（theorem の完全名、example なら "example@<行>"） */
  decl: string;
  title: string;
  statement: { ja: string; tex: string };
  /** この部分についての補足（古典論理の使いどころなど） */
  notes?: string[];
  /** 全容で、この定理の主張の下に出す図（figures の id） */
  figureIds?: string[];
}

export interface LessonContent {
  id: string;
  title: string;
  /** 教材一覧での並び */
  order: number;
  leanFile: string;
  intro: string;
  /** 教材ページでの分野（学問のカテゴリ。例 "集合と位相"・"統計学"・"線形代数"） */
  field?: string;
  /** 教材ページでの、分野の中のコース（例 "論理と集合で Lean に慣れる"） */
  course?: string;
  /** この教材で学ぶこと（教材ページに出す） */
  learn?: string[];
  /** 先に読んでおくとよい教材の id */
  prerequisites?: string[];
  /** おおよその時間（分） */
  minutes?: number;
  /** カリキュラムの予定の節から作った教材なら、その予定の id */
  planId?: string;
  parts: LessonPart[];
  tex: TexFragment[];
  diagram: Diagram;
  steps: StepContent[];
  /** 教材の図（parts・steps の figureIds から参照する） */
  figures?: FigureContent[];
  /** 式のページ（式の lens）。ここに入れた decls の定理は、式の部品の中で開く */
  formulas?: FormulaContent[];
}

/** 教材と証明データを stepId で結合したもの。UI はこれだけを見る。 */
export interface Lesson {
  content: LessonContent;
  proof: ProofData;
  steps: JoinedStep[];
  /** 抽出データが現在の .lean と一致しない、など */
  warnings: string[];
  /** AI が作った例（チューターの生成物）なら true。数式と説明は未検証として表示する */
  generated: boolean;
}

export interface JoinedStep {
  index: number;
  stepId: string;
  part: LessonPart;
  content: StepContent;
  proof: ProofStep;
  tex: TexFragment[];
}
