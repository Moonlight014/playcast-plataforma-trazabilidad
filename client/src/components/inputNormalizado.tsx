import React, { forwardRef } from 'react';
import { collapseStripLeading, trimAndCollapse } from '../lib/normalize';

type Props = React.InputHTMLAttributes<HTMLInputElement> & {
  multiline?: boolean;
  textareaRows?: number;
  normalize?: boolean; //default true
};

const InputNormalizado = forwardRef<HTMLInputElement | HTMLTextAreaElement, Props>((props, ref) => {
  const { multiline = false, textareaRows = 3, normalize = true, onChange, onBlur, value, ...rest } = props;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (!onChange) return;
    const raw = String(e.target.value || '');
    const v = normalize ? collapseStripLeading(raw) : raw;
    //crear evento sintético para pasar el valor normalizado
    const ev = Object.create(e);
    ev.target = { ...e.target, value: v };
    onChange(ev);
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (normalize && onChange) {
      const raw = String(e.target.value || '');
      const v = trimAndCollapse(raw);
      const ev = Object.create(e);
      ev.target = { ...e.target, value: v };
      onChange(ev);
    }
    if (onBlur) (onBlur as any)(e);
  };

  if (multiline) {
    return (
      <textarea
        {...(rest as React.TextareaHTMLAttributes<HTMLTextAreaElement>)}
        ref={ref as any}
        className={rest.className}
        rows={textareaRows}
        value={value as any}
        onChange={handleChange}
        onBlur={handleBlur}
      />
    );
  }

  return (
    <input
      {...(rest as React.InputHTMLAttributes<HTMLInputElement>)}
      ref={ref as any}
      value={value as any}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  );
});

export default InputNormalizado;
