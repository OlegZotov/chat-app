import { config } from '$lib/config';
import type { ZodSchema } from 'zod';

type HttpErrorBody = {
	message: string | string[];
	statusCode?: number;
	error?: string;
};

export type ApiErrorBody = HttpErrorBody | null;

type ApiRequestInit = Omit<RequestInit, 'body'> & {
	body?: Record<string, unknown> | FormData | string;
};

export class ApiError extends Error {
	status: number;
	body: ApiErrorBody;

	constructor(message: string, status: number, body: ApiErrorBody) {
		super(message);
		this.status = status;
		this.body = body;
	}
}

let accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
	accessToken = token;
}

function buildUrl(path: string): string {
	const base = config.apiBaseUrl.replace(/\/+$/, '');
	const normalizedPath = path.startsWith('/') ? path : `/${path}`;
	return `${base}${normalizedPath}`;
}

export async function apiFetch(path: string, init: ApiRequestInit = {}): Promise<Response> {
	const url = buildUrl(path);
	const headers = new Headers(init.headers ?? {});
	const bodyCandidate = init.body;

	if (!(bodyCandidate instanceof FormData) && bodyCandidate !== undefined) {
		if (!headers.has('Content-Type')) {
			headers.set('Content-Type', 'application/json');
		}
	}

	if (accessToken) {
		headers.set('Authorization', `Bearer ${accessToken}`);
	}

	const body =
		bodyCandidate !== undefined &&
		!(bodyCandidate instanceof FormData) &&
		typeof bodyCandidate !== 'string'
			? JSON.stringify(bodyCandidate)
			: bodyCandidate;

	return fetch(url, {
		...init,
		headers,
		body
	});
}

export async function apiRequest<T>(
	path: string,
	init: ApiRequestInit,
	schema: ZodSchema<T>
): Promise<T> {
	const res = await apiFetch(path, init);

	if (!res.ok) {
		let parsedBody: ApiErrorBody = null;

		try {
			const json = (await res.json()) as unknown;
			parsedBody = json as HttpErrorBody;
		} catch {
			parsedBody = null;
		}

		const message = deriveApiErrorMessage(res.status, res.statusText, parsedBody);
		throw new ApiError(message, res.status, parsedBody);
	}

	const json: unknown = await res.json();
	return schema.parse(json);
}

function deriveApiErrorMessage(status: number, statusText: string, body: ApiErrorBody): string {
	if (body) {
		const { message } = body;

		if (typeof message === 'string' && message.trim()) {
			return message;
		}

		if (Array.isArray(message)) {
			const combined = message.filter(Boolean).join(' ');
			if (combined.trim()) {
				return combined;
			}
		}
	}

	if (statusText?.trim().length) return `${status} ${statusText}`;
	return `Request failed with status ${status}`;
}
