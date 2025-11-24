<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { authStore } from '$lib/stores/auth';
	import { onMount } from 'svelte';

	let email = $state('');
	let username = $state('');
	let displayName = $state('');
	let password = $state('');
	let isSubmitting = $state(false);
	let errorMessage = $state<string | null>(null);

	$effect(() => {
		const unsubscribe = authStore.subscribe((state) => {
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
		const payload = {
			email: email.trim(),
			username: username.trim(),
			displayName: displayName.trim(),
			password: password.trim()
		};
		if (!payload.email || !payload.username || !payload.displayName || !payload.password) return;

		errorMessage = null;
		authStore.clearError();

		try {
			await authStore.register(payload);
			await goto(resolve('/chats'));
		} catch {
			// Error is already stored in authStore.error
		}
	};
</script>

<h1>Register</h1>

<form onsubmit={handleSubmit}>
	<label>
		Username
		<input
			type="text"
			name="username"
			bind:value={username}
			required
			minlength="3"
			maxlength="30"
			autocomplete="username"
			oninput={handleInput}
		/>
	</label>

	<label>
		Display name
		<input
			type="text"
			name="displayName"
			bind:value={displayName}
			required
			minlength="1"
			maxlength="100"
			autocomplete="name"
			oninput={handleInput}
		/>
	</label>

	<label>
		Email
		<input
			type="email"
			name="email"
			bind:value={email}
			required
			maxlength="255"
			autocomplete="email"
			oninput={handleInput}
		/>
	</label>

	<label>
		Password
		<input
			type="password"
			name="password"
			bind:value={password}
			required
			minlength="3"
			maxlength="128"
			autocomplete="new-password"
			oninput={handleInput}
		/>
	</label>

	{#if errorMessage}
		<div class="text-error">{errorMessage}</div>
	{/if}

	<button type="submit" disabled={isSubmitting}>
		{#if isSubmitting}
			Registering…
		{:else}
			Register
		{/if}
	</button>
</form>

<div>
	Already have an account? <a href={resolve('/login')}>Log in</a>.
</div>
