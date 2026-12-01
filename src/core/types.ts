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
 * - venn：2 つの集合のベン図。regions（outside・a・b・ab）に色、point の領域に点
 * - svg：自由に描く本体（<svg> の中身）。色は {fg} {dim} {line} {blue} {yellow} {green} {pink} {red} {bg} で書く。外部の参照・script は使えない
 */
export type FigureContent =
  | { id: string; caption: string; kind: "venn"; sets: [string, string]; universe: string; regions: string[]; point?: string }
  | { id: string; caption: string; kind: "svg"; w: number; h: number; svg: string };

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
  /** 教材ページでのコース（例 "1. 論理と集合で Lean に慣れる"） */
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
