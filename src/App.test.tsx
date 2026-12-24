// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from './auth/AuthProvider'
import { ThemeProvider } from './theme/ThemeProvider'

// Supabase tidak dikonfigurasi di test: app harus tetap render halaman login.
vi.mock('./lib/supabase', () => ({
  supabaseConfigured: false,
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  },
}))

import App from './App'

afterEach(cleanup)

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  )
}

describe('smoke render', () => {
  it('halaman login tampil saat belum ada sesi', async () => {
    renderAt('/login')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Masuk' })).toBeTruthy())
    expect(screen.getByLabelText('Email')).toBeTruthy()
    expect(screen.getByLabelText('Password')).toBeTruthy()
  })

  it('halaman daftar tampil', async () => {
    renderAt('/daftar')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Daftar' })).toBeTruthy())
  })

  it('halaman reset password tampil', async () => {
    renderAt('/lupa-password')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Reset password' })).toBeTruthy())
  })

  it('tanpa sesi, halaman privat dialihkan ke login', async () => {
    renderAt('/riwayat')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Masuk' })).toBeTruthy())
  })

  it('route tak dikenal menampilkan 404', async () => {
    renderAt('/tidak-ada')
    expect(screen.getByText('404')).toBeTruthy()
  })
})
