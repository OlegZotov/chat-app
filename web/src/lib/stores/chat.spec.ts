import { describe, it, expect, beforeEach, vi } from 'vitest';
import { get } from 'svelte/store';

const { messageHandlerRef } = vi.hoisted(() => ({
	messageHandlerRef: { current: null as ((message: unknown) => void) | null }
}));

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

vi.mock('$lib/api/messages', () => ({
	getMessages: vi.fn()
}));

vi.mock('$lib/api/conversations', () => ({
	getConversation: vi.fn(),
	createConversation: vi.fn(),
	getConversations: vi.fn()
}));

vi.mock('$lib/stores/socket', () => {
	return {
		socketStore: {
			emitSendMessage: vi.fn(),
			onMessage: vi.fn((handler) => {
				messageHandlerRef.current = handler;
				return vi.fn();
			}),
			connect: vi.fn(),
			disconnect: vi.fn(),
			joinConversation: vi.fn()
		}
	};
});

import { chatStore } from '$lib/stores/chat';
import { getMessages } from '$lib/api/messages';
import { getConversations, getConversation, createConversation } from '$lib/api/conversations';
import { socketStore } from '$lib/stores/socket';

const getMessagesMock = vi.mocked(getMessages);
const getConversationsMock = vi.mocked(getConversations);
const getConversationMock = vi.mocked(getConversation);
const createConversationMock = vi.mocked(createConversation);
const emitSendMessageMock = vi.mocked(socketStore.emitSendMessage);

