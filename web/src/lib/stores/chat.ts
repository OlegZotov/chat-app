import { get, writable } from 'svelte/store';
import { createConversation, getConversation, getConversations } from '$lib/api/conversations';
import type { Conversation, Message, MessagesPage } from '$lib/api/schemas';
import { getMessages } from '$lib/api/messages';
import { socketStore } from '$lib/stores/socket';
import { createLogger, normalizeError } from '$lib/logger';

interface ChatState {
	conversations: Conversation[];
	messagesByConversationId: Record<string, Message[]>;
	isLoadingConversations: boolean;
	isLoadingMessagesByConversationId: Record<string, boolean>;
	messagesCursorByConversationId: Record<string, string | null>;
	hasMoreMessagesByConversationId: Record<string, boolean>;
	conversationsError: string | null;
	messagesErrorByConversationId: Record<string, string | null>;
}

function createInitialState(): ChatState {
	return {
		conversations: [],
		messagesByConversationId: {},
		isLoadingConversations: false,
		isLoadingMessagesByConversationId: {},
		messagesCursorByConversationId: {},
		hasMoreMessagesByConversationId: {},
		conversationsError: null,
		messagesErrorByConversationId: {}
	};
}

function createChatStore() {
	const logger = createLogger('chatStore');
	const store = writable<ChatState>(createInitialState());
	const { subscribe, update, set } = store;

	function sortConversationsByActivity(conversations: Conversation[]): Conversation[] {
		return [...conversations].sort((a, b) => {
			const aTime = a.lastMessageAt ?? a.updatedAt ?? a.createdAt;
			const bTime = b.lastMessageAt ?? b.updatedAt ?? b.createdAt;
			return (bTime ?? '').localeCompare(aTime ?? '');
		});
	}

	const setMessages = (conversationId: string, messages: Message[]): void => {
		update((state) => ({
			...state,
			messagesByConversationId: {
				...state.messagesByConversationId,
				[conversationId]: messages
			}
		}));
	};

	const applyIncomingMessage = async (message: Message): Promise<void> => {
		let alreadyExists = false;
		update((state) => {
			const messages = state.messagesByConversationId[message.conversationId] ?? [];
			if (messages.some((m) => m.id === message.id)) {
				alreadyExists = true;
				return state;
			}

			state.messagesByConversationId = {
				...state.messagesByConversationId,
				[message.conversationId]: [...messages, message]
			};

			const conversationIndex = state.conversations.findIndex(
				(conversation) => conversation.id === message.conversationId
			);

			if (conversationIndex >= 0) {
				const conversation = state.conversations[conversationIndex];
				state.conversations[conversationIndex] = {
					...conversation,
					updatedAt: message.updatedAt,
					lastMessageAt: message.createdAt
				};
				state.conversations = sortConversationsByActivity(state.conversations);
			}

			return state;
		});

		if (alreadyExists) {
			return;
		}
	};

	socketStore.onMessage((message) => {
		void applyIncomingMessage(message);
	});

	const loadConversations = async (): Promise<void> => {
		update((state) => {
			state.isLoadingConversations = true;
			state.conversationsError = null;
			return state;
		});
		try {
			const conversations = await getConversations();

			update((state) => {
				state.conversations = sortConversationsByActivity(conversations);
				state.conversationsError = null;
				return state;
			});
		} catch (error) {
			const message = normalizeError(error, 'Failed to load conversations');
			update((state) => {
				state.conversationsError = message;
				return state;
			});
			logger.error('Failed to load conversations', error);
		} finally {
			update((state) => {
				state.isLoadingConversations = false;
				return state;
			});
		}
	};

	const loadMessages = async (conversationId: string): Promise<void> => {
		update((state) => {
			state.isLoadingMessagesByConversationId[conversationId] = true;
			state.messagesErrorByConversationId[conversationId] = null;
			return state;
		});
		try {
			const page: MessagesPage = await getMessages({ conversationId, limit: 50 });
			setMessages(conversationId, page.items);
			update((state) => {
				state.messagesCursorByConversationId = {
					...state.messagesCursorByConversationId,
					[conversationId]: page.nextCursor ?? null
				};
				state.hasMoreMessagesByConversationId = {
					...state.hasMoreMessagesByConversationId,
					[conversationId]: page.hasMore
				};
				state.messagesErrorByConversationId[conversationId] = null;
				return state;
			});
		} catch (error) {
			const message = normalizeError(error, 'Failed to load messages');
			update((state) => {
				state.messagesErrorByConversationId[conversationId] = message;
				return state;
			});
			logger.error('Failed to load messages', { conversationId, error });
		} finally {
			update((state) => {
				state.isLoadingMessagesByConversationId[conversationId] = false;
				return state;
			});
		}
	};

	const loadMoreMessages = async (conversationId: string): Promise<void> => {
		const stateSnapshot = get(store);
		const cursor = stateSnapshot.messagesCursorByConversationId[conversationId] ?? null;
		const hasMore = stateSnapshot.hasMoreMessagesByConversationId[conversationId] ?? false;

		if (!hasMore || !cursor) {
			return;
		}

		update((state) => {
			state.isLoadingMessagesByConversationId[conversationId] = true;
			state.messagesErrorByConversationId[conversationId] = null;
			return state;
		});

		try {
			const page = await getMessages({
				conversationId,
				limit: 50,
				cursor
			});

			update((state) => {
				const existing = state.messagesByConversationId[conversationId] ?? [];
				const existingIds = new Set(existing.map((m) => m.id));
				const newItems = page.items.filter((m) => !existingIds.has(m.id));

				state.messagesByConversationId[conversationId] = [...newItems, ...existing];

				state.messagesCursorByConversationId[conversationId] = page.nextCursor ?? null;
				state.hasMoreMessagesByConversationId[conversationId] = page.hasMore;

				state.messagesErrorByConversationId[conversationId] = null;
				return state;
			});
		} catch (error) {
			update((state) => {
				state.messagesErrorByConversationId[conversationId] = normalizeError(
					error,
					'Failed to load messages'
				);
				return state;
			});
		} finally {
			update((state) => {
				state.isLoadingMessagesByConversationId[conversationId] = false;
				return state;
			});
		}
	};

	const loadConversation = async (conversationId: string): Promise<Conversation | undefined> => {
		let existing: Conversation | undefined;
		update((state) => {
			existing = state.conversations.find((c) => c.id === conversationId);
			state.conversationsError = null;
			return state;
		});
		if (existing) {
			return existing;
		}

		try {
			const conversation = await getConversation(conversationId);
			update((state) => {
				const idx = state.conversations.findIndex((c) => c.id === conversation.id);
				if (idx >= 0) {
					state.conversations[idx] = conversation;
				} else {
					state.conversations = sortConversationsByActivity([...state.conversations, conversation]);
				}
				state.conversationsError = null;
				return state;
			});
			return conversation;
		} catch (error) {
			update((state) => {
				state.conversationsError = normalizeError(error, 'Failed to load conversation');
				return state;
			});
			return undefined;
		}
	};

	const sendMessage = async (conversationId: string, content: string): Promise<void> => {
		const text = content.trim();
		if (!text) return;

		try {
			const message = await socketStore.emitSendMessage(conversationId, text);
			await applyIncomingMessage(message);
		} catch (error) {
			logger.error('Socket send failed', { conversationId, error });
			throw error;
		}
	};

	const createConversationWith = async (participantId: string): Promise<Conversation> => {
		const conversation = await createConversation(participantId);

		update((state) => {
			const existingIndex = state.conversations.findIndex((c) => c.id === conversation.id);
			if (existingIndex >= 0) {
				state.conversations[existingIndex] = conversation;
				state.conversations = sortConversationsByActivity(state.conversations);
				return state;
			}
			state.conversations = sortConversationsByActivity([...state.conversations, conversation]);
			return state;
		});

		return conversation;
	};

	const clear = (): void => {
		set(createInitialState());
	};

	const getConversationMapForUser = (userId: string | null): Record<string, string> => {
		if (!userId) return {};

		const state = get(store);
		const map: Record<string, string> = {};

		for (const conversation of state.conversations) {
			const otherParticipant = conversation.participants.find(
				(participant) => participant.id !== userId
			);
			if (otherParticipant) {
				map[otherParticipant.id] = conversation.id;
			}
		}

		return map;
	};

	return {
		subscribe,
		loadConversations,
		loadMessages,
		loadMoreMessages,
		loadConversation,
		sendMessage,
		createConversationWith,
		clear,
		getConversationMapForUser
	};
}

export const chatStore = createChatStore();
