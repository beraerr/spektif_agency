/**
 * Consistency check for the translation files. Run with `bun run check:i18n` from the repository root.
 *
 * Fails (exit code 1) when:
 *  - the key sets of tr / en / pl differ, or a value is empty;
 *  - a value is not valid ICU MessageFormat, uses different arguments than the other locales,
 *    or a plural lacks a category its language needs (Polish: one / few / many / other);
 *  - a key used in the code (t('key'), t.rich('key'), namespaced via useTranslations / getTranslations)
 *    is missing from a locale, or a key is not used anywhere;
 *  - `errors.*` differs from ERROR_CODES, or ERROR_CODES differs from the backend ErrorCode union;
 *  - a tr / pl sentence (more than 3 words) is identical to the English one.
 */
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { parse, TYPE, type MessageFormatElement } from '@formatjs/icu-messageformat-parser'
import { ERROR_CODES } from '../src/lib/error-codes'

const WEB_ROOT = path.resolve(__dirname, '..')
const SRC_ROOT = path.join(WEB_ROOT, 'src')
const MESSAGES_ROOT = path.join(WEB_ROOT, 'messages')
const BACKEND_INDEX = path.resolve(WEB_ROOT, '../../functions/src/index.ts')

const LOCALES = ['en', 'tr', 'pl'] as const
type Locale = (typeof LOCALES)[number]
const REFERENCE: Locale = 'en'

/** Codes raised by the web app itself; every other code must exist in the backend ErrorCode union. */
const CLIENT_ERROR_CODES: readonly string[] = ['NETWORK_ERROR', 'NOT_SIGNED_IN', 'UNKNOWN_ERROR']

/** Values that are legitimately the same in every language: brand names and the like (compared by exact value). */
const SAME_AS_ENGLISH_ALLOWLIST: readonly string[] = ['Spektif Agency']

const SENTENCE_MIN_WORDS = 4

const problems: string[] = []
const fail = (message: string) => problems.push(message)

type Flat = Map<string, string>

function flatten(value: unknown, prefix: string, out: Flat): void {
  if (typeof value === 'string') {
    out.set(prefix, value)
    return
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(`${prefix}: messages must be strings or objects`)
    return
  }
  for (const [key, child] of Object.entries(value)) flatten(child, prefix ? `${prefix}.${key}` : key, out)
}

function loadMessages(): Record<Locale, Flat> {
  const result = {} as Record<Locale, Flat>
  for (const locale of LOCALES) {
    const flat: Flat = new Map()
    flatten(JSON.parse(fs.readFileSync(path.join(MESSAGES_ROOT, `${locale}.json`), 'utf8')), '', flat)
    result[locale] = flat
  }
  return result
}

// ---------------------------------------------------------------------------------------------------------------------
// ICU
// ---------------------------------------------------------------------------------------------------------------------

interface IcuInfo {
  args: Set<string>
  /** Plural elements as [argument, categories present]. */
  plurals: Array<{ arg: string; categories: Set<string> }>
}

function inspectIcu(elements: MessageFormatElement[], info: IcuInfo): void {
  for (const element of elements) {
    switch (element.type) {
      case TYPE.argument:
      case TYPE.number:
      case TYPE.date:
      case TYPE.time:
        info.args.add(element.value)
        break
      case TYPE.select:
        info.args.add(element.value)
        for (const option of Object.values(element.options)) inspectIcu(option.value, info)
        break
      case TYPE.plural: {
        info.args.add(element.value)
        info.plurals.push({ arg: element.value, categories: new Set(Object.keys(element.options)) })
        for (const option of Object.values(element.options)) inspectIcu(option.value, info)
        break
      }
      case TYPE.tag:
        inspectIcu(element.children, info)
        break
      default:
        break
    }
  }
}

