import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  SelectHTMLAttributes,
} from 'react'
import { useId } from 'react'
import { ChevronDown } from 'lucide-react'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>
export function Button({
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  return <button type={type} className={`button ${className}`} {...props} />
}
export function IconButton({
  label,
  className = '',
  ...props
}: ButtonProps & { label: string }) {
  return (
    <Button
      {...props}
      aria-label={label}
      title={label}
      className={`icon-button ${className}`}
    />
  )
}

export function Input({
  label,
  id,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const uid = useId()
  return (
    <label className="field" htmlFor={id ?? uid}>
      <span className="sr-only">{label}</span>
      <input id={id ?? uid} {...props} />
    </label>
  )
}
export function Select({
  label,
  id,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  const uid = useId()
  return (
    <label className="field select" htmlFor={id ?? uid}>
      <span className="sr-only">{label}</span>
      <select id={id ?? uid} {...props}>
        {children}
      </select>
      <ChevronDown size={14} aria-hidden="true" />
    </label>
  )
}
