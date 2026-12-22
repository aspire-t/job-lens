import { Input } from '@/components/ui/input'

export function SuggestInput({
  id,
  label,
  value,
  onChange,
  options,
  placeholder
}: {
  id: string
  label: string
  value: string
  onChange: (next: string) => void
  options: string[]
  placeholder: string
}) {
  const listId = `${id}-options`
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <Input id={id} list={listId} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
      <datalist id={listId}>
        {options.map((option) => <option key={option} value={option} />)}
      </datalist>
    </div>
  )
}
