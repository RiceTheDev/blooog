// this is a cloudflare worker for my shitty blog!
// using rate limiter and database connector

// - ENV VARS: 
// ADMIN_USER
// ADMIN_PASSWORD
// DISCORD_WEBHOOK
// GH_TOKEN

function escapeHtml(str) {
    return String(str ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function truncateForEmbed(str, max = 1024) {
    const text = String(str ?? "");
    if (text.length <= max) return text;
    return text.slice(0, max - 3) + "...";
}

function toBase64Basic(user, password) {
    const bytes = new TextEncoder().encode(`${user}:${password}`);
    let binary = "";
    for (const byte of bytes) {
        binary += String.fromCharCode(byte);
    }
    return "Basic " + btoa(binary);
}

function timingSafeEqual(a, b) {
    const encA = new TextEncoder().encode(a);
    const encB = new TextEncoder().encode(b);
    if (encA.length !== encB.length) return false;
    let diff = 0;
    for (let i = 0; i < encA.length; i++) {
        diff |= encA[i] ^ encB[i];
    }
    return diff === 0;
}

async function getCsrfToken(env) {
    const keyMaterial = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(`${env.ADMIN_USER}:${env.ADMIN_PASSWORD}`),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
    );
    const sig = await crypto.subtle.sign(
        "HMAC",
        keyMaterial,
        new TextEncoder().encode("raice-admin-approve-csrf")
    );
    return Array.from(new Uint8Array(sig), b => b.toString(16).padStart(2, "0")).join("");
}

function isAdmin(request, env) {
    const auth = request.headers.get("Authorization");
    if (!auth || !auth.startsWith("Basic ")) return false;
    const expected = toBase64Basic(env.ADMIN_USER, env.ADMIN_PASSWORD);
    return timingSafeEqual(auth, expected);
}

function unauthorizedResponse() {
    return new Response("the door is locked, get out!!!!", {
        status: 401,
        headers: {
            "WWW-Authenticate": 'Basic realm="raice admin"',
            "X-Frame-Options": "DENY",
            "Content-Security-Policy": "frame-ancestors 'none'"
        }
    });
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);

        if (url.pathname === "/submit" && request.method === "POST") {

            const ip = request.headers.get("CF-Connecting-IP") || "unknown";
            const { success } = await env.SUBMIT_LIMIT.limit({ key: ip });

            if (!success) {
                return new Response("Too many submissions. Try again later.", {
                    status: 429,
                    headers: { "Retry-After": "60" }
                });
            }

            if (!request.headers.get("Content-Type")?.startsWith(
                "application/x-www-form-urlencoded"
            )) {
                return new Response("Invalid content type", { status: 415 });
            }

            const length = Number(request.headers.get("Content-Length") || 0);

            if (length > 8192) {
                return new Response("message too large", { status: 413 });
            }

            const body = await request.text();

            if (new TextEncoder().encode(body).length > 8192) {
                return new Response("message too large", { status: 413 });
            }

            const form = new URLSearchParams(body);

            const type = form.get("type");
            const name = (form.get("name") || "").trim();
            const message = (form.get("message") || "").trim();
            const post = (form.get("post") || "").trim();

            if (type !== "guestbook" && type !== "comment") {
                return new Response("invalid type, only guestbook or comment", { status: 400 });
            }

            if (!name || !message) {
                return new Response("missing fields... D:", { status: 400 });
            }

            if (name.length > 40 || message.length > 2000) {
                return new Response("fields too long! are you trying to do something??!", { status: 400 });
            }

            if (type === "comment" &&
                !/^[a-z0-9][a-z0-9-]{0,99}$/.test(post)) {
                return new Response("invalid post", { status: 400 });
            }

            await env.DB.prepare(`
                INSERT INTO entries (type, post, name, message)
                VALUES (?, ?, ?, ?)
            `).bind(
                type,
                type === "comment" ? post : null,
                name,
                message
            ).run();

			try {
				await fetch(env.DISCORD_WEBHOOK, {
					method: "POST",
					headers: {
						"Content-Type": "application/json"
					},
					body: JSON.stringify({
						username: "raice blog",
						content: "<@570693486500773888>",
						allowed_mentions: {
							users: ["570693486500773888"]
						},
						embeds: [{
							title: type === "guestbook"
								? "New guestbook entry!"
								: "New blog comment!",
							color: 3447003,
							fields: [
								{
									name: "Author",
									value: name
								},
								...(type === "comment" ? [{
									name: "Post",
									value: post
								}] : []),
								{
									name: "Message",
									value: truncateForEmbed(message, 1024)
								}
							],
							footer: {
								text: "Waiting for approval"
							},
							timestamp: new Date().toISOString()
						}]
					})
				});
			} catch (error) {
				console.error("discord notification failed:", error);
			}

            return new Response("heey, thanks for commenting, ill will approve the message as soon as i can!");
        }

        if (url.pathname === "/guestbook" && request.method === "GET") {
            const { results } = await env.DB.prepare(`
                SELECT name, message, date
                FROM entries
                WHERE type = 'guestbook' AND approved = 1
                ORDER BY id DESC
            `).all();

            return Response.json(results);
        }

        if (url.pathname === "/comments" && request.method === "GET") {
            const post = url.searchParams.get("post");

            if (!post) {
                return new Response("missing post...", { status: 400 });
            }

            const { results } = await env.DB.prepare(`
                SELECT name, message, date
                FROM entries
                WHERE type = 'comment'
                AND post = ?
                AND approved = 1
                ORDER BY id DESC
            `).bind(post).all();

            return Response.json(results);
        }

		// moderation panel
		if (url.pathname === "/admin" && request.method === "GET") {
            if (!isAdmin(request, env)) {
                return unauthorizedResponse();
            }

            const csrfToken = await getCsrfToken(env);
			
			const { results } = await env.DB.prepare(`
				SELECT id, type, post, name, message, date
				FROM entries
				WHERE approved = 0
				ORDER BY id ASC
			`).all();
	
			let entries = "";
	
			for (const entry of results) {
				entries += `
					<hr>
					<h3>#${entry.id} - ${escapeHtml(entry.name)}</h3>
					<p>
						${escapeHtml(entry.type)}
						${entry.post ? "- " + escapeHtml(entry.post) : ""}
					</p>
					<p>${escapeHtml(entry.date)}</p>
					<p>${escapeHtml(entry.message).replace(/\n/g, "<br>")}</p>
	
					<form method="POST" action="/admin/approve">
						<input type="hidden" name="id" value="${entry.id}">
						<input type="hidden" name="csrf_token" value="${escapeHtml(csrfToken)}">
						<button type="submit">approve em</button>
					</form>
				`;
			}
	
			if (!results.length) {
				entries = "<p>no pending entries!</p>";
			}
	
			return new Response(`
				<!DOCTYPE html>
				<html>
				<head>
					<meta charset="UTF-8">
					<title>Moderation</title>
				</head>
				<body>
					<h1>Moderation</h1>
					${entries}
				</body>
				</html>
			`, {
				headers: {
					"Content-Type": "text/html; charset=utf-8",
					"X-Frame-Options": "DENY",
					"Content-Security-Policy": "frame-ancestors 'none'"
				}
			});
		}
	
		// approve entry
		if (url.pathname === "/admin/approve" && request.method === "POST") {
			if (!isAdmin(request, env)) return unauthorizedResponse();
			if (!request.headers.get("Content-Type")?.startsWith(
				"application/x-www-form-urlencoded"
            )) {
				return new Response("invalid content type", { status: 415 });
            }
			

            const form = new URLSearchParams(await request.text());
            const id = Number(form.get("id"));
            const submittedToken = form.get("csrf_token") || "";
            const expectedToken = await getCsrfToken(env);

            if (!timingSafeEqual(submittedToken, expectedToken)) {
                return new Response("invalid csrf token", { status: 403 });
            }

            if (!Number.isSafeInteger(id) || id <= 0) {
                return new Response("invalid entry id", { status: 400 });
            }
			
	
			if (!Number.isSafeInteger(id) || id <= 0) {
				return new Response("invalid entry id", { status: 400 });
			}
	
			await env.DB.prepare(`
				UPDATE entries
				SET approved = 1
				WHERE id = ? AND approved = 0
			`).bind(id).run();

			    try {
        const deploy = await fetch(
            "https://api.github.com/repos/RiceTheDev/blooog/actions/workflows/update-site.yml/dispatches",
            {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${env.GH_TOKEN}`,
                    "Accept": "application/vnd.github+json",
                    "Content-Type": "application/json",
                    "X-GitHub-Api-Version": "2022-11-28",
                    "User-Agent": "raice-blog-worker"
                },
                body: JSON.stringify({
                    ref: "master"
                })
            }
        );

        if (!deploy.ok) {
            console.error("github dispatch failed:", deploy.status);

            return new Response(
                "entry approved, but deployment trigger failed. check gitHub actions.",
                { status: 502 }
            );
        }} catch (error) {
			console.error("github request failed:", error);

			return new Response(
				"entry approved, but github could not be reached.",
				{ status: 502 }
			);
		}
	
			return Response.redirect(new URL("/admin", url).toString(), 303);
		}

        return new Response("not found bitch", { status: 404 });
    }

};
