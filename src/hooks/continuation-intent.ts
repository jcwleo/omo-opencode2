import { stripQuotedSpans } from "../prompts/strip-quoted-regions.ts"

const HOLD = /(?:^|[.!;]\s+|\n)\s*(?:please\s+)?(?:stop\b|pause\b|cancel\b|hold (?:off|on)\b|wait\b|(?:just|only)\s+(?:report|show|tell|give)\b)|\b(?:do not|don['’]t|never|without)\s+(?:(?:automatically|yet)\s+)?(?:resume|continue|execute|run|start|proceed)\b|(?:중단|중지|보류|멈춰|대기해|잠깐만|(?:재개|계속|진행|실행)하지\s*(?:마|말))/i
const STATUS_ONLY = /^(?:(?:please|just|only|can you|could you)\s+)*(?:(?:report|show|tell me|give me|check)\b[^.!;\n]*\b(?:status|progress)\b|what(?:'s| is)\b[^.!;\n]*\b(?:status|progress)\b)|(?:현황|상태|진행\s*상황)\s*(?:만|을?\s*알려)/i
const COMMAND = /^\/ulw-execute(?=\s|$)/i
const BARE_SKILL = /^ulw-execute(?=\s|[.!?]?$)/i
const KOREAN_SKILL = /^ulw-execute(?:을|를)?\s*(?:실행|재개|진행)(?:해|하|시켜)/i
const KOREAN_PLAN = /^(?:(?:현재|기존|활성|선택한|이|그)\s*|([\p{L}\p{N}_-]+)\s+)?(?:플랜|계획)(?:을|를)?\s*(?:계속\s*)?(?:실행|재개|진행)(?:해|하|시켜)/u
const SKILL_REQUEST = /^(?:(?:please|(?:can|could|would) you)\s+)*(?:run|use|start|invoke|resume|continue|execute)\s+(?:the\s+)?ulw-execute(?=[\s?!,:;]|[.](?:\s|$)|$)/i
const PLAN_REQUEST = /^(?:(?:please|(?:can|could|would) you)\s+)*(?:resume|continue|execute|run|start|pick up|proceed with)\s+/i
const PLAN_REFERENCE = /^(?:(?:(?:the|this|that|our)\s+)?(?:([\p{L}\p{N}_-]+)\s+)?plan|((?:\.\/)?\.omo\/plans\/[\p{L}\p{N}_./-]+\.md))(?=\s*(?:$|[.?!,:;])|\s+(?:from|now|locally|please|with|and)\b)/iu
const COMMAND_ARGS = /^(\/?[\p{L}\p{N}_.][\p{L}\p{N}_.\/-]*(?=\s|$))?(?:\s*--(?:make-pr|ship|worktree\s+(?:\/\S+|\0+))(?=\s|$))*$/u
const INFO_ARGUMENT = /^(?:status|progress|usage|help|docs|--help|-h)(?=$|[\s.!?:;])/i
const POLITE_REQUEST = /^(?:please\s+)*(?:can|could|would) you\s/i

type ContinuationIntent = { readonly kind: "execute"; readonly target?: string } | { readonly kind: "hold" | "other" }

function commandIntent(args: string): ContinuationIntent {
  if (HOLD.test(args) || STATUS_ONLY.test(args) || INFO_ARGUMENT.test(args)) return { kind: "hold" }
  const parsed = COMMAND_ARGS.exec(args)
  return parsed === null ? { kind: "hold" } : { kind: "execute", target: parsed[1] }
}

export function continuationIntent(text: string, attached: boolean): ContinuationIntent {
  const visible = stripQuotedSpans(text).trim()
  if (HOLD.test(visible) || STATUS_ONLY.test(visible) || (/[?？]/.test(visible) && !POLITE_REQUEST.test(visible))) return { kind: "hold" }
  const command = COMMAND.exec(visible)
  if (command !== null) return commandIntent(visible.slice(command[0].length).trim())
  if (KOREAN_SKILL.test(visible)) return { kind: "execute" }
  const koreanPlan = KOREAN_PLAN.exec(visible)
  if (koreanPlan !== null) return { kind: "execute", target: koreanPlan[1] }
  const bare = BARE_SKILL.exec(visible)
  if (bare !== null) return commandIntent(visible.slice(bare[0].length).trim().replace(/[.!]$/, ""))

  const skill = SKILL_REQUEST.exec(visible)
  const invocation = skill ?? PLAN_REQUEST.exec(visible)
  if (invocation !== null) {
    const args = visible.slice(invocation[0].length).trim()
    const plan = PLAN_REFERENCE.exec(skill === null ? args : args.replace(/^(?:on|for)\s+/i, ""))
    if (plan !== null) {
      const name = plan[1]
      return { kind: "execute", target: plan[2] ?? (name !== undefined && !/^(?:active|current)$/i.test(name) ? name : undefined) }
    }
    if (skill !== null) {
      if (/^(?:skill)?[.?!]?$/i.test(args)) return { kind: "execute" }
      return commandIntent(args.replace(/[.?!](?:\s[\s\S]*)?$/, ""))
    }
  }
  return attached ? commandIntent(visible) : { kind: "other" }
}
