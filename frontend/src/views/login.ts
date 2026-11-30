import Swal from 'sweetalert2'
import { MaterialIcon } from '../components/MaterialIcon'
import { navigate } from '../router'
import { api } from '../services/api'
import { setUsuario } from '../state'
import { spinner } from '../ui'
import { esc } from '../utils'
import { CURATED_COLORS, showToast } from '../utils/alerts'

async function openForgotModal(prefillEmail = ''): Promise<void> {
  const res = await Swal.fire<{ message: string }>({
    title: 'Recuperar acceso',
    width: 'min(26rem, calc(100vw - 1.5rem))',
    html: `<div class="space-y-3 text-left">
      <p class="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        Ingresa el correo electrónico de tu perfil. Te enviaremos un enlace seguro válido por 15 minutos para restablecer tu PIN o contraseña.
      </p>
      <label class="block">
        <span class="label mb-1 block">Correo electrónico</span>
        <input id="forgot-email" type="email" autocomplete="email" class="input text-base sm:text-sm" placeholder="tu@correo.com" value="${esc(
          prefillEmail,
        )}" />
      </label>
    </div>`,
    showCancelButton: true,
    confirmButtonText: 'Enviar enlace',
    cancelButtonText: 'Cancelar',
    reverseButtons: true,
    showLoaderOnConfirm: true,
    allowOutsideClick: () => !Swal.isLoading(),
    customClass: {
      popup: 'kf-swal-popup',
      title: 'kf-swal-title',
      htmlContainer: 'kf-swal-html',
      confirmButton: 'kf-swal-confirm',
      cancelButton: 'kf-swal-cancel',
    },
    preConfirm: async () => {
      const email = Swal.getPopup()?.querySelector<HTMLInputElement>('#forgot-email')?.value.trim() ?? ''
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        Swal.showValidationMessage('Ingresa un correo electrónico válido.')
        return false
      }
      try {
        return await api.auth.forgotPassword(email)
      } catch (err) {
        Swal.showValidationMessage(
          err instanceof Error ? err.message : 'No se pudo enviar el correo.',
        )
        return false
      }
    },
  })

  if (!res.isConfirmed || !res.value) return

  await Swal.fire({
    icon: 'success',
    title: '¡Solicitud enviada!',
    text: res.value.message,
    confirmButtonText: 'Entendido',
    customClass: {
      popup: 'kf-swal-popup',
      title: 'kf-swal-title',
      htmlContainer: 'kf-swal-html',
      confirmButton: 'kf-swal-confirm',
    },
  })
}

