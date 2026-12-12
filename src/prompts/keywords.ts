import { maskNegatedInvocations, NOT_AFTER_IDENTIFIER, NOT_BEFORE_PATH, NOT_INTO_IDENTIFIER, stripQuotedRegions, stripQuotedSpans } from "./strip-quoted-regions.ts"

const ULTRAWORK_PATTERN = new RegExp(String.raw`${NOT_AFTER_IDENTIFIER}\b(?:ultrawork|ulw)\b(?![-_.]|[ \t]+(?:plan|research|execute|loop|mass)\b)${NOT_BEFORE_PATH}`, "gi")
const INVOCATION_PREFIX = /(?:^|[.!?;:]|\b(?:use|using|run|enable|invoke|with|but|then|please)|줘|주세요)\s*$/im
const KOREAN_INVOCATION = /^(?:사용|실행|적용|활성화|켜|진행|시작)(?:해|시켜)?\s*(?:줘|주세요|해라|해봐|요|라)?[.!]?$/
const KOREAN_REQUEST = /(?:해|줘|주세요|해봐|하자|해라|하시오|부탁해|시켜|고쳐|수정|구현|실행|진행|해결)(?:[.!]|$|\s+(?:그리고|다음))/
const DISCUSSION = /^(?:(?:이게\s*)?(?:뭐|무엇|어떻게)|설명|뜻|설정|사용법|명령어|토큰|비용|기능|차이|관련|대해|플랜|리서치|상태|인지|(?:켜|꺼)져|(?:사용|실행|적용)\s*중|(?:mode\s+)?(?:is|does|means|usage|vs|status|help|enabled|disabled)\b)/i
const MODE_QUESTION = /[?？]|는\s*법|^(?:(?:사용|실행|적용|활성화|해제|중지|중단|비활성화|종료|켜기|끄기)(?:하는|시키는)?\s*)?방법|해도\s*(?:돼|되)|하면\s*(?:돼|되)/
const KEEP_ENABLED = /^(?:(?:해제|비활성화|중지|중단|종료)\s*(?:말고|하지\s*(?:마|말))|끄지\s*(?:마|말))/
const DISABLE_PREFIX = /\b(?:disable|stop(?:\s+using)?|turn\s+off|deactivate|without)\s+(?:the\s+)?$/i
const DISABLE_SUFFIX = /^(?:(?:해제|중지|중단|비활성화|종료|꺼)(?:해|시켜)?\s*(?:줘|주세요|요)?(?:[.!]|$|\s)|(?:mode\s+)?(?:off|stop|disable)\b|[가-힣]*하지\s*(?:마|말|않아도))/i

const skillNamePattern = (body: string): RegExp =>
  new RegExp(String.raw`${NOT_AFTER_IDENTIFIER}\b${body}\b${NOT_INTO_IDENTIFIER}${NOT_BEFORE_PATH}`, "i")

export interface SkillPointer {
  readonly skill: string
}

const POINTERS: readonly (SkillPointer & { readonly pattern: RegExp })[] = [
  {
    skill: "ulw-plan",
    pattern: skillNamePattern(String.raw`ulw[\s-]*plan`),
  },
  {
    skill: "ulw-research",
    pattern: skillNamePattern(String.raw`ulw[\s-]*research`),
  },
]

export function ultraworkIntent(text: string): "enable" | "disable" | undefined {
  const visible = stripQuotedSpans(text)
  const positive = maskNegatedInvocations(visible)
  let intent: "enable" | "disable" | undefined
  for (const match of visible.matchAll(ULTRAWORK_PATTERN)) {
    const before = visible.slice(0, match.index)
    const after = visible.slice(match.index + match[0].length).trimEnd()
    const phrase = after.replace(/^(?:[은는이가을를]|으?로)?\s*(?:모드(?:[은는이가을를]|으?로)?\s*)?/, "")
    const clause = phrase.split(/[.!;,\n]/, 1)[0] ?? ""
    if (DISCUSSION.test(phrase) || MODE_QUESTION.test(clause) || KEEP_ENABLED.test(phrase)) continue
    if (/\b(?:how\s+(?:to|do I|can I)|can I|should I|don['’]t disable|do not disable)\s*(?:use|disable|turn off|enable|run)?\s*$/i.test(before)) continue
    if (positive[match.index] === "\0" || DISABLE_PREFIX.test(before) || DISABLE_SUFFIX.test(phrase)) {
      intent = "disable"
    } else if (KOREAN_INVOCATION.test(phrase) || (/^(?:으?로|\s*모드로)/.test(after) && KOREAN_REQUEST.test(phrase))) {
      intent = "enable"
    } else if (INVOCATION_PREFIX.test(before) && (/^(?:$|[:!,])/.test(after) || (/^\s/.test(after) && (/^[a-z]/i.test(phrase) || KOREAN_REQUEST.test(phrase))))) {
      intent = "enable"
    }
  }
  return intent
}

export function isUltraworkRequest(text: string): boolean {
  return ultraworkIntent(text) === "enable"
}

export function matchSkillPointers(text: string): SkillPointer[] {
  const visible = stripQuotedRegions(text)
  return POINTERS.filter((pointer) => pointer.pattern.test(visible))
}

export function renderSkillPointer(pointer: SkillPointer): string {
  return [
    `<omo-${pointer.skill}-pointer>`,
    `If the user is asking to run ${pointer.skill}, load the \`${pointer.skill}\` skill with the skill tool.`,
    `If ${pointer.skill} is only being discussed, quoted, or relayed from another session, ignore this pointer.`,
    `</omo-${pointer.skill}-pointer>`,
  ].join("\n")
}
