import { groupFields } from './grouping'
import { computeLabelMeta } from './labels'
import { buildSnapshot, references, snapshotSignature } from './references'
import { scanElements } from './scanner'

/** Dev-only commands, loaded only when the URL hash contains `sathi-dev`. */
export function runDevCommands(): void {
  const rows = scanElements().map((field, index) => {
    const meta = computeLabelMeta(field.element, index + 1)
    return {
      tag: field.element.tagName.toLowerCase(),
      type: field.element.getAttribute('type') ?? '',
      kind: field.kind,
      visible: field.visible,
      disabled: field.disabled,
      readOnly: field.readOnly,
      required: field.required,
      visualTarget: field.visualTarget.tagName.toLowerCase(),
      label: meta.label,
      labelSource: meta.labelSource,
    }
  })
  console.table(rows)

  for (const section of groupFields(scanElements())) {
    console.groupCollapsed(`${section.title} (${section.fields.length})`)
    console.table(
      section.fields.map((field, index) => ({
        '#': index + 1,
        label: field.label,
        source: field.labelSource,
        type: field.type,
        group: field.isGroup ? `${field.options?.length ?? 0} options` : '',
      })),
    )
    console.groupEnd()
  }

  const first = buildSnapshot(0)
  const firstIds = first.sections.flatMap((section) => section.fields.map((field) => field.id))
  const second = buildSnapshot(0)
  const secondIds = second.sections.flatMap((section) => section.fields.map((field) => field.id))
  console.info('[Sathi AI] snapshot', {
    fields: first.totalFields,
    idsStable: JSON.stringify(firstIds) === JSON.stringify(secondIds),
    signatureStable: snapshotSignature(first) === snapshotSignature(second),
  })
  const sample = first.sections[0]?.fields[0]
  if (sample) console.info('[Sathi AI] resolve sample', references.resolve(sample.id) !== null)
}
