import Lean

/-!
# extract：教材ファイルの InfoTree を JSON にする

使い方：`lake exe extract <file.lean>`（標準出力に JSON）
常駐：`extract --server`。Mathlib を 1 回だけ読み込み、標準入力の 1 行 1 JSON の要求
`{"path": "...", "code": "..."}` ごとに、同じ形の JSON を 1 行で返す。
要求の import は `import Mathlib` だけを受け付ける（読み込み済みの環境を使い回すため）。

出すもの（raw 形式 v1。UI はこれを直接読まず、TypeScript の変換器が教材データへ変換する）
- tactics: 各タクティクのソース範囲（1 始まりの行、0 始まりの列）と、前後のゴール（Lean の pretty printer の出力）
- commands: 各コマンドのソース範囲
- messages: エラー・警告（`declaration uses 'sorry'` や `unsolved goals` を含む）
- declarations: このファイルで定義した定数と、それが依存する公理
-/

open Lean Elab Meta

def posJson (fm : FileMap) (p : String.Pos.Raw) : Json :=
  let q := fm.toPosition p
  Json.mkObj [("line", q.line), ("col", q.column)]

def goalJson (ctx : ContextInfo) (mctx : MetavarContext) (g : MVarId) : IO Json :=
  ({ ctx with mctx := mctx }).runMetaM {} do
    let some decl := (← getMCtx).findDecl? g | return Json.null
    let pp ← ppGoal g
    withLCtx decl.lctx decl.localInstances do
      let mut hyps : Array Json := #[]
      for ldecl in decl.lctx do
        if ldecl.isImplementationDetail then continue
        let ty ← ppExpr (← instantiateMVars ldecl.type)
        hyps := hyps.push <| Json.mkObj [
          ("name", toString ldecl.userName.eraseMacroScopes),
          ("inaccessible", ldecl.userName.hasMacroScopes),
          ("type", toString ty)]
      let target ← ppExpr (← instantiateMVars decl.type)
      let caseName := decl.userName.eraseMacroScopes
      return Json.mkObj [
        ("case", if caseName.isAnonymous then Json.null else toString caseName),
        ("hyps", Json.arr hyps),
        ("target", toString target),
        ("pp", toString pp)]

