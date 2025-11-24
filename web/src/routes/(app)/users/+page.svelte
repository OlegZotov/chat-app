<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { chatStore } from '$lib/stores/chat';
	import { authStore } from '$lib/stores/auth';
	import { searchUsers } from '$lib/api/users';
	import type { User } from '$lib/api/schemas';
	import { normalizeError } from '$lib/logger';

	const DEFAULT_LIMIT = 20;

	let searchQuery = $state('');
	let users = $state<User[]>([]);
	let isLoading = $state(false);
	let errorMessage = $state<string | null>(null);

	let currentPage = $state(1);
	let totalPages = $state(1);
	let currentUser = $state<User | null>(null);
	let conversationByUserId = $state<Record<string, string>>({});

	function filterOutCurrentUser(list: User[], user: User | null): User[] {
		if (!user) return list;
		return list.filter((item) => item.id !== user.id);
	}

	async function loadUsers({ append }: { append: boolean } = { append: false }) {
		isLoading = true;
		errorMessage = null;

		try {
			const response = await searchUsers({
				search: searchQuery.trim(),
				page: currentPage,
				limit: DEFAULT_LIMIT
			});

			totalPages = response.meta.pages;
			const filteredItems = filterOutCurrentUser(response.items, currentUser);

			if (append) {
				const existingIds = new Set(users.map((u) => u.id));
				const newItems = filteredItems.filter((u) => !existingIds.has(u.id));
				users = [...users, ...newItems];
			} else {
				users = filteredItems;
			}
		} catch (err) {
			errorMessage = normalizeError(err, 'Failed to load users');
			if (!append) {
				users = [];
			}
		} finally {
			isLoading = false;
		}
	}

	onMount(() => {
		const unsubscribeAuth = authStore.subscribe((state) => {
			currentUser = state.user;
			const filtered = filterOutCurrentUser(users, state.user);
			if (filtered.length !== users.length) {
				users = filtered;
			}
			conversationByUserId = chatStore.getConversationMapForUser(state.user?.id ?? null);
		});

		const unsubscribeChat = chatStore.subscribe((state) => {
			conversationByUserId = chatStore.getConversationMapForUser(currentUser?.id ?? null);
		});

		currentPage = 1;
		void loadUsers({ append: false });
		void chatStore.loadConversations();

		return () => {
			unsubscribeAuth();
			unsubscribeChat();
		};
	});

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		currentPage = 1;
		await loadUsers({ append: false });
	}

	async function handleLoadMore() {
		if (currentPage >= totalPages || isLoading) return;
		currentPage += 1;
		await loadUsers({ append: true });
	}

	function goToConversation(userId: string) {
		const conversationId = conversationByUserId[userId];
		if (!conversationId) return;
		goto(resolve(`/chats/${conversationId}`));
	}

	async function startConversation(user: User) {
		const existingConversationId = conversationByUserId[user.id];
		if (existingConversationId) {
			goto(resolve(`/chats/${existingConversationId}`));
			return;
		}

		isLoading = true;
		errorMessage = null;
		try {
			const conversation = await chatStore.createConversationWith(user.id);
			goto(resolve(`/chats/${conversation.id}`));
		} catch (err) {
			errorMessage = normalizeError(err, 'Failed to start conversation');
		} finally {
			isLoading = false;
		}
	}
</script>

<section class="section-card">
	<h1>Users</h1>

	<form onsubmit={handleSubmit}>
		<input type="text" bind:value={searchQuery} placeholder="Search by name or username" />
		<button type="submit" disabled={isLoading}>Search</button>
	</form>

	{#if isLoading && users.length === 0}
		<p>Searching users…</p>
	{:else if errorMessage}
		<p>
			Failed to load users: {errorMessage}
			<button type="button" onclick={() => loadUsers({ append: false })}>Retry</button>
		</p>
	{:else if users.length === 0}
		<p>No users found.</p>
	{:else}
		<ul class="item-list">
			{#each users as user (user.id)}
				<li class="item-row">
					<div class="item-row-title">{user.displayName}</div>
					<div class="item-row-meta">@{user.username}</div>
					<div style="margin-top: 8px;">
						{#if conversationByUserId[user.id]}
							<button type="button" onclick={() => goToConversation(user.id)} disabled={isLoading}>
								Go to chat
							</button>
						{:else}
							<button type="button" onclick={() => startConversation(user)} disabled={isLoading}>
								Start chat
							</button>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}

	{#if !isLoading && !errorMessage && users.length > 0 && currentPage < totalPages}
		<div class="load-more-row">
			<button type="button" onclick={handleLoadMore} disabled={isLoading}> Load more </button>
		</div>
	{/if}
</section>
