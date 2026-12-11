import {
  AlignLeft,
  Box,
  Calendar,
  CheckSquare,
  ChevronsUpDown,
  CircleDot,
  Clock,
  Hash,
  Link,
  Lock,
  Mail,
  Palette,
  Phone,
  Search,
  SlidersHorizontal,
  Type,
  Upload,
  type LucideIcon,
} from 'lucide-react'

const ICONS: Record<string, LucideIcon> = {
  text: Type,
  email: Mail,
  tel: Phone,
  number: Hash,
  date: Calendar,
  time: Clock,
  month: Calendar,
  week: Calendar,
  'datetime-local': Clock,
  select: ChevronsUpDown,
  textarea: AlignLeft,
  radio: CircleDot,
  checkbox: CheckSquare,
  'checkbox-group': CheckSquare,
  file: Upload,
  password: Lock,
  search: Search,
  url: Link,
  range: SlidersHorizontal,
  color: Palette,
}

export function iconFor(type: string): LucideIcon {
  return ICONS[type] ?? Box
}

export function typeLabel(type: string, optionCount?: number, isGroup = false): string {
  const labels: Record<string, string> = {
    text: 'Text input', email: 'Email input', tel: 'Phone input', number: 'Number input',
    date: 'Date input', time: 'Time input', month: 'Month input', week: 'Week input',
    'datetime-local': 'Date & time input', select: 'Dropdown', textarea: 'Text area',
    radio: 'Radio group', checkbox: 'Checkbox', 'checkbox-group': 'Checkbox group',
    file: 'File upload', password: 'Password', search: 'Search input', url: 'URL input',
    range: 'Range slider', color: 'Color picker', textbox: 'Text input',
    combobox: 'Combobox', listbox: 'Listbox', switch: 'Switch', slider: 'Slider',
    spinbutton: 'Number input', searchbox: 'Search input',
  }
  const base = labels[type] ?? type.charAt(0).toLocaleUpperCase() + type.slice(1)
  if (isGroup || type === 'radio' || type === 'checkbox-group' || type === 'select') {
    return `${base} · ${optionCount ?? 0} options`
  }
  return base
}
