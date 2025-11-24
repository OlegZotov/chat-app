type LogFn = (...args: unknown[]) => void;

export interface Logger {
	debug: LogFn;
	info: LogFn;
	warn: LogFn;
	error: LogFn;
}

export function createLogger(scope: string): Logger {
	const prefix = `[${new Date().toISOString()}][${scope}]`;
	return {
		debug: () => {
			// no-op to avoid noise in test/staging environments
		},
		info: () => {
			// no-op to avoid noise in test/staging environments
		},
		warn: (...args: unknown[]) => console.warn(prefix, ...args),
		error: (...args: unknown[]) => console.error(prefix, ...args)
	};
}

export function normalizeError(err: unknown, fallback = 'Something went wrong'): string {
	if (err instanceof Error && err.message) return err.message;
	if (typeof err === 'string' && err.length > 0) return err;
	return fallback;
}
