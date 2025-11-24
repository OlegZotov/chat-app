import { describe, it, expect, beforeEach, vi } from 'vitest';
import { get } from 'svelte/store';

vi.mock('$lib/logger', () => {
	const silentLogger = {
		debug: vi.fn(),
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn()
	};

	return {
		createLogger: () => silentLogger,
		normalizeError: (err: unknown, fallback = 'Something went wrong') =>
			err instanceof Error && err.message ? err.message : fallback
	};
});

vi.mock('$lib/api/auth', () => ({
	login: vi.fn(),
	register: vi.fn(),
	getMe: vi.fn()
}));

vi.mock('$lib/stores/socket', () => ({
	socketStore: {
		connect: vi.fn(),
		disconnect: vi.fn(),
		onMessage: vi.fn().mockReturnValue(() => {}),
		emitSendMessage: vi.fn(),
		joinConversation: vi.fn()
	}
}));

vi.mock('$lib/api/client', () => ({
	setAccessToken: vi.fn(),
	ApiError: class ApiError extends Error {
		status?: number;
		body?: unknown;

		constructor(status?: number, body?: unknown) {
			super('api error');
			this.status = status;
			this.body = body;
		}
	}
}));

vi.mock('$lib/stores/chat', () => ({
	chatStore: {
		clear: vi.fn()
	}
}));

import { authStore } from '$lib/stores/auth';
import { getMe, login, register } from '$lib/api/auth';
import { socketStore } from '$lib/stores/socket';
import { setAccessToken } from '$lib/api/client';
import { chatStore } from '$lib/stores/chat';

const loginMock = vi.mocked(login);
const registerMock = vi.mocked(register);
const getMeMock = vi.mocked(getMe);
const socketConnectMock = vi.mocked(socketStore.connect);
const socketDisconnectMock = vi.mocked(socketStore.disconnect);
const setAccessTokenMock = vi.mocked(setAccessToken);
const chatClearMock = vi.mocked(chatStore.clear);

const ACCESS_TOKEN_KEY = 'chat_app_access_token';

const fakeUser = {
	id: 'u1',
	username: 'test',
	displayName: 'Test User',
	email: 'test@example.com',
	createdAt: '2024-01-01T00:00:00.000Z',
	updatedAt: '2024-01-01T00:00:00.000Z'
};

