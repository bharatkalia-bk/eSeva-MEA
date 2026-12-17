import { useEffect, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type DefaultValues, type FieldValues, type Path } from 'react-hook-form';
import type { ZodType } from 'zod';
import { ApiError } from '../api/client';

/**
 * React Hook Form + shared Zod schema, validated on blur and on submit (PRD §7.2).
 * Server field errors are put on the matching fields; after a failed submit the
 * error summary is shown and focused (instead of jumping to the first field).
 */
export function useApiForm<T extends FieldValues>(schema: ZodType, defaultValues: DefaultValues<T>) {
  const form = useForm<T>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(schema as any) as any,
    mode: 'onBlur',
    reValidateMode: 'onChange',
    shouldFocusError: false,
    defaultValues,
  });
  const [formError, setFormError] = useState<string>('');
  const [summaryShown, setSummaryShown] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const summaryRef = useRef<HTMLDivElement>(null);

  // Focus once the summary has actually rendered for this failed submit. Field errors can arrive a
  // render after `summaryShown`, so retry on each render until the element exists, once per submit.
  const focusedTick = useRef(0);
  useEffect(() => {
    if (focusTick > focusedTick.current && summaryRef.current) {
      focusedTick.current = focusTick;
      summaryRef.current.focus();
    }
  });

  const fail = () => {
    setSummaryShown(true);
    setFocusTick((t) => t + 1);
  };

  /** Wraps the submit handler: shows the summary for client and server errors. */
  const submit = (fn: (values: T) => Promise<void>) =>
    form.handleSubmit(
      async (values) => {
        setFormError('');
        setSummaryShown(false);
        try {
          await fn(values);
        } catch (e) {
          if (e instanceof ApiError) {
            if (e.fieldErrors) {
              for (const [k, msg] of Object.entries(e.fieldErrors)) form.setError(k as Path<T>, { type: 'server', message: msg });
              setFormError(e.fieldErrors._form ?? (Object.keys(e.fieldErrors).length ? '' : e.message));
            } else {
              setFormError(e.message);
            }
          } else {
            setFormError('Something went wrong. Please check your connection and try again.');
          }
          fail();
        }
      },
      () => {
        setFormError('');
        fail();
      },
    );

  const errors = flattenErrors(form.formState.errors);
  return { form, submit, errors, formError, setFormError, summaryShown, summaryRef };
}

/** Flattens nested React Hook Form errors to { "currentAddress.line1": "message" }. */
export function flattenErrors(errs: object, prefix = ''): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(errs)) {
    if (!v || typeof v !== 'object') continue;
    const key = prefix ? `${prefix}.${k}` : k;
    const msg = (v as { message?: unknown }).message;
    if (typeof msg === 'string') out[key] = msg;
    else if (!('ref' in v)) Object.assign(out, flattenErrors(v as object, key));
  }
  return out;
}
