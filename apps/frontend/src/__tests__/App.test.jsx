import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
import { StatusBadge } from '../components/common/Badge.jsx';
import { JsonViewer } from '../components/common/JsonViewer.jsx';
import { ToastProvider } from '../components/common/ToastProvider.jsx';
import { LoginPage } from '../pages/LoginPage.jsx';
import * as AuthContextModule from '../context/AuthContext.jsx';

describe('RelayOps AI Frontend Components', () => {
  it('renders StatusBadge variants properly', () => {
    render(<StatusBadge status="DEAD_LETTER" />);
    expect(screen.getByText('DEAD LETTER')).toBeInTheDocument();
  });

  it('renders JsonViewer formatted payload', () => {
    render(<JsonViewer title="Payload" data={{ eventId: 'evt_1001', ok: true }} />);
    expect(screen.getByText('Payload')).toBeInTheDocument();
    expect(screen.getByText(/evt_1001/)).toBeInTheDocument();
  });

  it('shows error banner when LoginPage submission fails', async () => {
    const loginMock = vi.fn().mockRejectedValue({
      response: { data: { message: 'Invalid email or password' } },
    });
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      login: loginMock,
      isAuthenticated: false,
      loading: false,
    });

    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <ToastProvider>
          <LoginPage />
        </ToastProvider>
      </BrowserRouter>,
    );

    await user.type(screen.getByLabelText(/work email/i), 'demo@relayops.dev');
    await user.type(screen.getByLabelText(/password/i), 'WrongPass123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(loginMock).toHaveBeenCalledWith({
      email: 'demo@relayops.dev',
      password: 'WrongPass123',
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });
});

