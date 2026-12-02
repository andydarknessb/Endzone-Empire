import React from 'react';
import { screen } from '@testing-library/react';
import renderWithProviders from '../../test-utils/renderWithProviders';
import ProtectedRoute from './ProtectedRoute';

test('renders the protected children when a user is logged in', () => {
  renderWithProviders(
    <ProtectedRoute>
      <div>Secret Content</div>
    </ProtectedRoute>,
    { state: { user: { id: 1, username: 'alice' } } }
  );

  expect(screen.getByText('Secret Content')).toBeInTheDocument();
});

test('renders LoginPage instead of the children when no user is logged in', async () => {
  renderWithProviders(
    <ProtectedRoute>
      <div>Secret Content</div>
    </ProtectedRoute>,
    { state: { user: {} } }
  );

  expect(screen.queryByText('Secret Content')).not.toBeInTheDocument();
  // LoginPage renders LoginForm, which has a "Login" heading
  const heading = await screen.findByRole('heading', { name: 'Login' });
  expect(heading).toBeInTheDocument();
  // The guard's notice sits inside the login form, between the heading and the first field, as plain text
  const notice = screen.getByText('Log in to continue to this page.');
  const form = screen.getByRole('button', { name: 'Log In' }).form;
  expect(form).toContainElement(notice);
  expect(heading.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(notice.compareDocumentPosition(screen.getByLabelText(/username/i)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(notice).not.toHaveClass('alert');
  expect(notice).not.toHaveAttribute('role', 'alert');
});