function checkIcu(messages: Record<Locale, Flat>): void {
  const infoByLocale = {} as Record<Locale, Map<string, IcuInfo>>
  for (const locale of LOCALES) {
    infoByLocale[locale] = new Map()
    const required = new Set(new Intl.PluralRules(locale).resolvedOptions().pluralCategories)
    for (const [key, value] of messages[locale]) {
      let ast: MessageFormatElement[]
      try {
        ast = parse(value)
      } catch (error) {
        fail(`[${locale}] ${key}: invalid ICU syntax (${error instanceof Error ? error.message : String(error)})`)
        continue
      }
      const info: IcuInfo = { args: new Set(), plurals: [] }
      inspectIcu(ast, info)
      infoByLocale[locale].set(key, info)
      for (const plural of info.plurals) {
        const missing = [...required].filter(category => !plural.categories.has(category))
        if (missing.length > 0) {
          fail(`[${locale}] ${key}: plural "${plural.arg}" lacks the categories ${missing.join(', ')} this language needs`)
        }
      }
    }
  }
  for (const [key, reference] of infoByLocale[REFERENCE]) {
    for (const locale of LOCALES) {
      if (locale === REFERENCE) continue
      const other = infoByLocale[locale].get(key)
      if (!other) continue
      const same = reference.args.size === other.args.size && [...reference.args].every(arg => other.args.has(arg))
      if (!same) {
        fail(
          `[${locale}] ${key}: arguments {${[...other.args].join(', ')}} differ from ${REFERENCE} {${[...reference.args].join(', ')}}`
        )
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Key sets, empty values, untranslated sentences
// ---------------------------------------------------------------------------------------------------------------------

function checkKeySets(messages: Record<Locale, Flat>): void {
  const reference = messages[REFERENCE]
  for (const locale of LOCALES) {
    if (locale === REFERENCE) continue
    for (const key of reference.keys()) if (!messages[locale].has(key)) fail(`[${locale}] missing key ${key}`)
    for (const key of messages[locale].keys()) if (!reference.has(key)) fail(`[${locale}] extra key ${key} (not in ${REFERENCE})`)
  }
  for (const locale of LOCALES) {
    for (const [key, value] of messages[locale]) if (value.trim() === '') fail(`[${locale}] ${key}: empty value`)
  }
}

function wordCount(value: string): number {
  return value
    .replace(/<[^>]+>/g, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .split(/\s+/)
    .filter(word => /\p{L}/u.test(word)).length
}

function checkUntranslated(messages: Record<Locale, Flat>): void {
  for (const locale of LOCALES) {
    if (locale === REFERENCE) continue
    for (const [key, value] of messages[locale]) {
      const english = messages[REFERENCE].get(key)
      if (english === undefined || value !== english) continue
      if (SAME_AS_ENGLISH_ALLOWLIST.includes(value)) continue
      if (wordCount(value) >= SENTENCE_MIN_WORDS) fail(`[${locale}] ${key}: identical to English ("${value}")`)
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Keys used in code
// ---------------------------------------------------------------------------------------------------------------------

interface Usage {
  /** Full key, e.g. "board.nav.chat". */
  key: string
  where: string
}
interface DynamicUsage {
  /** Namespace-qualified prefix of a template literal, e.g. "cardModal.itemTypes.". */
  prefix: string
  where: string
}

const TRANSLATOR_FACTORIES = new Set(['useTranslations', 'getTranslations'])

function listSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) listSourceFiles(full, out)
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) out.push(full)
  }
  return out
}

function stringOf(node: ts.Node | undefined): string | undefined {
  if (node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))) return node.text
  return undefined
}

/** Namespace of useTranslations('ns') / getTranslations('ns') / getTranslations({ locale, namespace: 'ns' }). */
function namespaceOfFactoryCall(call: ts.CallExpression): string | null | undefined {
  const [first] = call.arguments
  if (!first) return '' // useTranslations() reads from the root
  const literal = stringOf(first)
  if (literal !== undefined) return literal
  if (ts.isObjectLiteralExpression(first)) {
    for (const property of first.properties) {
      if (ts.isPropertyAssignment(property) && property.name.getText() === 'namespace') {
        return stringOf(property.initializer) ?? null
      }
    }
    return ''
  }
  return null // computed namespace: cannot be checked
}

function unwrapAwait(expression: ts.Expression): ts.Expression {
  return ts.isAwaitExpression(expression) ? unwrapAwait(expression.expression) : expression
}

function enclosingScope(node: ts.Node): ts.Node {
  let current: ts.Node | undefined = node.parent
  while (current && !ts.isFunctionLike(current) && !ts.isSourceFile(current)) current = current.parent
  return current ?? node.getSourceFile()
}

function collectUsages(): { exact: Usage[]; dynamic: DynamicUsage[]; unchecked: string[] } {
  const exact: Usage[] = []
  const dynamic: DynamicUsage[] = []
  const unchecked: string[] = []

  for (const file of listSourceFiles(SRC_ROOT)) {
    const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    const relative = path.relative(WEB_ROOT, file)
    const where = (node: ts.Node) => `${relative}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`

    // 1. translator variables: scope node -> variable name -> namespace (null when it cannot be determined)
    const scopes = new Map<ts.Node, Map<string, string | null>>()
    const visitDeclarations = (node: ts.Node) => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
        const initializer = unwrapAwait(node.initializer)
        if (
          ts.isCallExpression(initializer) &&
          ts.isIdentifier(initializer.expression) &&
          TRANSLATOR_FACTORIES.has(initializer.expression.text)
        ) {
          const scope = enclosingScope(node)
          const names = scopes.get(scope) ?? new Map<string, string | null>()
          names.set(node.name.text, namespaceOfFactoryCall(initializer) ?? null)
          scopes.set(scope, names)
        }
      }
      ts.forEachChild(node, visitDeclarations)
    }
    visitDeclarations(source)
    if (scopes.size === 0) continue

    const resolve = (from: ts.Node, name: string): { found: boolean; namespace: string | null } => {
      let current: ts.Node | undefined = from
      while (current) {
        const names = scopes.get(current)
        if (names?.has(name)) return { found: true, namespace: names.get(name) ?? null }
        current = current.parent
      }
      return { found: false, namespace: null }
    }

    const visitKeyExpression = (
      argument: ts.Expression,
      qualify: (key: string) => string,
      location: string,
      description: string
    ): void => {
      const literal = stringOf(argument)
      if (literal !== undefined) {
        exact.push({ key: qualify(literal), where: location })
      } else if (ts.isConditionalExpression(argument)) {
        visitKeyExpression(argument.whenTrue, qualify, location, description)
        visitKeyExpression(argument.whenFalse, qualify, location, description)
      } else if (ts.isParenthesizedExpression(argument)) {
        visitKeyExpression(argument.expression, qualify, location, description)
      } else if (ts.isTemplateExpression(argument)) {
        dynamic.push({ prefix: qualify(argument.head.text), where: location })
      } else {
        // A value from a closed set (status, level, ...): every key of the namespace counts as used.
        unchecked.push(`${location}: ${description} is not a literal key`)
        dynamic.push({ prefix: qualify(''), where: location })
      }
    }

    // 2. calls: t('key'), t.rich('key'), t.raw('key'), t.has('key')
    const visitCalls = (node: ts.Node) => {
      if (ts.isCallExpression(node)) {
        let callee = node.expression
        if (
          ts.isPropertyAccessExpression(callee) &&
          ts.isIdentifier(callee.expression) &&
          ['rich', 'raw', 'has', 'markup'].includes(callee.name.text)
        ) {
          callee = callee.expression
        }
        if (ts.isIdentifier(callee)) {
          const { found, namespace } = resolve(node, callee.text)
          const [argument] = node.arguments
          if (found && argument) {
            const qualify = (key: string) => (namespace ? `${namespace}.${key}` : key)
            if (namespace === null) {
              unchecked.push(`${where(node)}: translator with a computed namespace`)
            } else {
              visitKeyExpression(argument, qualify, where(node), `${callee.text}(${argument.getText()})`)
            }
          }
        }
      }
      ts.forEachChild(node, visitCalls)
    }
    visitCalls(source)
  }
  return { exact, dynamic, unchecked }
}

