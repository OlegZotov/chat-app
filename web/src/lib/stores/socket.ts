import { config } from '$lib/config';
import { MessageSchema, SuccessResponseSchema, type Message } from '$lib/api/schemas';
import { createLogger } from '$lib/logger';
import { io, type Socket } from 'socket.io-client';
import { get, writable } from 'svelte/store';

const SOCKET_EVENT_CONVERSATION_JOIN = 'conversation:join';
const SOCKET_EVENT_MESSAGE_SEND = 'message:send';
const SOCKET_EVENT_MESSAGE_NEW = 'message:new';

type SocketStatus = 'disconnected' | 'connecting' | 'connected';

interface SocketState {
	socket: Socket | null;
	status: SocketStatus;
}

type MessageListener = (message: Message) => void;

function createSocketStore() {
	const logger = createLogger('socketStore');
	const store = writable<SocketState>({ socket: null, status: 'disconnected' });
	const { subscribe, update } = store;

	let messageListener: MessageListener | null = null;

	function onMessage(listener: MessageListener): () => void {
		messageListener = listener;
		return () => {
			if (messageListener === listener) {
				messageListener = null;
			}
		};
	}

	function connect(token: string): void {
		const { socket, status } = get(store);
		if (socket && status === 'connected') {
			return;
		}

		const newSocket = io(config.wsBaseUrl, {
			auth: { token }
		});

		update(() => ({
			socket: newSocket,
			status: 'connecting'
		}));

		newSocket.on('connect', () => {
			update((state) => ({ ...state, status: 'connected' }));
		});

		newSocket.on('disconnect', () => {
			update(() => ({ socket: null, status: 'disconnected' }));
			logger.warn('Socket disconnected');
		});

		newSocket.on(SOCKET_EVENT_MESSAGE_NEW, (raw: unknown) => {
			try {
				const message = MessageSchema.parse(raw);
				messageListener?.(message);
			} catch (error) {
				logger.error('Invalid message payload via socket', error);
			}
		});
	}

	function disconnect(): void {
		const { socket } = get(store);
		if (socket) {
			socket.disconnect();
		}
		update(() => ({ socket: null, status: 'disconnected' }));
	}

	async function joinConversation(conversationId: string): Promise<void> {
		const { socket } = get(store);
		if (!socket) {
			throw new Error('Socket is not connected');
		}

		return new Promise<void>((resolve, reject) => {
			socket.emit(SOCKET_EVENT_CONVERSATION_JOIN, { conversationId }, (raw: unknown) => {
				if (typeof raw === 'string') {
					logger.warn('Join conversation failed with error string', { conversationId, error: raw });
					reject(new Error(raw));
					return;
				}
				try {
					const res = SuccessResponseSchema.parse(raw);
					if (res.success) {
						resolve();
					} else {
						logger.warn('Join conversation unsuccessful', { conversationId });
						reject(new Error('Failed to join conversation'));
					}
				} catch (error) {
					logger.error('Join conversation parse error', error);
					reject(error instanceof Error ? error : new Error('Invalid join response'));
				}
			});
		});
	}

	async function emitSendMessage(conversationId: string, content: string): Promise<Message> {
		const { socket } = get(store);
		if (!socket) {
			throw new Error('Socket is not connected');
		}

		return new Promise<Message>((resolve, reject) => {
			socket.emit(SOCKET_EVENT_MESSAGE_SEND, { conversationId, content }, (raw: unknown) => {
				try {
					const message = MessageSchema.parse(raw);
					resolve(message);
				} catch (error) {
					logger.error('Invalid message:send ack payload', error);
					reject(error instanceof Error ? error : new Error('Invalid message:send ack payload'));
				}
			});
		});
	}

	return {
		subscribe,
		connect,
		disconnect,
		onMessage,
		joinConversation,
		emitSendMessage
	};
}

export const socketStore = createSocketStore();
