import React from 'react';
import { render, screen } from '@testing-library/react';
import AppErrorBoundary from './AppErrorBoundary';
import { claimDevice, releaseDevice, saveDeviceCopy } from '../../lib/deviceCopy';

jest.mock('../../monitoring/sentry', () => ({ captureBrowserError: jest.fn() }));

const Broken = () => {
  throw new Error('a copy with the wrong shape');
};

const deviceKeys = () => Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
  .filter((key) => key.startsWith('ee:device:'));

beforeEach(() => {
  localStorage.clear();
  claimDevice({ id: 7 });
  saveDeviceCopy(['league', '7'], { wrong: 'shape' });
});

afterEach(() => {
  jest.restoreAllMocks();
  releaseDevice();
  localStorage.clear();
});

describe('AppErrorBoundary and the device copy', () => {
  it('a render error shows the error screen and releases the device, so the next load starts without a copy', () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(deviceKeys().length).toBeGreaterThan(0);

    render(<AppErrorBoundary><Broken /></AppErrorBoundary>);

    expect(screen.getByRole('alert')).toHaveTextContent('Endzone Empire hit an unexpected error');
    expect(deviceKeys()).toEqual([]);
  });
});
