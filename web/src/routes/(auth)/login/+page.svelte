<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { authStore } from '$lib/stores/auth';
	import { onMount } from 'svelte';

	let username = $state('');
	let password = $state('');
	let isSubmitting = $state(false);
	let errorMessage = $state<string | null>(null);

	$effect(() => {
		const unsubscribe = authStore.subscribe((state) => {
			if (state.user) {
				void goto(resolve('/chats'));
			}
			isSubmitting = state.isSubmitting;
			errorMessage = state.error;
		});

		return () => {
			unsubscribe();
		};
	});

	onMount(() => {
		authStore.clearError();
		errorMessage = null;
	});

	const handleInput = (): void => {
		if (errorMessage) {
			errorMessage = null;
		}
		authStore.clearError();
	};

	const handleSubmit = async (event: SubmitEvent): Promise<void> => {
		event.preventDefault();
		const usernameTrimmed = username.trim();
		const passwordTrimmed = password.trim();
		if (!usernameTrimmed || !passwordTrimmed) return;

		errorMessage = null;
		authStore.clearError();

		try {
			await authStore.login(usernameTrimmed, passwordTrimmed);
			await goto(resolve('/chats'));
		} catch {
			// Error is already stored in authStore.error
		}
	};
</script>

<h1>Login</h1>

<form onsubmit={handleSubmit}>
	<label>
		Username
		<input
			type="text"
			name="username"
			bind:value={username}
			autocomplete="username"
			required
			minlength="3"
			maxlength="30"
			oninput={handleInput}
		/>
	</label>

	<label>
		Password
		<input
			type="password"
			name="password"
			bind:value={password}
			autocomplete="current-password"
			required
			minlength="3"
			maxlength="128"
			oninput={handleInput}
		/>
	</label>

	{#if errorMessage}
		<div class="text-error">{errorMessage}</div>
	{/if}

	<button type="submit" disabled={isSubmitting}>
		{#if isSubmitting}
			Logging in…
		{:else}
			Login
		{/if}
	</button>
</form>

<div>
	Don't have an account? <a href={resolve('/register')}>Sign up</a>.
</div>