/-- 読み込み済みの環境 env0 の上で、input のコマンドを処理して raw JSON を作る -/
unsafe def extractWith (env0 : Environment) (headerMsgs : MessageLog) (inputCtx : Parser.InputContext)
    (parserState : Parser.ModuleParserState) (path : String) : IO Json := do
  let commandState := { Command.mkState env0 headerMsgs {} with infoState := { enabled := true } }
  let s ← IO.processCommands inputCtx parserState commandState
  let env := s.commandState.env
  let fm := inputCtx.fileMap
  let trees := s.commandState.infoState.trees.toArray
  -- コマンドとタクティクを集める
  let mut commands : Array Json := #[]
  let mut tactics : Array Json := #[]
  for t in trees do
    let infos := t.foldInfo (init := #[]) fun ctx info acc => acc.push (ctx, info)
    for (ctx, info) in infos do
      match info with
      | .ofCommandInfo ci =>
        if let (some a, some b) := (ci.stx.getPos? true, ci.stx.getTailPos? true) then
          commands := commands.push <| Json.mkObj [
            ("kind", toString ci.stx.getKind), ("start", posJson fm a), ("end", posJson fm b)]
      | .ofTacticInfo ti =>
        if let (some a, some b) := (ti.stx.getPos? true, ti.stx.getTailPos? true) then
          let before ← ti.goalsBefore.mapM (goalJson ctx ti.mctxBefore)
          let after ← ti.goalsAfter.mapM (goalJson ctx ti.mctxAfter)
          tactics := tactics.push <| Json.mkObj [
            ("kind", toString ti.stx.getKind),
            ("start", posJson fm a), ("end", posJson fm b),
            ("goalsBefore", Json.arr before.toArray), ("goalsAfter", Json.arr after.toArray)]
      | _ => pure ()
  -- メッセージ
  let mut msgs : Array Json := #[]
  for m in s.commandState.messages.toList do
    let sev := match m.severity with
      | .error => "error" | .warning => "warning" | .information => "information"
    msgs := msgs.push <| Json.mkObj [
      ("severity", sev), ("pos", posJson fm (fm.ofPosition m.pos)),
      ("endPos", match m.endPos with
        | some e => posJson fm (fm.ofPosition e)
        | none => Json.null),
      ("text", (← m.data.toString))]
  -- このファイルで定義した定数と、依存する公理
  let mut decls : Array Json := #[]
  for (n, c) in env.constants.map₂.toList do
    if n.isInternal then continue
    let kind := match c with
      | .axiomInfo _ => "axiom" | .thmInfo _ => "theorem" | .defnInfo _ => "def"
      | _ => "other"
    let ctx : Core.Context := { fileName := path, fileMap := fm }
    let (axs, _) ← (collectAxioms n : CoreM (Array Name)).toIO ctx { env }
    decls := decls.push <| Json.mkObj [
      ("name", toString n), ("kind", kind),
      ("axioms", Json.arr (axs.map (fun a => Json.str (toString a))))]
  return Json.mkObj [
    ("format", "lean-proof-lens/raw-extraction"), ("formatVersion", 1),
    ("leanVersion", Lean.versionString), ("file", path),
    ("commands", Json.arr commands), ("tactics", Json.arr tactics),
    ("messages", Json.arr msgs), ("declarations", Json.arr decls)]

def errorJson (msg : String) : Json :=
  Json.mkObj [("format", "lean-proof-lens/raw-extraction"), ("error", msg)]

/-- 常駐：Mathlib を 1 回だけ読み込み、要求ごとに処理する -/
unsafe def server : IO UInt32 := do
  let base := "import Mathlib\n"
  let baseCtx := Parser.mkInputContext base "<base>"
  let (baseHeader, _, baseMsgs) ← Parser.parseHeader baseCtx
  let (env0, baseMsgs) ← processHeader baseHeader {} baseMsgs baseCtx
  if baseMsgs.hasErrors then
    IO.println (errorJson "Mathlib を読み込めませんでした").compress
    return 1
  IO.println (Json.mkObj [("ready", true), ("leanVersion", Lean.versionString)]).compress
  (← IO.getStdout).flush
  let stdin ← IO.getStdin
  repeat
    let line ← stdin.getLine
    if line.isEmpty then break
    let line := line.trimAsciiEnd.toString
    if line.isEmpty then continue
    let out ← try
      let req ← IO.ofExcept (Json.parse line)
      let code ← IO.ofExcept (req.getObjValAs? String "code")
      let path := (req.getObjValAs? String "path").toOption.getD "<input>"
      let inputCtx := Parser.mkInputContext code path
      let (header, parserState, msgs) ← Parser.parseHeader inputCtx
      let imports := ((Elab.headerToImports header).map (·.module)).filter (· != `Init)
      if imports.any (· != `Mathlib) || imports.size > 1 then
        pure (errorJson "import は Mathlib だけにしてください")
      else
        extractWith env0 msgs inputCtx parserState path
    catch e => pure (errorJson (toString e))
    IO.println out.compress
    (← IO.getStdout).flush
  return 0

unsafe def main (args : List String) : IO UInt32 := do
  initSearchPath (← findSysroot)
  enableInitializersExecution
  if args == ["--server"] then return ← server
  let [path] := args | IO.eprintln "usage: extract <file.lean> | extract --server"; return 2
  let input ← IO.FS.readFile path
  let inputCtx := Parser.mkInputContext input path
  let (header, parserState, messages) ← Parser.parseHeader inputCtx
  let (env, messages) ← processHeader header {} messages inputCtx
  IO.println (← extractWith env messages inputCtx parserState path).compress
  return 0
