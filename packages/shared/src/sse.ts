import { AgentEventSchema, type AgentEvent } from './schema.js'

export function formatSSE(event: AgentEvent): string {
  return `data: ${JSON.stringify(AgentEventSchema.parse(event))}\n\n`
}

export function parseSSE(input: string): { events: AgentEvent[]; remainder: string } {
  const chunks = input.split(/\r?\n\r?\n/)
  const remainder = chunks.pop() ?? ''
  const events: AgentEvent[] = []

  for (const chunk of chunks) {
    const data = chunk
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).replace(/^ /, ''))
      .join('\n')
    if (data.length === 0) continue
    events.push(AgentEventSchema.parse(JSON.parse(data) as unknown))
  }

  return { events, remainder }
}
