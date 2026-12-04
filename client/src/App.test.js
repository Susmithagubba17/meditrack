import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Login from './components/auth/Login';
import Register from './components/auth/Register';
import ForgotPassword from './components/auth/ForgotPassword';

jest.mock('./context/AuthContext', () => ({
  useAuth: () => ({
    user: null,
    loading: false,
    isAuthenticated: false,
    login: jest.fn(),
    register: jest.fn(),
    forgotPassword: jest.fn(),
    resetPassword: jest.fn(),
    logout: jest.fn()
  })
}));

test('renders MediTrack login screen with forgot password link', () => {
  render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>
  );
  expect(screen.getByText(/MediTrack/i)).toBeInTheDocument();
  expect(screen.getByText(/Forgot Password\?/i)).toBeInTheDocument();
});

test('renders patient-only registration form without doctor or receptionist role choices', () => {
  render(
    <MemoryRouter>
      <Register />
    </MemoryRouter>
  );
  expect(screen.getByText(/Create your account/i)).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: /Doctor/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('option', { name: /Receptionist/i })).not.toBeInTheDocument();
});

test('renders forgot password screen', () => {
  render(
    <MemoryRouter>
      <ForgotPassword />
    </MemoryRouter>
  );
  expect(screen.getByText(/Reset your password/i)).toBeInTheDocument();
});
