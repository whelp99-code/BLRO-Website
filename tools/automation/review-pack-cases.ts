import ts from "typescript"

import { AutomationError } from "./errors.ts"
import { caseRecordSchema, type CaseRecord } from "./review-pack-types.ts"

function stringLiteral(node: ts.Expression): string | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text
  }
  return undefined
}

function booleanLiteral(node: ts.Expression): boolean | undefined {
  if (node.kind === ts.SyntaxKind.TrueKeyword) {
    return true
  }
  if (node.kind === ts.SyntaxKind.FalseKeyword) {
    return false
  }
  return undefined
}

function arrayLiteral(node: ts.Expression | undefined): ts.ArrayLiteralExpression | undefined {
  if (node === undefined) {
    return undefined
  }
  if (ts.isArrayLiteralExpression(node)) {
    return node
  }
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
    return arrayLiteral(node.expression)
  }
  return undefined
}

function objectFields(node: ts.ObjectLiteralExpression): Record<string, string | boolean> {
  const fields: Record<string, string | boolean> = {}
  for (const property of node.properties) {
    if (!ts.isPropertyAssignment(property) || !ts.isIdentifier(property.name)) {
      throw new AutomationError("external-records-unreadable", "case record is not a literal")
    }
    const key = property.name.text
    const text = stringLiteral(property.initializer)
    const flag = booleanLiteral(property.initializer)
    if (text === undefined && flag === undefined) {
      throw new AutomationError("external-records-unreadable", "case record is not a literal")
    }
    fields[key] = text ?? flag ?? ""
  }
  return fields
}

export function readCaseRecords(sourceText: string, fileName: string): readonly CaseRecord[] {
  const source = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  let found: ts.ArrayLiteralExpression | undefined
  const visit = (node: ts.Node): void => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "SANGFOR_KOREA_CASE_RECORDS" &&
      node.initializer !== undefined
    ) {
      found = arrayLiteral(node.initializer)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  if (found === undefined) {
    throw new AutomationError("external-records-unreadable", "case records marker missing")
  }
  return found.elements.map((element) => {
    if (!ts.isObjectLiteralExpression(element)) {
      throw new AutomationError("external-records-unreadable", "case record is not a literal")
    }
    const loaded = caseRecordSchema.safeParse(objectFields(element))
    if (!loaded.success) {
      throw new AutomationError("external-records-unreadable", "case record failed schema")
    }
    return loaded.data
  })
}
