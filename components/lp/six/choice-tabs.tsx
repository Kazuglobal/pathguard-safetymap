"use client"

interface ChoiceTabsProps {
  label: string
  options: readonly { key: string; label: string }[]
  value: string
  onChange: (key: string) => void
  tone?: "hedge" | "red"
}

/** どれか1つを選ぶ切り替え(見え方・時間・災害) */
export function ChoiceTabs({ label, options, value, onChange, tone = "hedge" }: ChoiceTabsProps) {
  return (
    <div className="lp-tabs" data-tone={tone} role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.key} type="button" aria-pressed={option.key === value} onClick={() => onChange(option.key)}>
          {option.label}
        </button>
      ))}
    </div>
  )
}