export function renderLogin(app: HTMLElement): void {
  let tab: 'login' | 'register' = 'login'
  let avatarColor: string = CURATED_COLORS[0]
  let showPin = false

  const render = (): void => {
    app.innerHTML = `<div class="relative flex min-h-[100dvh] w-full flex-col items-center justify-center overflow-x-hidden bg-gradient-to-br from-slate-100 via-slate-50 to-teal-50/40 px-4 py-6 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900">
      <div class="w-full max-w-[400px] space-y-5">
        <div class="flex items-center justify-between px-1">
          <div class="flex items-center gap-2.5">
            <img src="/finanzas/favicon.svg" alt="KevFinanzas" class="h-9 w-9 rounded-xl shadow-sm" />
            <div>
              <p class="text-base font-semibold tracking-tight leading-none">KevFinanzas</p>
              <p class="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Finanzas personales</p>
            </div>
          </div>
          <span class="rounded-full border border-slate-200/80 bg-white/70 px-2.5 py-1 text-[11px] font-medium text-slate-600 backdrop-blur dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
            Privado
          </span>
        </div>

        <div class="liquid-glass rounded-3xl p-5 sm:p-6">
          <div class="grid grid-cols-2 gap-1 rounded-2xl bg-slate-200/60 p-1 dark:bg-slate-800/70">
            <button
              type="button"
              data-tab="login"
              class="rounded-xl py-2 text-xs font-semibold transition sm:text-sm ${
                tab === 'login'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }"
            >Iniciar sesión</button>
            <button
              type="button"
              data-tab="register"
              class="rounded-xl py-2 text-xs font-semibold transition sm:text-sm ${
                tab === 'register'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }"
            >Crear perfil</button>
          </div>

          <form id="auth-form" novalidate class="mt-5 space-y-3.5">
            ${
              tab === 'register'
                ? `<label class="block">
                    <span class="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Nombre</span>
                    <input id="auth-nombre" type="text" maxlength="100" required placeholder="Ej. Kevin Gil" class="input text-base sm:text-sm" />
                  </label>
                  <label class="block">
                    <span class="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Correo electrónico</span>
                    <input id="auth-email" type="email" maxlength="120" autocomplete="email" autocapitalize="none" required placeholder="tu@correo.com" class="input text-base sm:text-sm" />
                  </label>`
                : ''
            }

            <label class="block">
              <span class="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">${
                tab === 'login' ? 'Usuario o correo' : 'Usuario'
              }</span>
              <input id="auth-username" type="text" maxlength="60" autocomplete="username" autocapitalize="none" required placeholder="${
                tab === 'login' ? 'ej. kevin o tu@correo.com' : 'ej. kevin'
              }" class="input text-base sm:text-sm" />
            </label>

            <div>
              <label for="auth-pin" class="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">PIN o contraseña</label>
              <div class="relative">
                <input
                  id="auth-pin"
                  type="${showPin ? 'text' : 'password'}"
                  maxlength="64"
                  autocomplete="${tab === 'login' ? 'current-password' : 'new-password'}"
                  required
                  placeholder="Mínimo 4 caracteres"
                  class="input pr-11 text-base sm:text-sm"
                />
                <button
                  type="button"
                  id="toggle-pin"
                  class="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label="Mostrar u ocultar PIN"
                >${MaterialIcon(showPin ? 'visibility_off' : 'visibility', 'text-[18px]')}</button>
              </div>
            </div>

            ${
              tab === 'register'
                ? `<div>
                    <span class="mb-2 block text-xs font-medium text-slate-700 dark:text-slate-300">Color de perfil</span>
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

            <p id="auth-error" class="hidden rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"></p>

            <button type="submit" id="auth-submit" class="btn-primary w-full py-3 text-sm">
              <span>${tab === 'login' ? 'Entrar a mi perfil' : 'Crear perfil'}</span>
              ${MaterialIcon('arrow_forward', 'text-[18px]')}
            </button>

            ${
              tab === 'login'
                ? `<button type="button" id="forgot-btn" class="btn-ghost w-full py-2.5 text-xs">
                    ${MaterialIcon('key', 'text-[16px]')}
                    <span>¿Olvidaste tu PIN o contraseña?</span>
                  </button>`
                : ''
            }
          </form>
        </div>

        <p class="text-center text-[11px] text-slate-400">
          ${
            tab === 'register'
              ? 'Tu correo te permite recuperar tu acceso en cualquier momento.'
              : 'Sesión protegida con cookie HttpOnly · kevscl.com/finanzas'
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

    app.querySelector('#forgot-btn')?.addEventListener('click', () => {
      const prefill = app.querySelector<HTMLInputElement>('#auth-username')?.value.trim() ?? ''
      void openForgotModal(prefill)
    })

    app.querySelector('#toggle-pin')?.addEventListener('click', () => {
      showPin = !showPin
      const pinInput = app.querySelector<HTMLInputElement>('#auth-pin')
      const iconBtn = app.querySelector<HTMLElement>('#toggle-pin')
      if (pinInput) pinInput.type = showPin ? 'text' : 'password'
      if (iconBtn) iconBtn.innerHTML = MaterialIcon(showPin ? 'visibility_off' : 'visibility', 'text-[18px]')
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
      const email = (app.querySelector<HTMLInputElement>('#auth-email')?.value ?? '').trim()
      const pin = app.querySelector<HTMLInputElement>('#auth-pin')?.value ?? ''
      const nombre = (app.querySelector<HTMLInputElement>('#auth-nombre')?.value ?? '').trim()

      if (tab === 'register' && (!nombre || !email)) {
        errorEl.textContent = 'Ingresa tu nombre y correo electrónico.'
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
      submitBtn.innerHTML = `${spinner()} ${tab === 'login' ? 'Entrando…' : 'Creando perfil…'}`

      try {
        const response =
          tab === 'login'
            ? await api.auth.login({ username, pin })
            : await api.auth.register({ nombre, email, username, pin, avatar_color: avatarColor })

        setUsuario(response.usuario)
        showToast(
          tab === 'login'
            ? `Hola, ${esc(response.usuario.nombre)}`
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

export function renderResetPassword(app: HTMLElement): void {
  const token = new URLSearchParams(window.location.search).get('token')?.trim() ?? ''

  app.innerHTML = `<div class="flex min-h-[100dvh] w-full items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-teal-50/40 px-4 py-6 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900">
    <div class="liquid-glass w-full max-w-[400px] rounded-3xl p-6">
      <div class="flex items-center gap-2.5">
        <img src="/finanzas/favicon.svg" alt="KevFinanzas" class="h-8 w-8 rounded-xl" />
        <div>
          <h1 class="text-base font-semibold tracking-tight">Restablecer acceso</h1>
          <p class="text-[11px] text-slate-500 dark:text-slate-400">Crea un nuevo PIN o contraseña</p>
        </div>
      </div>

      ${
        !token
          ? `<p class="mt-5 rounded-xl bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              Enlace inválido o incompleto. Solicita uno nuevo desde el inicio de sesión.
            </p>
            <button type="button" id="rp-back" class="btn-primary mt-4 w-full">Ir a iniciar sesión</button>`
          : `<form id="rp-form" novalidate class="mt-5 space-y-4">
              <label class="block">
                <span class="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Nuevo PIN o contraseña</span>
                <input id="rp-pin" type="password" minlength="4" maxlength="64" required class="input text-base sm:text-sm" placeholder="Mínimo 4 caracteres" />
              </label>
              <label class="block">
                <span class="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Confirmar PIN o contraseña</span>
                <input id="rp-pin2" type="password" minlength="4" maxlength="64" required class="input text-base sm:text-sm" placeholder="Repite tu nueva clave" />
              </label>
              <label class="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40">
                <input id="rp-close-sessions" type="checkbox" checked class="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[var(--accent-color)]" />
                <span>
                  <strong class="block font-medium text-slate-800 dark:text-slate-200">Cerrar las demás sesiones</strong>
                  <span class="text-[11px] text-slate-500 dark:text-slate-400">Desmarca si quieres mantener iniciada la sesión en tus otros dispositivos.</span>
                </span>
              </label>
              <p id="rp-error" class="hidden rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"></p>
              <button type="submit" id="rp-submit" class="btn-primary w-full py-3">Guardar nueva clave</button>
              <button type="button" id="rp-back" class="btn-ghost w-full">Volver</button>
            </form>`
      }
    </div>
  </div>`

  app.querySelector('#rp-back')?.addEventListener('click', () => navigate('login', true))

  const form = app.querySelector<HTMLFormElement>('#rp-form')
  if (!form) return

  const errorEl = app.querySelector<HTMLElement>('#rp-error')!
  const submitBtn = app.querySelector<HTMLButtonElement>('#rp-submit')!

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    errorEl.classList.add('hidden')
    const p1 = app.querySelector<HTMLInputElement>('#rp-pin')!.value
    const p2 = app.querySelector<HTMLInputElement>('#rp-pin2')!.value

    if (p1.length < 4) {
      errorEl.textContent = 'Debe tener al menos 4 caracteres.'
      errorEl.classList.remove('hidden')
      return
    }
    if (p1 !== p2) {
      errorEl.textContent = 'Las contraseñas no coinciden.'
      errorEl.classList.remove('hidden')
      return
    }

    const orig = submitBtn.innerHTML
    submitBtn.disabled = true
    submitBtn.innerHTML = `${spinner()} Guardando…`

    const cerrarSesiones = app.querySelector<HTMLInputElement>('#rp-close-sessions')?.checked ?? true

    try {
      const res = await api.auth.resetPassword(token, p1, cerrarSesiones)
      showToast(res.message)
      navigate('login', true)
    } catch (err) {
      errorEl.textContent = err instanceof Error ? err.message : 'No se pudo restablecer el acceso.'
      errorEl.classList.remove('hidden')
      submitBtn.disabled = false
      submitBtn.innerHTML = orig
    }
  })
}
