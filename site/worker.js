// Cloudflare serves static files whole. Safari plays a video only if it can ask for parts, and so does jumping to a chapter.
export default {
	async fetch(request, env) {
		const file = await env.ASSETS.fetch(new Request(request.url, { method: request.method }));
		if (file.status !== 200) return file;
		// Written in by the build, because the live asset store does not send a content-length.
		const size = VIDEO_SIZE;
		const headers = new Headers(file.headers);
		headers.set("accept-ranges", "bytes");

		const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "") ?? [];
		if (!from && !to) return new Response(file.body, { status: file.status, headers });
		const start = from ? Number(from) : Math.max(size - Number(to), 0);
		const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
		if (start > end) {
			await file.body?.cancel();
			return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
		}
		headers.set("content-range", `bytes ${start}-${end}/${size}`);
		headers.set("content-length", String(end - start + 1));
		return new Response(file.body && part(file.body, start, end + 1), { status: 206, headers });
	},
};

function part(body, start, end) {
	const reader = body.getReader();
	const { readable, writable } = new FixedLengthStream(end - start);
	const writer = writable.getWriter();
	(async () => {
		for (let at = 0; at < end; ) {
			const { done, value } = await reader.read();
			if (done) break;
			const piece = value.subarray(Math.max(start - at, 0), end - at);
			at += value.length;
			if (piece.length) await writer.write(piece);
		}
		await writer.close();
		await reader.cancel();
	})().catch((error) => {
		void writer.abort(error).catch(() => {});
		void reader.cancel().catch(() => {});
	});
	return readable;
}
