import { error, redirect } from "@sveltejs/kit";
import {
	authConfig,
	cookieOptions,
	describeProviderError,
	loginCookie,
	startLogin,
} from "#lib/server/auth.ts";

export const GET = async ({ url, cookies }) => {
	if (!authConfig) {
		redirect(303, "/");
	}
	let login: Awaited<ReturnType<typeof startLogin>>;
	try {
		login = await startLogin(authConfig, `${url.origin}/auth/callback`);
	} catch (cause) {
		console.error(
			"Sign-in provider unreachable:",
			describeProviderError(cause),
		);
		error(503, "The sign-in provider isn't answering, try again in a minute");
	}
	cookies.set(
		loginCookie,
		JSON.stringify({ verifier: login.verifier, state: login.state }),
		cookieOptions(url, 10 * 60),
	);
	redirect(303, login.url.href, { external: true });
};
