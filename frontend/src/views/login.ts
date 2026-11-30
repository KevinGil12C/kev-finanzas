import { MaterialIcon } from '../components/MaterialIcon'
import { navigate } from '../router'
import { api } from '../services/api'
import { setUsuario } from '../state'
import { spinner } from '../ui'
import { esc } from '../utils'
import { CURATED_COLORS, showToast } from '../utils/alerts'

export function renderLogin(app: HTMLElement): void {
  let tab: 'login' | 'register' = 'login'
  let avatarColor: string = CURATED_COLORS[0]

  const render = (): void => {
    app.innerHTML = `<div class="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8 dark:bg-slate-950">
      <div class="card w-full max-w-md p-6 sm:p-8">
        <div class="flex flex-col items-center text-center">
          <img src="/finanzas/favicon.svg" alt="KevFinanzas" class="h-12 w-12 rounded-2xl shadow-sm" />
          <h1 class="mt-3 text-xl font-semibold tracking-tight">KevFinanzas</h1>
          <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Control financiero personal, multi-perfil y privado
          </p>
        </div>

        <div class="seg mt-6">
          <button type="button" data-tab="login" class="seg-btn ${
            tab === 'login' ? 'is-active' : ''
          }">Iniciar sesión</button>
          <button type="button" data-tab="register" class="seg-btn ${
            tab === 'register' ? 'is-active' : ''
          }">Crear perfil</button>
        </div>

        <form id="auth-form" novalidate class="mt-5 space-y-4">
          ${
            tab === 'register'
              ? `<label class="block">
                  <span class="label mb-1.5 block">Nombre visible</span>
                  <input id="auth-nombre" type="text" maxlength="100" required placeholder="Ej. Kevin Gil" class="input" />
                </label>`
              : ''
          }

          <label class="block">
            <span class="label mb-1.5 block">Usuario</span>
            <input id="auth-username" type="text" maxlength="60" autocomplete="username" required placeholder="ej. kevin" class="input" />
          </label>

          <label class="block">
            <span class="label mb-1.5 block">PIN o contraseña</span>
            <input id="auth-pin" type="password" maxlength="64" autocomplete="${
              tab === 'login' ? 'current-password' : 'new-password'
            }" required placeholder="Mínimo 4 caracteres" class="input" />
          </label>

          ${
            tab === 'register'
              ? `<div>
                  <span class="label mb-1.5 block">Color de perfil</span>
                  <div class="flex flex-wrap gap-2">
                    ${CURATED_COLORS.slice(0, 8)
                      .map(
                        (c) => `<button type="button" data-avatar-color="${c}" class="h-7 w-7 rounded-full border-2 transition ${
                          avatarColor === c
                            ? 'scale-110 border-slate-900 dark:border-white'
                            : 'border-transparent hover:scale-105'
                        }" style="background-color: ${c}" aria-label="Color ${c}"></button>`,
                      )
                      .join('')}
                  </div>
                </div>`
              : ''
          }

          <p id="auth-error" class="hidden rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"></p>

          <button type="submit" id="auth-submit" class="btn-primary w-full py-3">
            ${MaterialIcon(tab === 'login' ? 'login' : 'person_add', 'text-[18px]')}
            <span>${tab === 'login' ? 'Entrar a mi perfil' : 'Crear perfil y comenzar'}</span>
          </button>
        </form>

        <p class="mt-6 text-center text-[11px] text-slate-400">
          ${
            tab === 'register'
              ? 'Se crearán tus 13 categorías iniciales automáticamente.'
              : 'Tu sesión se protege con cookie segura HttpOnly.'
          }
        </p>
      </div>
    </div>`

    app.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        tab = btn.dataset.tab as 'login' | 'register'
        render()
      })
    })

    app.querySelectorAll<HTMLButtonElement>('[data-avatar-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        avatarColor = btn.dataset.avatarColor || CURATED_COLORS[0]
        app.querySelectorAll<HTMLButtonElement>('[data-avatar-color]').forEach((b) => {
          const active = b.dataset.avatarColor === avatarColor
          b.classList.toggle('scale-110', active)
          b.classList.toggle('border-slate-900', active)
          b.classList.toggle('dark:border-white', active)
          b.classList.toggle('border-transparent', !active)
        })
      })
    })

    const form = app.querySelector<HTMLFormElement>('#auth-form')!
    const errorEl = app.querySelector<HTMLElement>('#auth-error')!
    const submitBtn = app.querySelector<HTMLButtonElement>('#auth-submit')!

    form.addEventListener('submit', async (e) => {
      e.preventDefault()
      errorEl.classList.add('hidden')

      const username = (app.querySelector<HTMLInputElement>('#auth-username')?.value ?? '').trim()
      const pin = app.querySelector<HTMLInputElement>('#auth-pin')?.value ?? ''
      const nombre = (app.querySelector<HTMLInputElement>('#auth-nombre')?.value ?? '').trim()

      if (tab === 'register' && !nombre) {
        errorEl.textContent = 'Ingresa tu nombre visible.'
        errorEl.classList.remove('hidden')
        return
      }
      if (!username || !pin) {
        errorEl.textContent = 'Completa tu usuario y PIN/contraseña.'
        errorEl.classList.remove('hidden')
        return
      }

      const original = submitBtn.innerHTML
      submitBtn.disabled = true
      submitBtn.innerHTML = `${spinner()} ${tab === 'login' ? 'Validando…' : 'Creando perfil…'}`

      try {
        const response =
          tab === 'login'
            ? await api.auth.login({ username, pin })
            : await api.auth.register({ nombre, username, pin, avatar_color: avatarColor })

        setUsuario(response.usuario)
        showToast(
          tab === 'login'
            ? `Bienvenido, ${esc(response.usuario.nombre)}`
            : 'Perfil creado con tus 13 categorías iniciales',
        )
        navigate('dashboard', true)
      } catch (err) {
        errorEl.textContent = err instanceof Error ? err.message : 'No se pudo autenticar.'
        errorEl.classList.remove('hidden')
        submitBtn.disabled = false
        submitBtn.innerHTML = original
      }
    })
  }

  render()
}