describe('chatStore', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		chatStore.clear();
	});

	it('loadMessages: loads first page and stores cursor/hasMore', async () => {
		const conversationId = 'c1';

		const messagesPage = {
			items: [
				{
					id: 'm1',
					conversationId,
					senderId: 'u1',
					content: 'hello',
					createdAt: '2024-01-01T10:00:00.000Z',
					updatedAt: '2024-01-01T10:00:00.000Z'
				},
				{
					id: 'm2',
					conversationId,
					senderId: 'u2',
					content: 'hi',
					createdAt: '2024-01-01T10:01:00.000Z',
					updatedAt: '2024-01-01T10:01:00.000Z'
				}
			],
			nextCursor: 'cursor-2',
			hasMore: true
		};

		getMessagesMock.mockResolvedValueOnce(messagesPage);

		await chatStore.loadMessages(conversationId);

		const state = get(chatStore);

		expect(getMessagesMock).toHaveBeenCalledWith({
			conversationId,
			limit: 50
		});
		expect(state.messagesByConversationId[conversationId]).toHaveLength(2);
		expect(state.messagesCursorByConversationId[conversationId]).toBe('cursor-2');
		expect(state.hasMoreMessagesByConversationId[conversationId]).toBe(true);
		expect(state.isLoadingMessagesByConversationId[conversationId]).toBe(false);
		expect(state.messagesErrorByConversationId[conversationId]).toBeNull();
	});

	it('loadMessages: on error sets messagesError and clears loading flag', async () => {
		const conversationId = 'c1';
		getMessagesMock.mockRejectedValueOnce(new Error('network fail'));

		await chatStore.loadMessages(conversationId);

		const state = get(chatStore);
		expect(state.messagesErrorByConversationId[conversationId]).toBe('network fail');
		expect(state.isLoadingMessagesByConversationId[conversationId]).toBe(false);
		expect(state.messagesByConversationId[conversationId]).toBeUndefined();
	});

	it('loadMoreMessages: prepends older messages without duplicates', async () => {
		const conversationId = 'c1';

		getMessagesMock.mockResolvedValueOnce({
			items: [
				{
					id: 'm2',
					conversationId,
					senderId: 'u2',
					content: 'hi',
					createdAt: '2024-01-01T10:01:00.000Z',
					updatedAt: '2024-01-01T10:01:00.000Z'
				}
			],
			nextCursor: 'cursor-1',
			hasMore: true
		});

		await chatStore.loadMessages(conversationId);

		getMessagesMock.mockResolvedValueOnce({
			items: [
				{
					id: 'm1',
					conversationId,
					senderId: 'u1',
					content: 'hello',
					createdAt: '2024-01-01T10:00:00.000Z',
					updatedAt: '2024-01-01T10:00:00.000Z'
				}
			],
			nextCursor: undefined,
			hasMore: false
		});

		await chatStore.loadMoreMessages(conversationId);

		const state = get(chatStore);
		const messages = state.messagesByConversationId[conversationId];

		expect(getMessagesMock).toHaveBeenLastCalledWith({
			conversationId,
			limit: 50,
			cursor: 'cursor-1'
		});
		expect(messages.map((m) => m.id)).toEqual(['m1', 'm2']);
		expect(state.messagesCursorByConversationId[conversationId]).toBeNull();
		expect(state.hasMoreMessagesByConversationId[conversationId]).toBe(false);
	});

	it('loadMoreMessages: skips when no cursor or hasMore is false', async () => {
		const conversationId = 'c1';

		getMessagesMock.mockResolvedValueOnce({
			items: [
				{
					id: 'm1',
					conversationId,
					senderId: 'u1',
					content: 'hello',
					createdAt: '2024-01-01T10:00:00.000Z',
					updatedAt: '2024-01-01T10:00:00.000Z'
				}
			],
			nextCursor: undefined,
			hasMore: false
		});

		await chatStore.loadMessages(conversationId);

		await chatStore.loadMoreMessages(conversationId);

		expect(getMessagesMock).toHaveBeenCalledTimes(1);
	});

	it('loadMoreMessages: on error sets messagesError and clears loading flag', async () => {
		const conversationId = 'c1';

		getMessagesMock.mockResolvedValueOnce({
			items: [],
			nextCursor: 'c2',
			hasMore: true
		});
		await chatStore.loadMessages(conversationId);

		getMessagesMock.mockRejectedValueOnce(new Error('pagination failed'));

		await chatStore.loadMoreMessages(conversationId);

		const state = get(chatStore);
		expect(state.messagesErrorByConversationId[conversationId]).toBe('pagination failed');
		expect(state.isLoadingMessagesByConversationId[conversationId]).toBe(false);
	});

	it('loadConversations: loads and sorts by activity, clears error', async () => {
		getConversationsMock.mockResolvedValueOnce([
			{
				id: 'c-old',
				participants: [],
				createdAt: '2024-01-01T00:00:00.000Z',
				updatedAt: '2024-01-02T00:00:00.000Z',
				lastMessageAt: '2024-01-02T00:00:00.000Z'
			},
			{
				id: 'c-new',
				participants: [],
				createdAt: '2024-01-03T00:00:00.000Z',
				updatedAt: '2024-01-03T00:00:00.000Z',
				lastMessageAt: '2024-01-04T00:00:00.000Z'
			}
		]);

		await chatStore.loadConversations();

		const state = get(chatStore);
		expect(getConversationsMock).toHaveBeenCalled();
		expect(state.conversations.map((c) => c.id)).toEqual(['c-new', 'c-old']);
		expect(state.conversationsError).toBeNull();
		expect(state.isLoadingConversations).toBe(false);
	});

	it('loadConversations: on error stores message and stops loading', async () => {
		getConversationsMock.mockRejectedValueOnce(new Error('boom'));

		await chatStore.loadConversations();

		const state = get(chatStore);
		expect(state.conversationsError).toBe('boom');
		expect(state.isLoadingConversations).toBe(false);
	});

	it('loadConversation: returns cached conversation without fetching', async () => {
		getConversationsMock.mockResolvedValueOnce([
			{
				id: 'c1',
				participants: [],
				createdAt: '2024-01-01T00:00:00.000Z',
				updatedAt: '2024-01-02T00:00:00.000Z',
				lastMessageAt: '2024-01-02T00:00:00.000Z'
			}
		]);
		await chatStore.loadConversations();

		const conversation = await chatStore.loadConversation('c1');

		expect(conversation?.id).toBe('c1');
		expect(getConversationMock).not.toHaveBeenCalled();
	});

	it('loadConversation: fetches when missing and stores result', async () => {
		getConversationMock.mockResolvedValueOnce({
			id: 'c2',
			participants: [],
			createdAt: '2024-01-01T00:00:00.000Z',
			updatedAt: '2024-01-01T01:00:00.000Z',
			lastMessageAt: '2024-01-01T01:00:00.000Z'
		});

		const conversation = await chatStore.loadConversation('c2');
		const state = get(chatStore);

		expect(getConversationMock).toHaveBeenCalledWith('c2');
		expect(conversation?.id).toBe('c2');
		expect(state.conversations.find((c) => c.id === 'c2')).toBeDefined();
	});

	it('loadConversation: on error sets conversationsError and returns undefined', async () => {
		getConversationMock.mockRejectedValueOnce(new Error('not found'));

		const conversation = await chatStore.loadConversation('missing');
		const state = get(chatStore);

		expect(conversation).toBeUndefined();
		expect(state.conversationsError).toBe('not found');
	});

	it('sendMessage: sends via socket and appends to state', async () => {
		const conversationId = 'c1';

		const socketMessage = {
			id: 'm-socket',
			conversationId,
			senderId: 'u1',
			content: 'from socket',
			createdAt: '2024-01-01T10:02:00.000Z',
			updatedAt: '2024-01-01T10:02:00.000Z'
		};

		emitSendMessageMock.mockResolvedValueOnce(socketMessage);

		await chatStore.sendMessage(conversationId, 'from socket');

		expect(emitSendMessageMock).toHaveBeenCalledWith(conversationId, 'from socket');

		const state = get(chatStore);
		const messages = state.messagesByConversationId[conversationId] ?? [];

		expect(messages.some((m) => m.id === 'm-socket')).toBe(true);
	});

	it('sendMessage: trims and skips empty content', async () => {
		await chatStore.sendMessage('c1', '   ');
		expect(emitSendMessageMock).not.toHaveBeenCalled();
	});

	it('sendMessage: propagates socket error and does not add message', async () => {
		const conversationId = 'c1';

		emitSendMessageMock.mockRejectedValueOnce(new Error('socket error'));

		await expect(chatStore.sendMessage(conversationId, 'from socket')).rejects.toThrow(
			'socket error'
		);

		const state = get(chatStore);
		const messages = state.messagesByConversationId[conversationId] ?? [];

		expect(messages).toHaveLength(0);
	});

	it('applyIncomingMessage: ignores duplicates and resorts conversations', async () => {
		getConversationsMock.mockResolvedValueOnce([
			{
				id: 'c1',
				participants: [],
				createdAt: '2024-01-01T00:00:00.000Z',
				updatedAt: '2024-01-01T00:00:00.000Z',
				lastMessageAt: '2024-01-01T00:00:00.000Z'
			},
			{
				id: 'c2',
				participants: [],
				createdAt: '2024-01-01T00:00:00.000Z',
				updatedAt: '2024-01-01T00:00:10.000Z',
				lastMessageAt: '2024-01-01T00:00:10.000Z'
			}
		]);
		await chatStore.loadConversations();

		getMessagesMock.mockResolvedValueOnce({
			items: [
				{
					id: 'm-existing',
					conversationId: 'c1',
					senderId: 'u1',
					content: 'hello',
					createdAt: '2024-01-01T00:01:00.000Z',
					updatedAt: '2024-01-01T00:01:00.000Z'
				}
			],
			nextCursor: undefined,
			hasMore: false
		});
		await chatStore.loadMessages('c1');

		const newMessage = {
			id: 'm-new',
			conversationId: 'c1',
			senderId: 'u2',
			content: 'hi',
			createdAt: '2024-01-02T00:00:00.000Z',
			updatedAt: '2024-01-02T00:00:00.000Z'
		};

		messageHandlerRef.current?.(newMessage);
		messageHandlerRef.current?.(newMessage);

		const state = get(chatStore);
		expect(state.messagesByConversationId['c1']?.map((m) => m.id)).toEqual(['m-existing', 'm-new']);
		expect(state.conversations[0]?.id).toBe('c1');
	});

	it('createConversationWith: adds new conversation and sorts', async () => {
		getConversationsMock.mockResolvedValueOnce([]);
		await chatStore.loadConversations();

		createConversationMock.mockResolvedValueOnce({
			id: 'c3',
			participants: [],
			createdAt: '2024-01-01T00:00:00.000Z',
			updatedAt: '2024-01-03T00:00:00.000Z',
			lastMessageAt: '2024-01-03T00:00:00.000Z'
		});

		const conversation = await chatStore.createConversationWith('u2');
		const state = get(chatStore);

		expect(createConversationMock).toHaveBeenCalledWith('u2');
		expect(conversation.id).toBe('c3');
		expect(state.conversations[0]?.id).toBe('c3');
	});
});
