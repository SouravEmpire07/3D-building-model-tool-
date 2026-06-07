'use client'

import { useRef } from 'react'

interface Props {
  value: string
  onChange: (e164: string) => void
  disabled?: boolean
  placeholder?: string
}

const COUNTRY_CODE = '+91'

export default function PhoneInput({
  value,
  onChange,
  disabled = false,
  placeholder = '98765 43210',
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null)

  // value is stored as the 10-digit local number; E.164 is emitted via onChange
  const localNumber = value.startsWith(COUNTRY_CODE)
    ? value.slice(COUNTRY_CODE.length)
    : value

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value.replace(/\D/g, '').slice(0, 10)
    onChange(raw.length > 0 ? `${COUNTRY_CODE}${raw}` : '')
  }

  return (
    <div className="flex">
      <span className="inline-flex items-center px-3 border border-r-0 border-neutral-300 bg-neutral-50 rounded-l-lg text-sm text-neutral-500 select-none">
        {COUNTRY_CODE}
      </span>
      <input
        ref={inputRef}
        type="tel"
        inputMode="numeric"
        value={localNumber}
        onChange={handleChange}
        disabled={disabled}
        placeholder={placeholder}
        maxLength={10}
        className="flex-1 px-3 py-2.5 border border-neutral-300 rounded-r-lg text-sm text-neutral-900 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-neutral-900 focus:border-transparent disabled:bg-neutral-50 disabled:text-neutral-400 transition-shadow"
        aria-label="Phone number"
      />
    </div>
  )
}
