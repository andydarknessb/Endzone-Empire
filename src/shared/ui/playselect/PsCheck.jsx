import React from 'react';
import { Box } from '@mui/material';
import { PixelCheck } from './Icons';

/**
 * The house checkbox (ADR 0067): a 24px Ink box over a native input that covers its 44px label, so the whole label is the target.
 * `ariaLabel` names the input when the visible label is not the name (a table row's bare checkbox names its player; `testId` marks it for tests).
 */
export function PsCheck({
  label, checked, onChange, disabled = false, ariaLabel, testId,
}) {
  return (
    <Box
      component="label"
      sx={{
        position: 'relative', display: 'inline-flex', alignItems: 'center', gap: '10px', minHeight: '44px', fontSize: '15px', fontWeight: 600, cursor: 'pointer',
        '& input:focus-visible + span': { outline: '3px solid var(--ps-focus)', boxShadow: '0 0 0 7px var(--ps-halo)' },
      }}
    >
      <Box
        component="input"
        type="checkbox"
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        aria-label={ariaLabel}
        data-testid={testId}
        sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', m: 0, opacity: 0, cursor: 'pointer' }}
      />
      <Box
        component="span"
        aria-hidden="true"
        sx={{
          display: 'grid', placeItems: 'center', width: '24px', height: '24px', boxSizing: 'border-box',
          border: `2px solid ${disabled ? 'var(--ps-dim)' : 'var(--ps-ink)'}`, color: disabled ? 'var(--ps-dim)' : 'var(--ps-ink)',
        }}
      >
        {checked ? <PixelCheck /> : null}
      </Box>
      <span>{label}</span>
    </Box>
  );
}

export default PsCheck;
