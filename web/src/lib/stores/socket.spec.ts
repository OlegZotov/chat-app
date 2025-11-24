import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';

const { loggerRef } = vi.hoisted(() => ({
	loggerRef: {
		current: {
			debug: vi.fn(),
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn()
		}
	}
}));

vi.mock('$lib/config', () => ({
	config: {
		apiBaseUrl: 'http://api.example',
		wsBaseUrl: 'ws://socket.example'
	}
}));

vi.mock('$lib/logger', () => ({
	createLogger: () => loggerRef.current
}));

type Handler = (payload: unknown) => void;

const SOCKET_EVENT_MESSAGE_NEW = 'message:new';

const createFakeSocket = () => {
	const handlers = new Map<string, Handler>();

	return {
		on: vi.fn((event: string, handler: Handler) => {
			handlers.set(event, handler);
		}),
		emit: vi.fn(),
		disconnect: vi.fn(),
		trigger(event: string, payload: unknown) {
			handlers.get(event)?.(payload);
		}
	};
};

let socketMock = createFakeSocket();

vi.mock('socket.io-client', () => ({
	io: vi.fn(() => socketMock)
}));

import { socketStore } from '$lib/stores/socket';

describe('socketStore', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		socketStore.disconnect();
		socketMock = createFakeSocket();
		loggerRef.current.debug.mockClear();
		loggerRef.current.info.mockClear();
		loggerRef.current.warn.mockClear();
		loggerRef.current.error.mockClear();
	});

	it('connect sets status to connecting then connected on event', () => {
		socketStore.connect('token-1');

		expect(get(socketStore).status).toBe('connecting');

		socketMock.trigger('connect', undefined);

		expect(get(socketStore).status).toBe('connected');
	});

	it('disconnect tears down socket and resets status', () => {
		socketStore.connect('token-1');
		socketMock.trigger('connect', undefined);

		socketStore.disconnect();

		expect(socketMock.disconnect).toHaveBeenCalled();
		expect(get(socketStore).status).toBe('disconnected');
		expect(get(socketStore).socket).toBeNull();
	});

	it('joinConversation resolves on successful ack', async () => {
		socketStore.connect('token-1');
		socketMock.emit.mockImplementation((event, payload, ack) => {
			expect(event).toBe('conversation:join');
			expect(payload).toEqual({ conversationId: 'c1' });
			ack?.({ success: true });
		});

		await expect(socketStore.joinConversation('c1')).resolves.toBeUndefined();
	});

	it('joinConversation rejects on error string ack', async () => {
		socketStore.connect('token-1');
		socketMock.emit.mockImplementation((event, _payload, ack) => {
			ack?.('room unavailable');
		});

		await expect(socketStore.joinConversation('c1')).rejects.toThrow('room unavailable');
	});

	it('emitSendMessage resolves with parsed message payload', async () => {
		socketStore.connect('token-1');
		socketMock.emit.mockImplementation((event, payload, ack) => {
			expect(event).toBe('message:send');
			expect(payload).toEqual({ conversationId: 'c1', content: 'hi' });
			ack?.({
				id: 'm1',
				conversationId: 'c1',
				senderId: 'u1',
				content: 'hi',
				createdAt: '2024-01-01T00:00:00.000Z',
				updatedAt: '2024-01-01T00:00:00.000Z'
			});
		});

		const message = await socketStore.emitSendMessage('c1', 'hi');

		expect(message.id).toBe('m1');
	});

	it('emitSendMessage rejects on invalid ack payload', async () => {
		socketStore.connect('token-1');
		socketMock.emit.mockImplementation((event, _payload, ack) => {
			ack?.({ bad: 'data' });
		});

		await expect(socketStore.emitSendMessage('c1', 'hi')).rejects.toThrow();
	});

	it('message:new handler logs error on invalid payload', () => {
		socketStore.connect('token-1');

		socketMock.trigger(SOCKET_EVENT_MESSAGE_NEW, { invalid: true });

		expect(loggerRef.current.error).toHaveBeenCalled();
	});
});