describe('authStore', () => {
	beforeEach(() => {
		localStorage.clear();
		vi.clearAllMocks();
		authStore.logout();
	});

	it('login: saves user/token and connects socket', async () => {
		loginMock.mockResolvedValueOnce({
			accessToken: 'token-123',
			user: fakeUser
		});

		await authStore.login('test', 'secret');

		const state = get(authStore);

		expect(loginMock).toHaveBeenCalledWith({
			username: 'test',
			password: 'secret'
		});
		expect(state.user).toEqual(fakeUser);
		expect(state.accessToken).toBe('token-123');
		expect(state.isInitialized).toBe(true);
		expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe('token-123');
		expect(socketConnectMock).toHaveBeenCalledWith('token-123');
	});

	it('login: on error stores message and does not connect socket', async () => {
		loginMock.mockRejectedValueOnce(new Error('invalid credentials'));

		await expect(authStore.login('test', 'bad')).rejects.toThrow('invalid credentials');

		const state = get(authStore);

		expect(state.user).toBeNull();
		expect(state.accessToken).toBeNull();
		expect(state.isInitialized).toBe(true);
		expect(state.isSubmitting).toBe(false);
		expect(state.error).toBe('invalid credentials');
		expect(socketConnectMock).not.toHaveBeenCalled();
	});

	it('register: saves user/token and connects socket', async () => {
		registerMock.mockResolvedValueOnce({
			accessToken: 'token-reg',
			user: fakeUser
		});

		const payload = {
			email: 'a@b.c',
			username: 'test',
			displayName: 'Test User',
			password: 'pwd'
		};

		const result = await authStore.register(payload);

		const state = get(authStore);

		expect(registerMock).toHaveBeenCalledWith(payload);
		expect(state.user).toEqual(fakeUser);
		expect(state.accessToken).toBe('token-reg');
		expect(state.isInitialized).toBe(true);
		expect(state.isSubmitting).toBe(false);
		expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe('token-reg');
		expect(setAccessTokenMock).toHaveBeenLastCalledWith('token-reg');
		expect(socketConnectMock).toHaveBeenCalledWith('token-reg');
		expect(result.accessToken).toBe('token-reg');
	});

	it('register: on error resets state and surfaces error', async () => {
		registerMock.mockRejectedValueOnce(new Error('Registration failed. Please try again.'));

		const payload = {
			email: 'a@b.c',
			username: 'test',
			displayName: 'Test User',
			password: 'pwd'
		};

		await expect(authStore.register(payload)).rejects.toThrow();

		const state = get(authStore);

		expect(state.user).toBeNull();
		expect(state.accessToken).toBeNull();
		expect(state.isSubmitting).toBe(false);
		expect(state.error).toBe('Registration failed. Please try again.');
		expect(socketConnectMock).not.toHaveBeenCalled();
		expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
	});

	it('logout: clears state and disconnects socket', async () => {
		loginMock.mockResolvedValueOnce({
			accessToken: 'token-123',
			user: fakeUser
		});

		await authStore.login('test', 'secret');
		authStore.logout();

		const state = get(authStore);

		expect(state.user).toBeNull();
		expect(state.accessToken).toBeNull();
		expect(state.isInitialized).toBe(true);
		expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
		expect(socketDisconnectMock).toHaveBeenCalled();
		expect(chatClearMock).toHaveBeenCalled();
		expect(setAccessTokenMock).toHaveBeenLastCalledWith(null);
	});

	it('restore: with token loads user and connects socket', async () => {
		localStorage.setItem(ACCESS_TOKEN_KEY, 'token-xyz');
		getMeMock.mockResolvedValueOnce(fakeUser);

		await authStore.restore();

		const state = get(authStore);

		expect(getMeMock).toHaveBeenCalled();
		expect(state.user).toEqual(fakeUser);
		expect(state.accessToken).toBe('token-xyz');
		expect(state.isInitialized).toBe(true);
		expect(socketConnectMock).toHaveBeenCalledWith('token-xyz');
	});

	it('restore: with invalid token clears storage and access token', async () => {
		localStorage.setItem(ACCESS_TOKEN_KEY, 'token-bad');
		getMeMock.mockRejectedValueOnce(new Error('unauthorized'));

		await authStore.restore();

		const state = get(authStore);

		expect(state.user).toBeNull();
		expect(state.accessToken).toBeNull();
		expect(state.isInitialized).toBe(true);
		expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
		expect(setAccessTokenMock).toHaveBeenCalledWith('token-bad');
		expect(setAccessTokenMock).toHaveBeenLastCalledWith(null);
		expect(socketConnectMock).not.toHaveBeenCalled();
		expect(getMeMock).toHaveBeenCalled();
	});

	it('restore: with no token clears state and skips socket', async () => {
		await authStore.restore();

		const state = get(authStore);

		expect(getMeMock).not.toHaveBeenCalled();
		expect(state.user).toBeNull();
		expect(state.accessToken).toBeNull();
		expect(state.isInitialized).toBe(true);
		expect(socketConnectMock).not.toHaveBeenCalled();
	});

	it('restore: on error clears token and skips socket', async () => {
		localStorage.setItem(ACCESS_TOKEN_KEY, 'token-error');
		getMeMock.mockRejectedValueOnce(new Error('unauthorized'));

		await authStore.restore();

		const state = get(authStore);

		expect(state.user).toBeNull();
		expect(state.accessToken).toBeNull();
		expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
		expect(socketConnectMock).not.toHaveBeenCalled();
		expect(getMeMock).toHaveBeenCalled();
	});
});
