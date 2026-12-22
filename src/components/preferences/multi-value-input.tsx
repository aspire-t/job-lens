'use client'

import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export function MultiValueInput({
  id,
  label,
  values,
  onChange,
  options,
  placeholder,
  hint
}: {
  id: string
  label: string
  values: string[]
  onChange: (next: string[]) => void
  options: string[]
  placeholder: string
  hint?: string
}) {
  const [text, setText] = useState('')
  const [selected, setSelected] = useState('')

  function addValues(raw: string) {
    const items = raw
      .split(/[,，]/)
      .map((item) => item.trim())
      .filter(Boolean)
    if (items.length === 0) return
    const next = [...values]
    items.forEach((item) => {
      if (!next.includes(item)) next.push(item)
    })
    if (next.length !== values.length) onChange(next)
  }

  function handleInput(value: string) {
    if (!/[，,]/.test(value)) {
      setText(value)
      return
    }
    const parts = value.split(/[,，]/)
    const trailing = parts.pop()?.trim() ?? ''
    addValues(parts.join(','))
    setText(trailing)
  }

  function removeValue(value: string) {
    onChange(values.filter((item) => item !== value))
  }

  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      {hint && <p className="mb-2 text-xs text-muted">{hint}</p>}
      {values.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {values.map((value) => (
            <span key={value} className="inline-flex items-center gap-1.5 rounded-full border border-brand-cyan/30 bg-brand-cyan/10 px-3 py-1 text-sm text-cyan-100">
              {value}
              <button
                type="button"
                onClick={() => removeValue(value)}
                aria-label={`移除${value}`}
                className="cursor-pointer rounded-full p-0.5 text-cyan-200/70 transition hover:bg-white/10 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan/60"
              >
                <X className="h-3 w-3" aria-hidden />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id={id}
          value={text}
          onChange={(event) => handleInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              addValues(text)
              setText('')
            }
          }}
          onBlur={() => {
            addValues(text)
            setText('')
          }}
          placeholder={placeholder}
          className="flex-1"
        />
        <select
          value={selected}
          onChange={(event) => {
            const value = event.target.value
            setSelected('')
            if (value) addValues(value)
          }}
          aria-label={`${label}推荐选项`}
          className="field sm:w-48"
        >
          <option value="">选择推荐项</option>
          {options.map((option) => (
            <option key={option} value={option} disabled={values.includes(option)}>
              {option}
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="secondary"
          aria-label={`添加${label}`}
          onClick={() => {
            addValues(text)
            setText('')
          }}
        >
          <Plus className="h-4 w-4" aria-hidden />
          添加
        </Button>
      </div>
    </div>
  )
}
