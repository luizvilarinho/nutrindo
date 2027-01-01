"use client";

import { ChevronDown } from "lucide-react";
import {
  createContext,
  useContext,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { cn } from "@/lib/cn";
import { HelpTip } from "./help-tip";

type FieldCtx = { id: string; invalid: boolean; describedBy: string | undefined; required: boolean };

const FieldContext = createContext<FieldCtx | null>(null);

type FieldProps = {
  label: ReactNode;
  /** Id do controle. Sem ele, o Field gera um. */
  htmlFor?: string;
  hint?: ReactNode;
  /** Explicação que abre no ícone (?) ao lado do rótulo. Para o que todos precisam ler, use `hint`. */
  help?: ReactNode;
  error?: string | null;
  required?: boolean;
  className?: string;
  children: ReactNode;
};

/**
 * Rótulo visível + controle + ajuda/erro. O controle filho (Input, Textarea, Select)
 * recebe id, aria-invalid e aria-describedby automaticamente.
 */
export function Field({ label, htmlFor, hint, help, error, required = false, className, children }: FieldProps) {
  const auto = useId();
  const id = htmlFor ?? auto;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
  return (
    <FieldContext.Provider value={{ id, invalid: Boolean(error), describedBy, required }}>
      <div className={cn("flex min-w-0 flex-col gap-2", className)}>
        <div className="flex items-center gap-1">
          <label htmlFor={id} className="type-body-sm font-medium text-text">
            {label}
            {required && (
              <>
                <span aria-hidden="true" className="text-text-tertiary">
                  {" "}
                  *
                </span>
                <span className="sr-only"> (obrigatório)</span>
              </>
            )}
          </label>
          {help && <HelpTip label={typeof label === "string" ? label : "este campo"}>{help}</HelpTip>}
        </div>
        {children}
        {error && (
          <p id={errorId} className="type-body-sm text-danger">
            {error}
          </p>
        )}
        {hint && (
          <p id={hintId} className="type-body-sm text-text-tertiary">
            {hint}
          </p>
        )}
      </div>
    </FieldContext.Provider>
  );
}

function useFieldProps(id?: string, invalid?: boolean) {
  const ctx = useContext(FieldContext);
  const isInvalid = invalid ?? ctx?.invalid ?? false;
  return {
    id: id ?? ctx?.id,
    "aria-invalid": isInvalid || undefined,
    "aria-describedby": ctx?.describedBy,
    "aria-required": ctx?.required || undefined,
  };
}

const CONTROL =
  "w-full min-w-0 rounded-sm border border-border-strong bg-surface type-body text-text placeholder:text-text-tertiary transition-colors duration-150 ease-out focus:border-primary disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-text-tertiary aria-[invalid=true]:border-danger";

type InputProps = InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean };

export function Input({ className, id, invalid, ...rest }: InputProps) {
  const field = useFieldProps(id, invalid);
  return <input {...field} className={cn(CONTROL, "h-12 px-4 sm:h-10", className)} {...rest} />;
}

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean };

export function Textarea({ className, id, invalid, rows = 4, ...rest }: TextareaProps) {
  const field = useFieldProps(id, invalid);
  return <textarea {...field} rows={rows} className={cn(CONTROL, "px-4 py-2", className)} {...rest} />;
}

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean };

/** Select nativo com seta própria. */
export function Select({ className, id, invalid, children, ...rest }: SelectProps) {
  const field = useFieldProps(id, invalid);
  return (
    <div className={cn("relative min-w-0", className)}>
      <select {...field} className={cn(CONTROL, "h-12 appearance-none pr-10 pl-4 sm:h-10")} {...rest}>
        {children}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-text-secondary" />
    </div>
  );
}

type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  label: ReactNode;
  description?: ReactNode;
};

export function Checkbox({ label, description, className, id, ...rest }: CheckboxProps) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <div className={cn("flex items-start gap-2", className)}>
      <input id={inputId} type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" {...rest} />
      <label htmlFor={inputId} className="flex flex-col type-body text-text">
        {label}
        {description && <span className="type-body-sm text-text-secondary">{description}</span>}
      </label>
    </div>
  );
}

type RadioOption<T extends string> = { value: T; label: ReactNode; description?: ReactNode; disabled?: boolean };

type RadioGroupProps<T extends string> = {
  legend: ReactNode;
  name: string;
  value: T;
  onChange: (value: T) => void;
  options: RadioOption<T>[];
  error?: string | null;
  className?: string;
};

export function RadioGroup<T extends string>({ legend, name, value, onChange, options, error, className }: RadioGroupProps<T>) {
  const errorId = useId();
  return (
    <fieldset className={cn("flex min-w-0 flex-col gap-2", className)} aria-describedby={error ? errorId : undefined}>
      <legend className="mb-2 type-body-sm font-medium text-text">{legend}</legend>
      {options.map((o) => {
        const id = `${name}-${o.value}`;
        return (
          <div key={o.value} className="flex items-start gap-2">
            <input
              id={id}
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              disabled={o.disabled}
              onChange={() => onChange(o.value)}
              className="mt-1 size-4 shrink-0 accent-primary"
            />
            <label htmlFor={id} className="flex flex-col type-body text-text">
              {o.label}
              {o.description && <span className="type-body-sm text-text-secondary">{o.description}</span>}
            </label>
          </div>
        );
      })}
      {error && (
        <p id={errorId} className="type-body-sm text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
