import { get, writable } from 'svelte/store';
import {
	getMe,
	login as loginRequest,
	register as registerRequest,
	type RegisterPayload
} from '$lib/api/auth';
import { ApiError, setAccessToken as setApiAccessToken, type ApiErrorBody } from '$lib/api/client';
import type { AuthResponse, User } from '$lib/api/schemas';
import { socketStore } from '$lib/stores/socket';
import { chatStore } from '$lib/stores/chat';
import { createLogger, normalizeError } from '$lib/logger';

const logger = createLogger('authStore');

export interface AuthState {
	user: User | null;
	accessToken: string | null;
	isInitialized: boolean;
	isSubmitting: boolean;
	error: string | null;
}

const AUTH_TOKEN_STORAGE_KEY = 'chat_app_access_token';

const initialState: AuthState = {
	user: null,
	accessToken: null,
	isInitialized: false,
	isSubmitting: false,
	error: null
};

const DEFAULT_LOGIN_ERROR = 'Login failed. Please try again.';
const DEFAULT_REGISTER_ERROR = 'Registration failed. Please try again.';

function extractValidationMessage(body: ApiErrorBody): string | null {
	if (body && typeof body === 'object' && 'message' in body) {
		const message = (body as Record<string, unknown>).message;
		if (typeof message === 'string' && message.trim().length > 0) return message;
		if (Array.isArray(message) && message.length > 0) {
			const joined = message.filter((item): item is string => typeof item === 'string').join(' ');
			return joined.length > 0 ? joined : null;
		}
	}

	return null;
}

function getLoginErrorMessage(err: unknown): string {
	if (typeof ApiError === 'function' && err instanceof ApiError) {
		if (err.status === 401) {
			return 'Неверное имя пользователя или пароль';
		}
		if (err.status === 400) {
			const validationMessage = extractValidationMessage(err.body);
			return validationMessage ?? 'Проверьте корректность введённых данных';
		}
		if (err.status >= 500) {
			return 'Что-то пошло не так, попробуйте ещё раз позже';
		}
	}

	return normalizeError(err, DEFAULT_LOGIN_ERROR);
}

function getRegisterErrorMessage(err: unknown): string {
	if (typeof ApiError === 'function' && err instanceof ApiError) {
		if (err.status === 400) {
			const validationMessage = extractValidationMessage(err.body);
			return validationMessage ?? 'Проверьте корректность введённых данных';
		}
		if (err.status >= 500) {
			return 'Что-то пошло не так, попробуйте ещё раз позже';
		}
	}

	return normalizeError(err, DEFAULT_REGISTER_ERROR);
}

function createAuthStore() {
	const store = writable<AuthState>(initialState);
	const { subscribe, update, set } = store;
	setApiAccessToken(null);

	const setUser = (user: User | null): void => {
		update((state) => ({
			...state,
			user
		}));
	};

	const setAccessTokenState = (token: string | null): void => {
		update((state) => ({
			...state,
			accessToken: token
		}));
	};

	const markInitialized = (): void => {
		update((state) => ({
			...state,
			isInitialized: true
		}));
	};

	return {
		subscribe,
		async register(payload: RegisterPayload): Promise<AuthResponse> {
			update((state) => {
				state.isSubmitting = true;
				state.error = null;
				state.user = null;
				state.accessToken = null;
				return state;
			});

			try {
				const response = await registerRequest(payload);
				const { accessToken, user } = response;

				setUser(user);
				setAccessTokenState(accessToken);
				markInitialized();

				localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, accessToken);
				setApiAccessToken(accessToken);
				socketStore.connect(accessToken);

				update((state) => {
					state.isSubmitting = false;
					state.error = null;
					return state;
				});

				return response;
			} catch (err) {
				const message = getRegisterErrorMessage(err);
				update((state) => {
					state.isSubmitting = false;
					state.error = message;
					state.user = null;
					state.accessToken = null;
					return state;
				});
				throw err;
			}
		},
		async login(username: string, password: string): Promise<void> {
			update((state) => {
				state.isSubmitting = true;
				state.error = null;
				state.user = null;
				state.accessToken = null;
				return state;
			});

			try {
				const response = await loginRequest({ username, password });
				const { accessToken, user } = response;

				setUser(user);
				setAccessTokenState(accessToken);
				markInitialized();

				localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, accessToken);
				setApiAccessToken(accessToken);
				socketStore.connect(accessToken);

				update((state) => {
					state.isSubmitting = false;
					state.error = null;
					return state;
				});
			} catch (err) {
				const message = getLoginErrorMessage(err);
				update((state) => {
					state.isSubmitting = false;
					state.error = message;
					state.user = null;
					state.accessToken = null;
					return state;
				});
				throw err;
			}
		},
		logout(): void {
			set({
				user: null,
				accessToken: null,
				isInitialized: true,
				isSubmitting: false,
				error: null
			});
			localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
			setApiAccessToken(null);
			chatStore.clear();
			socketStore.disconnect();
		},
		async restore(): Promise<void> {
			const token = localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);

			if (!token) {
				set({
					user: null,
					accessToken: null,
					isInitialized: true,
					isSubmitting: false,
					error: null
				});
				setApiAccessToken(null);
				return;
			}

			setApiAccessToken(token);

			try {
				const user = await getMe();
				set({
					user,
					accessToken: token,
					isInitialized: true,
					isSubmitting: false,
					error: null
				});
				socketStore.connect(token);
			} catch {
				logger.warn('Restore failed, clearing token');
				set({
					user: null,
					accessToken: null,
					isInitialized: true,
					isSubmitting: false,
					error: null
				});
				localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
			} finally {
				setApiAccessToken(get(store).accessToken);
			}
		},
		clearError(): void {
			update((state) => ({
				...state,
				error: null
			}));
		}
	};
}

export const authStore = createAuthStore();
