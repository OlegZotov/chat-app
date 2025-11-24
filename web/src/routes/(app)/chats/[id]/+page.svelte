<script lang="ts">
	import { page } from '$app/stores';
	import dayjs from 'dayjs';
	import { chatStore } from '$lib/stores/chat';
	import { socketStore } from '$lib/stores/socket';
	import { authStore } from '$lib/stores/auth';
	import { normalizeError } from '$lib/logger';
	import type { Message, Conversation } from '$lib/api/schemas';
	let conversationId = $state('');
	let messages = $state<Message[]>([]);
	let isLoadingMessages = $state(false);
	let messagesError = $state<string | null>(null);
	let joinError = $state<string | null>(null);
	let sendError = $state<string | null>(null);
	let hasMoreMessages = $state(false);
	let newMessage = $state('');

	let currentUserId = $state<string | null>(null);
	let currentConversation = $state<Conversation | undefined>(undefined);
	// not reactive: only used as a token to cancel stale async chains
	let loadSequence = 0;

	$effect(() => {
		const unsubscribe = page.subscribe(($page) => {
			conversationId = $page.params.id ?? '';
		});

		return () => unsubscribe();
	});

	$effect(() => {
		const unsubscribe = authStore.subscribe((state) => {
			currentUserId = state.user?.id ?? null;
		});

		return () => {
			unsubscribe();
		};
	});

	$effect(() => {
		const unsubscribe = chatStore.subscribe((state) => {
			if (!conversationId) {
				messages = [];
				isLoadingMessages = false;
				messagesError = state.conversationsError;
				hasMoreMessages = false;
				currentConversation = undefined;
				return;
			}

			messages = state.messagesByConversationId[conversationId] ?? [];
			isLoadingMessages = state.isLoadingMessagesByConversationId[conversationId] ?? false;
			messagesError =
				state.messagesErrorByConversationId[conversationId] ?? state.conversationsError;
			hasMoreMessages = state.hasMoreMessagesByConversationId[conversationId] ?? false;
			currentConversation = state.conversations.find((c) => c.id === conversationId);
		});

		return () => {
			unsubscribe();
		};
	});

	$effect(() => {
		if (typeof window === 'undefined') return;
		if (!conversationId) {
			messages = [];
			messagesError = null;
			joinError = null;
			sendError = null;
			hasMoreMessages = false;
			return;
		}

		const activeConversationId = conversationId;
		const currentRun = ++loadSequence;

		(async () => {
			joinError = null;
			try {
				await socketStore.joinConversation(activeConversationId);
			} catch (error) {
				if (currentRun !== loadSequence) return;
				joinError = normalizeError(error, 'Real-time connection is unavailable');
				console.error('Failed to join conversation room', error);
			}

			if (currentRun !== loadSequence) return;
			await chatStore.loadConversation(activeConversationId);
			if (currentRun !== loadSequence) return;
			await chatStore.loadMessages(activeConversationId);
		})();
	});

	function conversationTitle(
		conversation: Conversation | undefined,
		currentUserId: string | null
	): string {
		if (!conversation) return 'Conversation';

		const others = conversation.participants.filter((p) => p.id !== currentUserId);

		if (others.length === 0) {
			return conversation.participants.map((p) => p.displayName || p.username).join(', ');
		}

		return others.map((p) => p.displayName || p.username).join(', ');
	}

	async function handleSend(event: SubmitEvent) {
		event.preventDefault();
		const text = newMessage.trim();
		if (!text) return;

		sendError = null;

		try {
			await chatStore.sendMessage(conversationId, text);
			newMessage = '';
		} catch (error) {
			console.error('Failed to send message', error);
			sendError = normalizeError(error, 'Failed to send message');
		}
	}

	async function handleLoadMore() {
		if (!hasMoreMessages || isLoadingMessages) return;
		await chatStore.loadMoreMessages(conversationId);
	}
</script>

<section class="section-card chat-section">
	<div class="chat-header-row">
		<h1>{conversationTitle(currentConversation, currentUserId)}</h1>
		{#if hasMoreMessages}
			<button type="button" onclick={handleLoadMore} disabled={isLoadingMessages}>
				Load older
			</button>
		{/if}
	</div>

	{#if joinError}
		<p>Real-time updates are unavailable: {joinError}. Messages may be delayed.</p>
	{/if}

	{#if messagesError}
		<p>
			Failed to load messages: {messagesError}
			<button type="button" onclick={() => chatStore.loadMessages(conversationId)}>Retry</button>
		</p>
	{/if}

	<div class="chat-messages-box">
		{#if isLoadingMessages && messages.length === 0}
			<p>Loading messages...</p>
		{:else if messages.length === 0}
			<p>No messages yet.</p>
		{:else}
			{#each messages as message (message.id)}
				<div class="chat-message-row">
					<div
						class={`chat-message ${message.senderId === currentUserId ? 'chat-message-own' : 'chat-message-other'}`}
					>
						<div>{message.content}</div>
						<div class="chat-message-meta">
							{dayjs(message.createdAt).format('HH:mm')}
						</div>
					</div>
				</div>
			{/each}
		{/if}
	</div>

	<form class="message-form" onsubmit={handleSend}>
		<input type="text" bind:value={newMessage} placeholder="Type a message…" />
		<button type="submit">Send</button>
	</form>

	{#if sendError}
		<p class="text-error">{sendError}</p>
	{/if}
</section>