function checkUsage(messages: Record<Locale, Flat>): void {
  const { exact, dynamic, unchecked } = collectUsages()
  const used = new Set<string>()

  for (const { key, where } of exact) {
    used.add(key)
    for (const locale of LOCALES) {
      if (!messages[locale].has(key)) fail(`[${locale}] ${key}: used in ${where} but missing`)
    }
  }
  for (const { prefix, where } of dynamic) {
    const matches = [...messages[REFERENCE].keys()].filter(key => key.startsWith(prefix))
    if (matches.length === 0) fail(`${prefix}*: used in ${where} but no key has this prefix`)
    for (const key of matches) used.add(key)
  }

  // errors.<CODE> is resolved at runtime from the error code; it is checked against ERROR_CODES below.
  for (const code of ERROR_CODES) used.add(`errors.${code}`)

  for (const key of messages[REFERENCE].keys()) {
    if (!used.has(key)) fail(`${key}: not used anywhere in src (remove it)`)
  }

  for (const note of unchecked) console.warn(`note: ${note}`)
}

// ---------------------------------------------------------------------------------------------------------------------
// Error codes
// ---------------------------------------------------------------------------------------------------------------------

function backendErrorCodes(): string[] {
  const text = fs.readFileSync(BACKEND_INDEX, 'utf8')
  const match = /type ErrorCode\s*=([^;]+);/.exec(text)
  if (!match?.[1]) {
    fail(`could not find the ErrorCode union in ${path.relative(WEB_ROOT, BACKEND_INDEX)}`)
    return []
  }
  return [...match[1].matchAll(/'([A-Z0-9_]+)'/g)].map(code => code[1] as string)
}

function checkErrorCodes(messages: Record<Locale, Flat>): void {
  const codes = new Set<string>(ERROR_CODES)
  for (const locale of LOCALES) {
    const keys = [...messages[locale].keys()].filter(key => key.startsWith('errors.')).map(key => key.slice('errors.'.length))
    for (const code of codes) if (!keys.includes(code)) fail(`[${locale}] errors.${code}: missing`)
    for (const key of keys) if (!codes.has(key)) fail(`[${locale}] errors.${key}: not in ERROR_CODES`)
  }
  const backend = backendErrorCodes()
  const expectedFromBackend = [...ERROR_CODES].filter(code => !CLIENT_ERROR_CODES.includes(code))
  for (const code of backend) if (!codes.has(code)) fail(`backend ErrorCode ${code} is missing in ERROR_CODES`)
  for (const code of expectedFromBackend) {
    if (!backend.includes(code)) fail(`ERROR_CODES has ${code}, which the backend ErrorCode union does not have`)
  }
}

// ---------------------------------------------------------------------------------------------------------------------

const messages = loadMessages()
checkKeySets(messages)
checkIcu(messages)
checkUntranslated(messages)
checkUsage(messages)
checkErrorCodes(messages)

if (problems.length > 0) {
  console.error(`check:i18n found ${problems.length} problem(s):`)
  for (const problem of problems) console.error(`  - ${problem}`)
  process.exit(1)
}
console.log(`check:i18n ok: ${messages[REFERENCE].size} keys in ${LOCALES.join(', ')}`)
